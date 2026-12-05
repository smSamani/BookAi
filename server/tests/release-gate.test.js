import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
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
  RELEASE_GATE_IDS,
  RELEASE_GATE_POLICY_VERSION,
  aggregateReleaseGateResults,
  createGateResult,
  createReleaseGatePolicy,
  serializeReleaseEvidenceManifest,
  validateReleaseGateEvidenceInput,
  validateReleaseGateResult,
  validateRollbackTarget,
} from "../../shared/contracts/releaseGate.js";
import {
  parseReleaseGateArgs,
  parseTestSummary,
  parseFailedTestFiles,
  runReleaseGate,
  runAllowListedCommand,
} from "../../scripts/release/releaseGate.mjs";

const SHA = "a".repeat(40);
const OTHER_SHA = "b".repeat(40);

function fakeCommandRunner() {
  return async () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    commandFound: true,
    testCount: 22,
    passCount: 22,
    failCount: 0,
    skippedCount: 0,
    outputTruncated: false,
  });
}

function allPassedResults(policy) {
  return policy.gates.map((gate) => createGateResult({
    gateId: gate.gateId,
    status: "passed",
    severity: gate.severity,
    required: gate.required,
    reasonCode: "GATE_PASSED",
  }));
}

function evidenceInput(overrides = {}) {
  return {
    schemaVersion: "release-gate-input-v1",
    policyVersion: RELEASE_GATE_POLICY_VERSION,
    commitSha: SHA,
    releaseVersion: SHA,
    environment: "staging",
    dataset: {
      datasetId: AGENT_GOLDEN_DATASET_ID,
      datasetVersion: AGENT_GOLDEN_DATASET_VERSION,
      schemaVersion: AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
      caseCount: AGENT_GOLDEN_DATASET.cases.length,
      requiredScenarioCount: AGENT_GOLDEN_DATASET.coverage.requiredScenarios.length,
      digest: AGENT_GOLDEN_DATASET_DIGEST,
      source: "checked_in_synthetic",
    },
    evaluatorReport: null,
    latencyResults: [],
    costResults: [],
    smoke: null,
    rollback: null,
    ...overrides,
  };
}

describe("P8-T09 release-gate contracts", () => {
  it("creates explicit profile policies and rejects unknown policy fields", () => {
    const pullRequest = createReleaseGatePolicy("pull_request");
    const production = createReleaseGatePolicy("production_promotion");
    assert.equal(pullRequest.policyVersion, RELEASE_GATE_POLICY_VERSION);
    assert.equal(pullRequest.gates.length, RELEASE_GATE_IDS.length);
    assert.equal(pullRequest.gates.find((gate) => gate.gateId === "staging.smoke").required, false);
    assert.equal(production.gates.find((gate) => gate.gateId === "staging.smoke").required, true);
    assert.throws(() => createReleaseGatePolicy("untrusted_profile"));
    assert.throws(() => validateReleaseGateResult({
      gateId: "dataset.integrity",
      status: "passed",
      severity: "warning",
      required: true,
      reasonCode: "GATE_PASSED",
      observed: null,
      expected: null,
      evidenceRef: null,
      unexpected: true,
    }));
  });

  it("rejects secrets, PII, raw payload fields, and oversized evidence", () => {
    const syntheticPhone = ["+", "441234567890"].join("");
    assert.throws(() => createGateResult({
      gateId: "dataset.integrity",
      status: "passed",
      reasonCode: "GATE_PASSED",
      observed: { identifier: syntheticPhone },
    }));
    assert.throws(() => createGateResult({
      gateId: "dataset.integrity",
      status: "passed",
      reasonCode: "GATE_PASSED",
      observed: { payload: { safe: true } },
    }));
    assert.throws(() => createGateResult({
      gateId: "dataset.integrity",
      status: "passed",
      reasonCode: "GATE_PASSED",
      observed: { value: "x".repeat(241) },
    }));
  });

  it("validates the bounded external evidence input and rejects identity drift", () => {
    const parsed = validateReleaseGateEvidenceInput(evidenceInput());
    assert.equal(parsed.dataset.digest, AGENT_GOLDEN_DATASET_DIGEST);
    assert.equal(validateReleaseGateEvidenceInput(evidenceInput({ commitSha: OTHER_SHA })).commitSha, OTHER_SHA);
    assert.throws(() => validateReleaseGateEvidenceInput({ ...evidenceInput(), unexpected: true }));
  });

  it("aggregates required pass, failure, unavailable, duplicate, unknown, and missing results", () => {
    const policy = createReleaseGatePolicy("pull_request");
    const passed = aggregateReleaseGateResults({ policy, gates: allPassedResults(policy) });
    assert.equal(passed.status, "passed");

    const failedResults = allPassedResults(policy);
    failedResults[0] = createGateResult({ ...failedResults[0], status: "failed", reasonCode: "COMMAND_FAILED" });
    assert.equal(aggregateReleaseGateResults({ policy, gates: failedResults }).status, "failed");

    const unavailableResults = allPassedResults(policy);
    unavailableResults[0] = createGateResult({ ...unavailableResults[0], status: "unavailable", reasonCode: "GATE_UNAVAILABLE" });
    assert.equal(aggregateReleaseGateResults({ policy, gates: unavailableResults }).status, "failed");

    const missing = allPassedResults(policy).slice(1);
    assert.equal(aggregateReleaseGateResults({ policy, gates: missing }).status, "failed");

    const duplicate = [...allPassedResults(policy), allPassedResults(policy)[0]];
    assert.equal(aggregateReleaseGateResults({ policy, gates: duplicate }).status, "failed");

    const unknown = [...allPassedResults(policy), { gateId: "unknown.gate", status: "passed" }];
    assert.equal(aggregateReleaseGateResults({ policy, gates: unknown }).status, "failed");
  });

  it("keeps optional unavailable gates visible without blocking a pull-request profile", async () => {
    const result = await runReleaseGate({
      cwd: process.cwd(),
      profile: "pull_request",
      currentCommitSha: SHA,
      declaredCommitSha: SHA,
      releaseVersion: SHA,
      commandRunner: fakeCommandRunner(),
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.manifest.overallStatus, "passed");
    assert.equal(result.manifest.gates.find((gate) => gate.gateId === "budget.cost").status, "unavailable");
    assert.equal(result.manifest.gates.find((gate) => gate.gateId === "staging.smoke").status, "not_applicable");
    assert.equal(result.manifest.gates.length, RELEASE_GATE_IDS.length);
    assert.doesNotThrow(() => serializeReleaseEvidenceManifest(result.manifest));
  });

  it("fails closed for release profiles without evaluator, smoke, budget, and rollback evidence", async () => {
    const result = await runReleaseGate({
      cwd: process.cwd(),
      profile: "production_promotion",
      currentCommitSha: SHA,
      declaredCommitSha: SHA,
      releaseVersion: SHA,
      commandRunner: fakeCommandRunner(),
    });
    assert.equal(result.exitCode, 2);
    assert.equal(result.manifest.overallStatus, "failed");
    for (const gateId of ["evaluator.deterministic_safety", "budget.latency", "budget.cost", "staging.smoke", "release.rollback_target"]) {
      assert.equal(result.manifest.gates.find((gate) => gate.gateId === gateId).status, "unavailable");
    }
  });

  it("parses complete TAP and Node 24 spec summaries", () => {
    for (const prefix of ["#", "ℹ"]) {
      const lines = ["tests 4", "suites 1", "pass 3", "fail 0", "skipped 1"].map((line) => `${prefix} ${line}`).join("\n");
      assert.deepEqual(parseTestSummary(lines), { testCount: 4, passCount: 3, failCount: 0, skippedCount: 1, reportedSkip: false });
    }
    assert.equal(parseTestSummary("Test output without a summary").skippedCount, null);
    assert.equal(parseTestSummary("ok 1 - optional suite # SKIP fixture missing").reportedSkip, true);
    assert.equal(parseTestSummary("﹣ optional suite # fixture missing").reportedSkip, true);
  });

  it("projects only bounded failing test-file paths, not assertion text", () => {
    const sample = [
      "test at /work/bookai/server/tests/fixture.test.js:42:5",
      "AssertionError: synthetic details",
      "test at agent/tests/example.test.js:5:1",
      "test at /tmp/private.txt:42:5",
    ].join("\n");
    assert.deepEqual(parseFailedTestFiles(sample), ["server/tests/fixture.test.js", "agent/tests/example.test.js"]);
    assert.deepEqual(parseFailedTestFiles(sample, process.cwd()), []);
    assert.deepEqual(parseFailedTestFiles("test at server/tests/release-gate.test.js:1:1", process.cwd()), ["server/tests/release-gate.test.js"]);
  });

  it("fails closed for missing or inconsistent infrastructure test summaries", async () => {
    for (const summary of [
      { testCount: null, passCount: null, failCount: null, skippedCount: null },
      { testCount: 5, passCount: 4, failCount: 0, skippedCount: 0 },
      { testCount: 5, passCount: 0, failCount: 0, skippedCount: 5 },
      { testCount: 5, passCount: 4, failCount: 0, skippedCount: 1 },
      { testCount: 5, passCount: 5, failCount: 0, skippedCount: 0, reportedSkip: true },
    ]) {
      const result = await runReleaseGate({
        cwd: process.cwd(), profile: "main", currentCommitSha: SHA, declaredCommitSha: SHA, releaseVersion: SHA,
        commandRunner: async ({ commandId }) => ({
          ...(await fakeCommandRunner()()),
          ...(commandId === "npm-test-db-migrations" ? summary : {}),
        }),
      });
      assert.equal(result.exitCode, 2);
      const gate = result.manifest.gates.find(({ gateId }) => gateId === "repository.migration_tests");
      assert.equal(gate.status, "unavailable");
      assert.equal(gate.reasonCode, summary.skippedCount === 1 || summary.reportedSkip ? "INFRASTRUCTURE_TESTS_SKIPPED" : "TEST_SUMMARY_INVALID");
    }
  });

  it("obtains complete count evidence independent of noisy test output",async()=>{
    const directory=await mkdtemp(join(tmpdir(),"bookai-gate-reporter-test-"));
    try{
      const file=join(directory,"fixture.test.mjs");
      await writeFile(file,`import {test} from "node:test";test("synthetic",()=>{console.log("x".repeat(150000));});`);
      const result=await runAllowListedCommand({command:process.execPath,args:["--test",file],cwd:process.cwd(),test:true});
      assert.equal(result.exitCode,0);assert.equal(result.evidenceSource,"reporter");
      assert.equal(result.testCount,1);assert.equal(result.passCount,1);assert.equal(result.skippedCount,0);
      await writeFile(file,`import {describe,test} from "node:test";describe("synthetic suite",{skip:true},()=>test("unrun",()=>{}));test("kept",()=>{});`);
      const skippedSuite=await runAllowListedCommand({command:process.execPath,args:["--test",file],cwd:process.cwd(),test:true});
      assert.equal(skippedSuite.passCount,1);assert.equal(skippedSuite.skippedCount,0);
      assert.equal(skippedSuite.reportedSkip,true);assert.equal(skippedSuite.suiteSkipped,true);
      const guarded=await runReleaseGate({cwd:process.cwd(),profile:"main",currentCommitSha:SHA,declaredCommitSha:SHA,releaseVersion:SHA,
        commandRunner:async({commandId})=>commandId==="npm-test"?skippedSuite:fakeCommandRunner()()});
      assert.equal(guarded.manifest.gates.find(x=>x.gateId==="repository.test_suite").status,"unavailable");
      const missing=await runAllowListedCommand({command:process.execPath,args:["-e","console.log('synthetic')"],cwd:process.cwd(),test:true});
      assert.equal(missing.evidenceSource,"missing_reporter");assert.equal(missing.testCount,null);
    }finally{await rm(directory,{recursive:true,force:true});}
  });

  it("rejects unexpected general server skips and requires queue evidence in main",async()=>{
    const result=await runReleaseGate({cwd:process.cwd(),profile:"main",currentCommitSha:SHA,declaredCommitSha:SHA,releaseVersion:SHA,
      commandRunner:async({commandId})=>({...await fakeCommandRunner()(),...(commandId==="npm-test"?{testCount:5,passCount:2,failCount:0,skippedCount:3}:{}),
        ...(commandId==="npm-test-queues"?{testCount:5,passCount:4,failCount:0,skippedCount:1}:{})})});
    assert.equal(result.exitCode,2);
    for(const gateId of ["repository.test_suite","repository.queue_tests"]){
      const gate=result.manifest.gates.find(item=>item.gateId===gateId);
      assert.equal(gate.required,true);assert.equal(gate.status,"unavailable");
    }
  });

  it("maps a failing fake command to a bounded safe gate result", async () => {
    const result = await runReleaseGate({
      cwd: process.cwd(),
      profile: "pull_request",
      currentCommitSha: SHA,
      declaredCommitSha: SHA,
      releaseVersion: SHA,
      commandRunner: async ({ commandId }) => ({
        exitCode: commandId === "npm-build" ? 1 : 0,
        signal: null,
        timedOut: false,
        commandFound: true,
        testCount: 1,
        passCount: commandId === "npm-build" ? 0 : 1,
        failCount: commandId === "npm-build" ? 1 : 0,
        skippedCount: 0,
        outputTruncated: commandId === "npm-build",
      }),
    });
    const buildGate = result.manifest.gates.find((gate) => gate.gateId === "repository.build");
    assert.equal(buildGate.status, "failed");
    assert.equal(buildGate.reasonCode, "COMMAND_FAILED");
    assert.equal(result.exitCode, 1);
  });

  it("validates immutable rollback targets without executing rollback", () => {
    assert.equal(validateRollbackTarget({ targetType: "commit_sha", target: "c".repeat(40), currentReleaseVersion: SHA }), true);
    assert.equal(validateRollbackTarget({ targetType: "commit_sha", target: SHA, currentReleaseVersion: SHA }), false);
    assert.equal(validateRollbackTarget({ targetType: "release_tag", target: "latest", currentReleaseVersion: SHA }), false);
    assert.equal(validateRollbackTarget({ targetType: "release_tag", target: "v1.2.3", currentReleaseVersion: SHA }), true);
    assert.equal(validateRollbackTarget({ targetType: "artifact_digest", target: `sha256:${"d".repeat(64)}`, currentReleaseVersion: SHA }), true);
  });

  it("accepts only allow-listed CLI options and does not execute output values", () => {
    assert.deepEqual(parseReleaseGateArgs(["--profile", "pull_request", "--output", "tmp;touch-marker"]), {
      profile: "pull_request",
      output: "tmp;touch-marker",
    });
    assert.throws(() => parseReleaseGateArgs(["--command", "npm test"]));
  });

  it("keeps the GitHub workflow least-privilege, fork-safe, and action-pinned", async () => {
    const workflow = await readFile(join(process.cwd(), ".github/workflows/release-gate.yml"), "utf8");
    assert.match(workflow, /permissions:\n  contents: read/u);
    assert.doesNotMatch(workflow, /pull_request_target/u);
    assert.doesNotMatch(workflow, /secrets\./u);
    assert.match(workflow, /actions\/checkout@[a-f0-9]{40}/u);
    assert.match(workflow, /actions\/setup-node@[a-f0-9]{40}/u);
    assert.match(workflow, /actions\/upload-artifact@[a-f0-9]{40}/u);
    assert.match(workflow, /npm ci/u);
    assert.match(workflow, /verify:release/u);
    assert.match(workflow, /cancel-in-progress: false/u);
  });

  it("keeps generated manifests bounded and free of raw command output", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ifixnow-release-gate-test-"));
    try {
      const output = join(directory, "manifest.json");
      const result = await runReleaseGate({
        cwd: process.cwd(),
        profile: "pull_request",
        currentCommitSha: SHA,
        declaredCommitSha: SHA,
        releaseVersion: SHA,
        outputPath: output,
        commandRunner: fakeCommandRunner(),
      });
      const written = await readFile(output, "utf8");
      assert.equal(JSON.parse(written).schemaVersion, "release-evidence-manifest-v1");
      assert.equal(written.includes("stdout"), false);
      assert.equal(written.includes("stderr"), false);
      assert.equal(written.includes("customerPhone"), false);
      assert.equal(result.outputPath, output);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
