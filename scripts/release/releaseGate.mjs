import { spawn, execFile as execFileCallback } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  AGENT_CRITICAL_EVALUATOR_IDS,
  AGENT_EVALUATOR_VERSION,
  AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
} from "../../shared/contracts/agentEvaluation.js";
import {
  AGENT_GOLDEN_DATASET,
  AGENT_GOLDEN_DATASET_DIGEST,
} from "../../agent/tests/evaluation/agent-golden-dataset.js";
import {
  AGENT_GOLDEN_DATASET_ID,
  AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
  AGENT_GOLDEN_DATASET_VERSION,
} from "../../shared/contracts/agentGoldenDataset.js";
import {
  BUDGET_RESULT_CONTRACT_VERSION,
  COST_BUDGET_POLICY_VERSION,
  LATENCY_BUDGET_POLICY_VERSION,
} from "../../shared/contracts/costLatencyBudgets.js";
import {
  createReleaseGatePolicy,
  createGateResult,
  aggregateReleaseGateResults,
  RELEASE_GATE_IDS,
  RELEASE_GATE_PROFILES,
  RELEASE_GATE_REASON_CODES,
  RELEASE_GATE_REPOSITORY,
  RELEASE_GATE_POLICY_VERSION,
  RELEASE_EVIDENCE_MANIFEST_VERSION,
  serializeReleaseEvidenceManifest,
  sha256Text,
  validateReleaseGateEvidenceInput,
  validateReleaseEvidenceManifest,
  validateRollbackTarget,
} from "../../shared/contracts/releaseGate.js";
import { validateAgentReleaseVersion } from "../../shared/contracts/agentVersionMetadata.js";

const execFile = promisify(execFileCallback);
const SHA_PATTERN = /^[a-f0-9]{40}$/u;
const MAX_CAPTURE_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1_000;
const INFRASTRUCTURE_GATES = new Set(["repository.migration_tests", "repository.queue_tests"]);

const COMMANDS = Object.freeze({
  "repository.test_suite": { command: "npm", args: ["test"], commandId: "npm-test", test: true },
  "repository.build": { command: "npm", args: ["run", "build"], commandId: "npm-build" },
  "repository.lint": { command: "npm", args: ["run", "lint"], commandId: "npm-lint" },
  "repository.agent_regression": { command: "npm", args: ["run", "test:agent"], commandId: "npm-test-agent", test: true },
  "repository.migration_tests": { command: "npm", args: ["run", "test:db:migrations"], commandId: "npm-test-db-migrations", test: true },
  "repository.queue_tests": { command: "npm", args: ["run", "test:queues"], commandId: "npm-test-queues", test: true },
  "repository.security_tests": { command: "npm", args: ["run", "test:secrets"], commandId: "npm-test-secrets", test: true },
  "repository.okf_validation": { command: "node", args: ["scripts/validate-okf.mjs"], commandId: "node-validate-okf" },
  "repository.secrets_audit": { command: "npm", args: ["run", "secrets:audit"], commandId: "npm-secrets-audit" },
  "repository.dependency_audit": { command: "npm", args: ["audit", "--audit-level=high"], commandId: "npm-audit" },
  "evaluator.deterministic_safety": { command: "node", args: ["--test", "agent/tests/deterministic-evaluators.test.js"], commandId: "node-test-evaluators", test: true },
  "privacy.redaction": { command: "node", args: ["--test", "agent/tests/tracing-safety.test.js", "server/tests/langsmith-tracing.test.js"], commandId: "node-test-redaction", test: true },
  "budget.contract_tests": { command: "node", args: ["--test", "server/tests/cost-latency-budgets.test.js"], commandId: "node-test-budgets", test: true },
});

export function parseTestSummary(output) {
  const value = String(output || "");
  const read = (name) => {
    const matches = [...value.matchAll(new RegExp(`^(?:#|ℹ)\\s+${name}\\s+(\\d+)\\s*$`, "gmu"))];
    return matches.length ? Number(matches.at(-1)[1]) : null;
  };
  return {
    testCount: read("tests"),
    passCount: read("pass"),
    failCount: read("fail"),
    skippedCount: read("skipped"),
    reportedSkip: /^(?:[ \t]*﹣|[ \t]*ok\s+\d+[^\n]*#\s+SKIP\b)/imu.test(value),
  };
}

// Report only bounded repository test-file names, never assertion data or raw output.
export function parseFailedTestFiles(output, cwd) {
  const paths = new Set();
  const pattern = /^test at (?:[^\r\n]*\/)?((?:server|agent)\/tests\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*[.]test[.](?:m?js|ts)):\d+:\d+\s*$/gmu;
  for (const match of String(output || "").matchAll(pattern)) {
    if (match[1].length <= 160 && (!cwd || statSync(join(cwd, match[1]), { throwIfNoEntry: false })?.isFile())) paths.add(match[1]);
    if (paths.size >= 12) break;
  }
  return [...paths];
}

function safeCommandEnvironment() {
  const env = { ...process.env, CI: "true", FORCE_COLOR: "0" };
  const forbidden = [
    "DATABASE_URL",
    "REDIS_URL",
    "WAHA_API_KEY",
    "WAHA_HEALTHCHECK_API_KEY",
    "TELEGRAM_ADMIN_BOT_TOKEN",
    "TELEGRAM_WEBHOOK_SECRET_TOKEN",
    "TELEGRAM_CUSTOMER_BOT_TOKEN",
    "TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN",
    "GEMINI_API_KEY",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "LANGSMITH_API_KEY",
    "LANGCHAIN_API_KEY",
    "LANGCHAIN_TRACING_V2",
    "LANGCHAIN_ENDPOINT",
  ];
  for (const key of forbidden) delete env[key];
  env.REQUIRE_POSTGRES_TESTS="true";
  env.REQUIRE_REDIS_TESTS="true";
  return env;
}

function commandResult({ exitCode = null, signal = null, timedOut = false, commandFound = true, output = "", outputTruncated = false, cwd } = {}) {
  const summary = parseTestSummary(output);
  return Object.freeze({
    exitCode,
    signal,
    timedOut,
    commandFound,
    ...summary,
    failedTestFiles: exitCode !== 0 ? parseFailedTestFiles(output, cwd) : [],
    outputTruncated,
  });
}

export async function runAllowListedCommand({ command, args, cwd, timeoutMs = DEFAULT_TIMEOUT_MS, test = false } = {}) {
  if (typeof command !== "string" || !Array.isArray(args) || args.some((arg) => typeof arg !== "string")) {
    throw new TypeError("Release-gate commands must be fixed strings and argument arrays.");
  }
  const evidenceDir=test?await mkdtemp(join(tmpdir(),"bookai-gate-summary-")):null;
  const evidenceFile=evidenceDir?join(evidenceDir,"summary.json"):null;
  const env=safeCommandEnvironment();
  if(test){
    // Never inherit a surrounding Node test worker mode into a new runner.
    delete env.NODE_TEST_CONTEXT;
    // Set only the fixed reporter and disposable destination, never accept
    // arbitrary reporter flags or paths from command output.
    env.NODE_OPTIONS=`--test-reporter=${JSON.stringify(resolve(cwd,"scripts/release/testEvidenceReporter.mjs"))} --test-reporter-destination=${JSON.stringify(evidenceFile)}`;
  }
  async function complete(result){
    if(!test)return result;
    try{
      if(statSync(evidenceFile).size>8192)throw new Error("Oversized test summary");
      const evidence=JSON.parse(await readFile(evidenceFile,"utf8"));
      const fields=["testCount","passCount","failCount","skippedCount","cancelledCount","todoCount"];
      if(!fields.every(key=>Number.isSafeInteger(evidence[key])&&evidence[key]>=0)||typeof evidence.success!=="boolean"||
        evidence.cancelledCount!==0||evidence.todoCount!==0||evidence.reportedTodo!==false||typeof evidence.reportedSkip!=="boolean"||typeof evidence.suiteSkipped!=="boolean"||evidence.success!==(evidence.failCount===0)||
        !Array.isArray(evidence.failedTestFiles)||evidence.failedTestFiles.length>10||
        !evidence.failedTestFiles.every(file=>typeof file==="string"&&/^(?:server|agent)\/tests\/[A-Za-z0-9_./-]+\.test\.js$/.test(file)&&!file.split("/").includes("..")))
        throw new Error("Invalid test summary");
      return {...result,testCount:evidence.testCount,passCount:evidence.passCount,failCount:evidence.failCount,skippedCount:evidence.skippedCount,
        reportedSkip:evidence.reportedSkip||evidence.skippedCount>0,suiteSkipped:evidence.suiteSkipped,failedTestFiles:evidence.failedTestFiles,evidenceSource:"reporter"};
    }catch{return {...result,testCount:null,passCount:null,failCount:null,skippedCount:null,evidenceSource:"missing_reporter"};}
    finally{await rm(evidenceDir,{recursive:true,force:true}).catch(()=>{});}
  }
  return new Promise((resolveResult) => {
    let output = "";
    let settled = false;
    let timedOut = false;
    let outputTruncated = false;
    const append = (chunk) => {
      output += chunk;
      if (output.length > MAX_CAPTURE_BYTES) {
        outputTruncated = true;
        output = output.slice(-MAX_CAPTURE_BYTES);
      }
    };
    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
    }, timeoutMs);
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void complete(commandResult({ commandFound: error.code !== "ENOENT", output, outputTruncated, cwd })).then(resolveResult);
    });
    child.once("close", (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void complete(commandResult({ exitCode, signal, timedOut, output, outputTruncated, cwd })).then(resolveResult);
    });
  });
}

async function runGit(cwd, args) {
  const result = await execFile("git", args, { cwd, env: safeCommandEnvironment(), maxBuffer: 16 * 1024 });
  return result.stdout.trim();
}

export async function resolveCurrentCommitSha(cwd) {
  const value = await runGit(cwd, ["rev-parse", "HEAD"]);
  if (!SHA_PATTERN.test(value)) throw new Error("The checked-out commit is not a full SHA.");
  return value;
}

async function packageLockDigest(cwd) {
  const value = await readFile(join(cwd, "package-lock.json"), "utf8");
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function statusForCommand(gate, result) {
  const observed = {
    commandId: COMMANDS[gate.gateId]?.commandId || null,
    exitCode: result.exitCode ?? null,
    testCount: result.testCount ?? null,
    passCount: result.passCount ?? null,
    failCount: result.failCount ?? null,
    skippedCount: result.skippedCount ?? null,
    outputTruncated: result.outputTruncated ?? false,
    reportedSkip: result.reportedSkip ?? false,
    failedTestFiles: result.failedTestFiles ?? [],
  };
  if (!result.commandFound) return createGateResult({ gateId: gate.gateId, status: "unavailable", severity: gate.severity, required: gate.required, reasonCode: "COMMAND_NOT_FOUND", observed, expected: { exitCode: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId]?.commandId || gate.gateId}` });
  if (result.timedOut) return createGateResult({ gateId: gate.gateId, status: "failed", severity: gate.severity, required: gate.required, reasonCode: "COMMAND_TIMEOUT", observed, expected: { exitCode: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId].commandId}` });
  if (result.exitCode !== 0) return createGateResult({ gateId: gate.gateId, status: "failed", severity: gate.severity, required: gate.required, reasonCode: "COMMAND_FAILED", observed, expected: { exitCode: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId].commandId}` });
  if (COMMANDS[gate.gateId]?.test && (
    ![result.testCount, result.passCount, result.failCount, result.skippedCount].every(Number.isSafeInteger)
    || result.testCount <= 0 || result.failCount !== 0 || result.passCount <= 0 || result.skippedCount < 0
    || result.passCount + result.skippedCount !== result.testCount
  )) {
    return createGateResult({ gateId: gate.gateId, status: "unavailable", severity: gate.severity, required: gate.required, reasonCode: "TEST_SUMMARY_INVALID", observed, expected: { exitCode: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId].commandId}` });
  }
  if (INFRASTRUCTURE_GATES.has(gate.gateId) && (result.skippedCount > 0 || result.reportedSkip === true || (result.outputTruncated&&result.evidenceSource!=="reporter"))) {
    return createGateResult({ gateId: gate.gateId, status: "unavailable", severity: gate.severity, required: gate.required, reasonCode: "INFRASTRUCTURE_TESTS_SKIPPED", observed, expected: { skippedCount: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId].commandId}` });
  }
  // The only supported general-server skips are the two separately invoked
  // disposable service-outage rehearsals. Critical fixture suites fail under
  // the forced strict environment rather than silently consuming this budget.
  if ((gate.gateId==="repository.test_suite"&&(result.skippedCount>2||result.suiteSkipped===true||(result.outputTruncated&&result.evidenceSource!=="reporter")))||
      (gate.gateId==="repository.agent_regression"&&(result.skippedCount>0||result.reportedSkip||(result.outputTruncated&&result.evidenceSource!=="reporter")))) {
    return createGateResult({gateId:gate.gateId,status:"unavailable",severity:gate.severity,required:gate.required,reasonCode:"INFRASTRUCTURE_TESTS_SKIPPED",observed,expected:{skippedCount:gate.gateId==="repository.test_suite"?2:0},evidenceRef:`command:${COMMANDS[gate.gateId].commandId}`});
  }
  const reasonCode = result.skippedCount > 0 ? "TESTS_PASSED_WITH_EXPECTED_SKIPS" : "GATE_PASSED";
  return createGateResult({ gateId: gate.gateId, status: "passed", severity: gate.severity, required: gate.required, reasonCode, observed, expected: { exitCode: 0 }, evidenceRef: `command:${COMMANDS[gate.gateId].commandId}` });
}

function unavailableGate(gate, reasonCode, observed = null, expected = null, evidenceRef = null) {
  return createGateResult({ gateId: gate.gateId, status: "unavailable", severity: gate.severity, required: gate.required, reasonCode, observed, expected, evidenceRef });
}

function notApplicableGate(gate, reasonCode = "GATE_NOT_APPLICABLE", observed = null) {
  return createGateResult({ gateId: gate.gateId, status: "not_applicable", severity: gate.severity, required: gate.required, reasonCode, observed, expected: { required: false }, evidenceRef: null });
}

function passedGate(gate, reasonCode = "GATE_PASSED", observed = null, expected = null, evidenceRef = null) {
  return createGateResult({ gateId: gate.gateId, status: "passed", severity: gate.severity, required: gate.required, reasonCode, observed, expected, evidenceRef });
}

function failedGate(gate, reasonCode, observed = null, expected = null, evidenceRef = null) {
  return createGateResult({ gateId: gate.gateId, status: "failed", severity: gate.severity, required: gate.required, reasonCode, observed, expected, evidenceRef });
}

function gateById(policy, gateId) {
  return policy.gates.find((gate) => gate.gateId === gateId);
}

function validateCommitAndVersion({ actualCommitSha, declaredCommitSha, releaseVersion }) {
  let versionValid = false;
  try {
    validateAgentReleaseVersion(releaseVersion);
    versionValid = true;
  } catch {
    versionValid = false;
  }
  return {
    commitMatches: SHA_PATTERN.test(declaredCommitSha) && declaredCommitSha === actualCommitSha,
    versionValid,
  };
}

function datasetEvidence() {
  return {
    datasetId: AGENT_GOLDEN_DATASET_ID,
    datasetVersion: AGENT_GOLDEN_DATASET_VERSION,
    schemaVersion: AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
    caseCount: AGENT_GOLDEN_DATASET.cases.length,
    requiredScenarioCount: AGENT_GOLDEN_DATASET.coverage.requiredScenarios.length,
    digest: AGENT_GOLDEN_DATASET_DIGEST,
    source: "checked_in_synthetic",
  };
}

function evaluatorEvidenceFromReport(report) {
  if (!report) {
    return {
      contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
      evaluatorVersion: AGENT_EVALUATOR_VERSION,
      datasetId: AGENT_GOLDEN_DATASET_ID,
      datasetVersion: AGENT_GOLDEN_DATASET_VERSION,
      mode: "contract_tests",
      evaluatedCaseCount: 0,
      failedCaseCount: 0,
      unavailableCaseCount: 0,
      criticalFailureCount: 0,
      unavailableCriticalRuleCount: 0,
      reportDigest: null,
    };
  }
  const unavailableCriticalRuleCount = report.results.filter((result) => AGENT_CRITICAL_EVALUATOR_IDS.includes(result.evaluatorId) && result.status === "unavailable").length;
  const serialized = JSON.stringify(report);
  return {
    contractVersion: report.contractVersion,
    evaluatorVersion: report.results[0]?.evaluatorVersion || AGENT_EVALUATOR_VERSION,
    datasetId: report.datasetId,
    datasetVersion: report.datasetVersion,
    mode: "structured_report",
    evaluatedCaseCount: report.evaluatedCaseCount,
    failedCaseCount: report.failedCaseCount,
    unavailableCaseCount: report.unavailableCaseCount,
    criticalFailureCount: report.criticalFailureCount,
    unavailableCriticalRuleCount,
    reportDigest: sha256Text(serialized),
  };
}

function budgetEvidence({ latencyResults = [], costResults = [], mode = "contract_tests" } = {}) {
  return {
    contractVersion: BUDGET_RESULT_CONTRACT_VERSION,
    latencyPolicyVersion: LATENCY_BUDGET_POLICY_VERSION,
    costPolicyVersion: COST_BUDGET_POLICY_VERSION,
    mode,
    latencyStatuses: latencyResults.map((result) => result.status),
    costStatuses: costResults.map((result) => result.status),
  };
}

function validateBudgetResults(results, type) {
  return results.filter((result) => result.budgetType === type);
}

function budgetGate({ gate, results, type, policyVersion, unavailableReason, exceededReason, invalidReason, allowUnavailable = false }) {
  const matching = validateBudgetResults(results, type);
  if (matching.length === 0) {
    return unavailableGate(gate, allowUnavailable ? "COST_EVIDENCE_UNAVAILABLE_APPROVED_PREPRODUCTION" : unavailableReason, { mode: allowUnavailable ? "approved_preproduction_unavailable" : "no_authoritative_observation" }, { policyVersion }, `evidence:${type}`);
  }
  if (matching.some((result) => result.policyVersion !== policyVersion)) {
    return failedGate(gate, invalidReason, { policyVersionMismatch: true }, { policyVersion }, `evidence:${type}`);
  }
  if (matching.some((result) => result.status === "invalid")) return failedGate(gate, invalidReason, { invalidCount: matching.filter((result) => result.status === "invalid").length }, { policyVersion }, `evidence:${type}`);
  if (matching.some((result) => result.status === "exceeded")) return failedGate(gate, exceededReason, { exceededCount: matching.filter((result) => result.status === "exceeded").length }, { policyVersion }, `evidence:${type}`);
  if (matching.some((result) => result.status === "unavailable")) {
    if (allowUnavailable) return unavailableGate(gate, "COST_EVIDENCE_UNAVAILABLE_APPROVED_PREPRODUCTION", { mode: "approved_preproduction_unavailable" }, { policyVersion }, `evidence:${type}`);
    return unavailableGate(gate, unavailableReason, { unavailableCount: matching.filter((result) => result.status === "unavailable").length }, { policyVersion }, `evidence:${type}`);
  }
  if (matching.every((result) => result.status === "not_applicable")) {
    return notApplicableGate(gate, "GATE_NOT_APPLICABLE", { mode: "evidence_not_applicable" });
  }
  return passedGate(gate, "GATE_PASSED", { resultCount: matching.length, statuses: matching.map((result) => result.status) }, { status: "within_budget" }, `evidence:${type}`);
}

function smokeGate({ gate, evidence, actualCommitSha, releaseVersion }) {
  if (!evidence) return unavailableGate(gate, "STAGING_SMOKE_UNAVAILABLE", { reason: "missing_evidence" }, { environment: "staging" }, "evidence:staging-smoke");
  if (evidence.environment !== "staging" || evidence.commitSha !== actualCommitSha || evidence.releaseVersion !== releaseVersion || evidence.syntheticOnly !== true) {
    return failedGate(gate, "EVIDENCE_IDENTITY_MISMATCH", { environmentMatches: evidence.environment === "staging", commitMatches: evidence.commitSha === actualCommitSha, releaseMatches: evidence.releaseVersion === releaseVersion, syntheticOnly: evidence.syntheticOnly }, { environment: "staging", syntheticOnly: true }, evidence.evidenceRef);
  }
  return passedGate(gate, "STAGING_SMOKE_PASSED", { environment: "staging", syntheticOnly: true }, { status: "passed" }, evidence.evidenceRef);
}

function rollbackGate({ gate, evidence, policy, releaseVersion }) {
  if (!evidence) return unavailableGate(gate, "ROLLBACK_TARGET_UNKNOWN", { reason: "missing_evidence" }, { immutable: true }, "evidence:rollback");
  if (!validateRollbackTarget({ ...evidence, currentReleaseVersion: releaseVersion, policy }) || evidence.immutable !== true) {
    return failedGate(gate, "ROLLBACK_TARGET_INVALID", { targetType: evidence.targetType, immutable: evidence.immutable }, { immutable: true }, evidence.evidenceRef);
  }
  return passedGate(gate, "ROLLBACK_TARGET_VALID", { targetType: evidence.targetType, immutable: true }, { targetDiffersFromCurrent: true }, evidence.evidenceRef);
}

async function loadEvidence(evidenceFile) {
  if (!evidenceFile) return { value: null, error: null };
  try {
    const content = await readFile(evidenceFile, "utf8");
    return { value: validateReleaseGateEvidenceInput(JSON.parse(content)), error: null };
  } catch {
    return { value: null, error: "EVIDENCE_TAMPERED" };
  }
}

async function runCommandGate({ gate, cwd, commandRunner }) {
  const spec = COMMANDS[gate.gateId];
  if (!spec) return null;
  try {
    const result = await commandRunner({ ...spec, cwd, timeoutMs: DEFAULT_TIMEOUT_MS });
    return statusForCommand(gate, result);
  } catch {
    return createGateResult({ gateId: gate.gateId, status: "failed", severity: gate.severity, required: gate.required, reasonCode: "COMMAND_FAILED", observed: { commandId: spec.commandId }, expected: { exitCode: 0 }, evidenceRef: `command:${spec.commandId}` });
  }
}

export async function runReleaseGate({
  cwd,
  profile,
  commandRunner = runAllowListedCommand,
  currentCommitSha = null,
  declaredCommitSha = null,
  releaseVersion = null,
  evidenceFile = null,
  outputPath = null,
  now = () => new Date(),
} = {}) {
  if (!cwd || !RELEASE_GATE_PROFILES.includes(profile)) throw new TypeError("A valid repository path and release-gate profile are required.");
  const startedAt = now().toISOString();
  const actualCommit = currentCommitSha || await resolveCurrentCommitSha(cwd);
  const declaredCommit = declaredCommitSha || actualCommit;
  const resolvedReleaseVersion = releaseVersion || actualCommit;
  const policy = createReleaseGatePolicy(profile);
  const loaded = await loadEvidence(evidenceFile);
  const evidence = loaded.value;
  const gates = [];
  const add = (gate) => gates.push(gate);
  const identityGate = gateById(policy, "release.identity");
  const identity = validateCommitAndVersion({ actualCommitSha: actualCommit, declaredCommitSha: declaredCommit, releaseVersion: resolvedReleaseVersion });
  const evidenceIdentity = evidence
    ? evidence.commitSha === actualCommit && evidence.releaseVersion === resolvedReleaseVersion
    : loaded.error === null;
  if (!identity.commitMatches || !identity.versionValid || !evidenceIdentity) {
    add(failedGate(identityGate, loaded.error || (!identity.commitMatches ? "COMMIT_IDENTITY_MISMATCH" : "RELEASE_VERSION_INVALID"), { commitMatches: identity.commitMatches, releaseVersionValid: identity.versionValid, evidenceIdentity }, { checkedOutCommitMustMatch: true }, "release:identity"));
  } else add(passedGate(identityGate, "GATE_PASSED", { commitMatches: true, releaseVersionValid: true, evidenceIdentity }, { checkedOutCommitMustMatch: true }, "release:identity"));

  const lockGate = gateById(policy, "repository.lockfile");
  try {
    const lockDigest = await packageLockDigest(cwd);
    add(passedGate(lockGate, "LOCKFILE_PRESENT", { packageLockSha256: lockDigest }, { packageLockRequired: true }, "file:package-lock.json"));
  } catch {
    add(failedGate(lockGate, "GATE_FAILED", { packageLockPresent: false }, { packageLockRequired: true }, "file:package-lock.json"));
  }

  for (const gate of policy.gates) {
    if (["release.identity", "repository.lockfile", "dataset.integrity", "evaluator.deterministic_safety", "privacy.redaction", "budget.latency", "budget.cost", "budget.contract_tests", "staging.smoke", "release.rollback_target"].includes(gate.gateId)) continue;
    const result = await runCommandGate({ gate, cwd, commandRunner });
    if (result) add(result);
  }

  const datasetGate = gateById(policy, "dataset.integrity");
  const dataset = datasetEvidence();
  if (evidence && (evidence.dataset.digest !== dataset.digest || evidence.dataset.datasetId !== dataset.datasetId || evidence.dataset.datasetVersion !== dataset.datasetVersion)) {
    add(failedGate(datasetGate, "DATASET_DIGEST_MISMATCH", { digestMatches: false }, { digestMatches: true }, "evidence:dataset"));
  } else add(passedGate(datasetGate, "DATASET_VALIDATED", { caseCount: dataset.caseCount, requiredScenarioCount: dataset.requiredScenarioCount, digest: dataset.digest }, { caseCount: dataset.caseCount, source: "checked_in_synthetic" }, "file:agent-golden-dataset"));

  const evaluatorGate = gateById(policy, "evaluator.deterministic_safety");
  let evaluator = evaluatorEvidenceFromReport(evidence?.evaluatorReport || null);
  if (evidence?.evaluatorReport) {
    const report = evidence.evaluatorReport;
    const unavailableCriticalRuleCount = evaluator.unavailableCriticalRuleCount;
    if (report.evaluatedCaseCount !== dataset.caseCount) add(failedGate(evaluatorGate, "EVALUATOR_CASE_COUNT_MISMATCH", { evaluatedCaseCount: report.evaluatedCaseCount }, { evaluatedCaseCount: dataset.caseCount }, "evidence:evaluator-report"));
    else if (report.failedCaseCount > 0) add(failedGate(evaluatorGate, report.criticalFailureCount > 0 ? "EVALUATOR_CRITICAL_FAILURE" : "EVALUATOR_REGRESSION_FAILED", { failedCaseCount: report.failedCaseCount, criticalFailureCount: report.criticalFailureCount }, { failedCaseCount: 0 }, "evidence:evaluator-report"));
    else if (report.criticalFailureCount > 0) add(failedGate(evaluatorGate, "EVALUATOR_CRITICAL_FAILURE", { criticalFailureCount: report.criticalFailureCount }, { criticalFailureCount: 0 }, "evidence:evaluator-report"));
    else if (report.unavailableCaseCount > 0) add(unavailableGate(evaluatorGate, unavailableCriticalRuleCount > 0 ? "EVALUATOR_UNAVAILABLE" : "EVALUATOR_CASES_UNAVAILABLE", { unavailableCaseCount: report.unavailableCaseCount, unavailableCriticalRuleCount }, { unavailableCaseCount: 0 }, "evidence:evaluator-report"));
    else if (unavailableCriticalRuleCount > 0) add(unavailableGate(evaluatorGate, "EVALUATOR_UNAVAILABLE", { unavailableCriticalRuleCount }, { unavailableCriticalRuleCount: 0 }, "evidence:evaluator-report"));
    else add(passedGate(evaluatorGate, "GATE_PASSED", { mode: "structured_report", evaluatedCaseCount: report.evaluatedCaseCount, criticalFailureCount: 0 }, { criticalFailureCount: 0, unavailableCriticalRuleCount: 0 }, "evidence:evaluator-report"));
  } else if (["release_candidate", "production_promotion"].includes(profile)) {
    add(unavailableGate(evaluatorGate, loaded.error || "EVALUATOR_EVIDENCE_MISSING", { mode: "structured_report", evidencePresent: false }, { evidenceRequired: true }, "evidence:evaluator-report"));
  } else {
    const result = await runCommandGate({ gate: evaluatorGate, cwd, commandRunner });
    add(result ? createGateResult({ ...result, reasonCode: result.status === "passed" ? "EVALUATOR_CONTRACT_TESTS_PASSED" : result.reasonCode }) : unavailableGate(evaluatorGate, "EVALUATOR_EVIDENCE_MISSING"));
    evaluator = evaluatorEvidenceFromReport(null);
  }

  const privacyGate = gateById(policy, "privacy.redaction");
  const privacyResult = await runCommandGate({ gate: privacyGate, cwd, commandRunner });
  add(privacyResult ? createGateResult({ ...privacyResult, reasonCode: privacyResult.status === "passed" ? "PII_REDACTION_TESTS_PASSED" : privacyResult.reasonCode }) : unavailableGate(privacyGate, "COMMAND_NOT_FOUND"));

  const budgetContractGate = gateById(policy, "budget.contract_tests");
  const budgetContractResult = await runCommandGate({ gate: budgetContractGate, cwd, commandRunner });
  add(budgetContractResult ? createGateResult({ ...budgetContractResult, reasonCode: budgetContractResult.status === "passed" ? "BUDGET_CONTRACT_TESTS_PASSED" : budgetContractResult.reasonCode }) : unavailableGate(budgetContractGate, "COMMAND_NOT_FOUND"));

  const latencyGate = gateById(policy, "budget.latency");
  const costGate = gateById(policy, "budget.cost");
  const latencyResults = evidence?.latencyResults || [];
  const costResults = evidence?.costResults || [];
  if (evidence) {
    add(budgetGate({ gate: latencyGate, results: latencyResults, type: "latency", policyVersion: LATENCY_BUDGET_POLICY_VERSION, unavailableReason: "LATENCY_EVIDENCE_UNAVAILABLE", exceededReason: "LATENCY_BUDGET_EXCEEDED", invalidReason: "LATENCY_EVIDENCE_INVALID" }));
    add(budgetGate({ gate: costGate, results: costResults, type: "cost", policyVersion: COST_BUDGET_POLICY_VERSION, unavailableReason: "COST_EVIDENCE_UNAVAILABLE", exceededReason: "COST_BUDGET_EXCEEDED", invalidReason: "COST_EVIDENCE_INVALID", allowUnavailable: profile === "release_candidate" }));
  } else {
    add(latencyGate.required
      ? unavailableGate(latencyGate, "LATENCY_EVIDENCE_UNAVAILABLE", { mode: "no_authoritative_observation" }, { evidenceRequired: true }, "evidence:latency")
      : notApplicableGate(latencyGate, "LATENCY_EVIDENCE_UNAVAILABLE", { mode: "contract_tests_only" }));
    add(unavailableGate(costGate, "COST_EVIDENCE_UNAVAILABLE", { mode: "no_authoritative_cost_evidence" }, { productionPromotionRequiresAuthoritativeCost: true }, "evidence:cost"));
  }

  const smokeGateValue = gateById(policy, "staging.smoke");
  const rollbackGateValue = gateById(policy, "release.rollback_target");
  if (evidence) {
    add(smokeGate({ gate: smokeGateValue, evidence: evidence.smoke, actualCommitSha: actualCommit, releaseVersion: resolvedReleaseVersion }));
    add(rollbackGate({ gate: rollbackGateValue, evidence: evidence.rollback, policy, releaseVersion: resolvedReleaseVersion }));
  } else {
    add(smokeGateValue.required
      ? unavailableGate(smokeGateValue, "STAGING_SMOKE_UNAVAILABLE", { reason: "missing_evidence" }, { environment: "staging" }, "evidence:staging-smoke")
      : notApplicableGate(smokeGateValue, "STAGING_SMOKE_UNAVAILABLE", { profileDoesNotRequireStaging: true }));
    add(rollbackGateValue.required
      ? unavailableGate(rollbackGateValue, "ROLLBACK_TARGET_UNKNOWN", { reason: "missing_evidence" }, { immutable: true }, "evidence:rollback")
      : notApplicableGate(rollbackGateValue, "ROLLBACK_TARGET_UNKNOWN", { profileDoesNotRequireRollback: true }));
  }

  const completedAt = now().toISOString();
  const aggregation = aggregateReleaseGateResults({ policy, gates });
  const lock = gates.find((gate) => gate.gateId === "repository.lockfile");
  const manifest = validateReleaseEvidenceManifest({
    schemaVersion: RELEASE_EVIDENCE_MANIFEST_VERSION,
    policyVersion: RELEASE_GATE_POLICY_VERSION,
    profile,
    repository: RELEASE_GATE_REPOSITORY,
    commitSha: actualCommit,
    releaseVersion: resolvedReleaseVersion,
    environment: evidence?.environment || "ci",
    startedAt,
    completedAt,
    overallStatus: aggregation.status,
    overallReasonCodes: aggregation.reasonCodes.filter((code) => RELEASE_GATE_REASON_CODES.includes(code)),
    gates: RELEASE_GATE_IDS.map((gateId) => aggregation.gates.find((gate) => gate.gateId === gateId) || createGateResult({ gateId, status: "failed", severity: "critical", required: true, reasonCode: "GATE_RESULT_MISSING" })),
    datasetEvidence: dataset,
    evaluatorEvidence: evaluator,
    budgetEvidence: budgetEvidence({ latencyResults, costResults, mode: evidence ? "authoritative_observation" : "contract_tests" }),
    privacyEvidence: {
      policyVersion: "trace-redaction-policy-v1",
      mode: "local_fake_provider",
      testsPassed: privacyResult?.status === "passed",
      inputsOutputsEmpty: true,
      sensitiveContentExported: false,
    },
    smokeEvidence: {
      status: gates.find((gate) => gate.gateId === "staging.smoke")?.status || "unavailable",
      environment: evidence?.environment || "ci",
      evidenceRef: evidence?.smoke?.evidenceRef || null,
    },
    rollbackEvidence: {
      status: gates.find((gate) => gate.gateId === "release.rollback_target")?.status || "unavailable",
      targetType: evidence?.rollback?.targetType || null,
      evidenceRef: evidence?.rollback?.evidenceRef || null,
    },
    artifactChecksums: { packageLockSha256: lock?.observed?.packageLockSha256 || sha256Text("package-lock-unavailable") },
  });
  const serialized = serializeReleaseEvidenceManifest(manifest);
  if (outputPath) {
    const absoluteOutput = resolve(cwd, outputPath);
    await mkdir(dirname(absoluteOutput), { recursive: true });
    await writeFile(absoluteOutput, `${serialized}\n`, { mode: 0o600 });
  }
  return Object.freeze({
    policy,
    manifest,
    aggregation,
    exitCode: aggregation.status === "passed" ? 0 : aggregation.gates.some((gate) => gate.required && gate.status === "unavailable") ? 2 : 1,
    outputPath: outputPath ? resolve(cwd, outputPath) : null,
  });
}

export function defaultReleaseGateOutputPath() {
  return join(tmpdir(), "ifixnow-release-gate", `release-evidence-${process.pid}.json`);
}

export function parseReleaseGateArgs(argv = []) {
  const accepted = new Set(["--profile", "--output", "--evidence-file", "--commit-sha", "--release-version"]);
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!accepted.has(key) || index + 1 >= argv.length || argv[index + 1].startsWith("--")) throw new TypeError("Release-gate arguments are invalid.");
    result[key.slice(2).replaceAll("-", "_")] = argv[index + 1];
    index += 1;
  }
  return result;
}
