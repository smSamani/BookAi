import { z } from "zod";
import { createHash } from "node:crypto";
import { isoTimestamp } from "./common.js";
import {
  AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
  AGENT_EVALUATOR_VERSION,
  agentEvaluationReportSchema,
} from "./agentEvaluation.js";
import {
  AGENT_GOLDEN_DATASET_ID,
  AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
  AGENT_GOLDEN_DATASET_VERSION,
} from "./agentGoldenDataset.js";
import {
  BUDGET_RESULT_CONTRACT_VERSION,
  COST_BUDGET_POLICY_VERSION,
  LATENCY_BUDGET_POLICY_VERSION,
  budgetResultSchema,
} from "./costLatencyBudgets.js";

export const RELEASE_GATE_POLICY_VERSION = "release-gate-policy-v1";
export const RELEASE_EVIDENCE_MANIFEST_VERSION = "release-evidence-manifest-v1";
export const RELEASE_GATE_INPUT_VERSION = "release-gate-input-v1";
export const RELEASE_GATE_REPOSITORY = "github.com/smSamani/BookAi";

export const RELEASE_GATE_PROFILES = Object.freeze([
  "pull_request",
  "main",
  "release_candidate",
  "production_promotion",
]);

export const RELEASE_GATE_STATUSES = Object.freeze([
  "passed",
  "failed",
  "unavailable",
  "skipped",
  "not_applicable",
]);

export const RELEASE_GATE_SEVERITIES = Object.freeze(["info", "warning", "critical"]);

export const RELEASE_GATE_IDS = Object.freeze([
  "release.identity",
  "repository.lockfile",
  "repository.test_suite",
  "repository.build",
  "repository.lint",
  "repository.agent_regression",
  "repository.migration_tests",
  "repository.queue_tests",
  "repository.security_tests",
  "repository.okf_validation",
  "repository.secrets_audit",
  "repository.dependency_audit",
  "dataset.integrity",
  "evaluator.deterministic_safety",
  "privacy.redaction",
  "budget.contract_tests",
  "budget.latency",
  "budget.cost",
  "staging.smoke",
  "release.rollback_target",
]);

export const RELEASE_GATE_REASON_CODES = Object.freeze([
  "GATE_PASSED",
  "GATE_FAILED",
  "GATE_UNAVAILABLE",
  "GATE_SKIPPED",
  "GATE_NOT_APPLICABLE",
  "POLICY_INVALID",
  "GATE_RESULT_INVALID",
  "GATE_RESULT_MISSING",
  "GATE_RESULT_DUPLICATE",
  "GATE_ID_UNKNOWN",
  "COMMAND_FAILED",
  "COMMAND_NOT_FOUND",
  "COMMAND_TIMEOUT",
  "COMMAND_OUTPUT_BOUNDED",
  "TESTS_PASSED_WITH_EXPECTED_SKIPS",
  "INFRASTRUCTURE_TESTS_SKIPPED",
  "TEST_SUMMARY_INVALID",
  "LOCKFILE_PRESENT",
  "DATASET_VALIDATED",
  "DATASET_DIGEST_MISMATCH",
  "DATASET_EVIDENCE_MISSING",
  "EVALUATOR_CONTRACT_TESTS_PASSED",
  "EVALUATOR_EVIDENCE_MISSING",
  "EVALUATOR_CRITICAL_FAILURE",
  "EVALUATOR_REGRESSION_FAILED",
  "EVALUATOR_CASES_UNAVAILABLE",
  "EVALUATOR_CASE_COUNT_MISMATCH",
  "EVALUATOR_UNAVAILABLE",
  "PII_REDACTION_TESTS_PASSED",
  "BUDGET_CONTRACT_TESTS_PASSED",
  "LATENCY_EVIDENCE_UNAVAILABLE",
  "LATENCY_BUDGET_EXCEEDED",
  "LATENCY_EVIDENCE_INVALID",
  "COST_EVIDENCE_UNAVAILABLE",
  "COST_BUDGET_EXCEEDED",
  "COST_EVIDENCE_INVALID",
  "COST_EVIDENCE_UNAVAILABLE_APPROVED_PREPRODUCTION",
  "STAGING_SMOKE_UNAVAILABLE",
  "STAGING_SMOKE_FAILED",
  "STAGING_SMOKE_PASSED",
  "ROLLBACK_TARGET_UNKNOWN",
  "ROLLBACK_TARGET_INVALID",
  "ROLLBACK_TARGET_VALID",
  "COMMIT_IDENTITY_MISMATCH",
  "RELEASE_VERSION_INVALID",
  "EVIDENCE_IDENTITY_MISMATCH",
  "EVIDENCE_TAMPERED",
]);

const SHA256 = z.string().regex(/^[a-f0-9]{64}$/);
const COMMIT_SHA = z.string().regex(/^[a-f0-9]{40}$/);
const SAFE_VERSION = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const SAFE_REASON = z.enum(RELEASE_GATE_REASON_CODES);
const SAFE_REF = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/);
const GATE_ID = z.enum(RELEASE_GATE_IDS);
const STATUS = z.enum(RELEASE_GATE_STATUSES);
const SEVERITY = z.enum(RELEASE_GATE_SEVERITIES);

const FORBIDDEN_KEYS = /^(?:raw|payload|logs?|stdout|stderr|input|output|prompt|question|customer|phone|email|address|secret|token|password|credential|database|redis|whatsapp|telegram|privateReasoning|modelOutput)$/iu;
const SECRET_VALUE = /(?:^|[^a-z])(?:sk|pk|rk|ghp|AIza)[A-Za-z0-9_-]{10,}$/u;
const CREDENTIAL_URL = /^[a-z][a-z\d+.-]*:\/\/[^/]*:[^/@]+@/iu;
const PHONE_VALUE = /\+\d[\d ()-]{7,}\d/u;

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertSafeValue(value, seen = new Set(), depth = 0, bytesAtRoot = null) {
  if (depth > 12) throw new TypeError("Release evidence is too deeply nested.");
  if (value === null || typeof value === "boolean" || typeof value === "number") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Release evidence contains a non-finite number.");
    return;
  }
  if (typeof value === "string") {
    if (value.length > 240 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value)) {
      throw new TypeError("Release evidence contains an unsafe string.");
    }
    if (CREDENTIAL_URL.test(value) || SECRET_VALUE.test(value) || PHONE_VALUE.test(value)) {
      throw new TypeError("Release evidence contains a secret or personal identifier.");
    }
    return;
  }
  if (typeof value !== "object" || seen.has(value)) throw new TypeError("Release evidence must contain safe plain data.");
  if (value instanceof Date || value instanceof Error || (!Array.isArray(value) && !isPlainObject(value))) {
    throw new TypeError("Release evidence must contain plain data.");
  }
  seen.add(value);
  if (Array.isArray(value)) {
    if (value.length > 256) throw new RangeError("Release evidence contains too many entries.");
    value.forEach((entry) => assertSafeValue(entry, seen, depth + 1));
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.test(key) || ["__proto__", "prototype", "constructor"].includes(key)) {
        throw new TypeError("Release evidence contains a forbidden field.");
      }
      if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/u.test(key)) throw new TypeError("Release evidence contains an unsafe key.");
      assertSafeValue(child, seen, depth + 1);
    }
  }
  seen.delete(value);
  if (depth === 0) {
    const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
    if (bytes > 512 * 1024) throw new RangeError("Release evidence is too large.");
    if (bytesAtRoot !== null && bytes > bytesAtRoot) throw new RangeError("Release evidence size is invalid.");
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function parseSafe(schema, value) {
  assertSafeValue(value);
  return deepFreeze(schema.parse(value));
}

const safeEvidenceSchema = z.custom((value) => {
  try {
    assertSafeValue(value);
    return true;
  } catch {
    return false;
  }
}, { message: "Evidence must be bounded, plain, and non-sensitive." });

const policyGateSchema = z.strictObject({
  gateId: GATE_ID,
  required: z.boolean(),
  severity: SEVERITY,
});

const releaseGatePolicySchema = z.strictObject({
  policyVersion: z.literal(RELEASE_GATE_POLICY_VERSION),
  gateProfile: z.enum(RELEASE_GATE_PROFILES),
  requiredChecks: z.array(GATE_ID).max(RELEASE_GATE_IDS.length),
  requiredEvidence: z.array(z.enum([
    "checked_in_dataset",
    "deterministic_evaluator_report",
    "authoritative_latency",
    "authoritative_cost",
    "staging_smoke",
    "rollback_target",
  ])).max(8),
  gates: z.array(policyGateSchema).min(1).max(RELEASE_GATE_IDS.length),
  failureBehavior: z.strictObject({
    requiredFailed: z.literal("fail"),
    requiredUnavailable: z.literal("fail"),
    malformedEvidence: z.literal("fail"),
    optionalFailure: z.literal("visible_only"),
  }),
  releaseIdentityPolicy: z.strictObject({
    commitShaRequired: z.literal(true),
    releaseVersionRequired: z.literal(true),
    checkedOutCommitMustMatch: z.literal(true),
    datasetDigestRequired: z.literal(true),
    evaluatorVersion: z.literal(AGENT_EVALUATOR_VERSION),
    budgetPolicyVersions: z.tuple([z.literal(LATENCY_BUDGET_POLICY_VERSION), z.literal(COST_BUDGET_POLICY_VERSION)]),
  }),
  rollbackTargetPolicy: z.strictObject({
    required: z.boolean(),
    allowedTargetTypes: z.array(z.enum(["commit_sha", "release_tag", "artifact_digest"])).min(1).max(3),
    immutableRequired: z.literal(true),
    disallowedMutableNames: z.array(z.string().regex(/^[a-z][a-z0-9_-]{1,31}$/)).max(8),
  }),
});

const gateResultSchema = z.strictObject({
  gateId: GATE_ID,
  status: STATUS,
  severity: SEVERITY,
  required: z.boolean(),
  reasonCode: SAFE_REASON,
  observed: safeEvidenceSchema.nullable(),
  expected: safeEvidenceSchema.nullable(),
  evidenceRef: SAFE_REF.nullable(),
});

const datasetEvidenceSchema = z.strictObject({
  datasetId: z.literal(AGENT_GOLDEN_DATASET_ID),
  datasetVersion: z.literal(AGENT_GOLDEN_DATASET_VERSION),
  schemaVersion: z.literal(AGENT_GOLDEN_DATASET_SCHEMA_VERSION),
  caseCount: z.number().int().positive().max(256),
  requiredScenarioCount: z.number().int().positive().max(256),
  digest: SHA256,
  source: z.literal("checked_in_synthetic"),
});

const evaluatorEvidenceSchema = z.strictObject({
  contractVersion: z.literal(AGENT_EVALUATION_RESULT_SCHEMA_VERSION),
  evaluatorVersion: z.literal(AGENT_EVALUATOR_VERSION),
  datasetId: z.literal(AGENT_GOLDEN_DATASET_ID),
  datasetVersion: z.literal(AGENT_GOLDEN_DATASET_VERSION),
  mode: z.enum(["contract_tests", "structured_report"]),
  evaluatedCaseCount: z.number().int().nonnegative().max(256),
  failedCaseCount: z.number().int().nonnegative().max(256),
  unavailableCaseCount: z.number().int().nonnegative().max(256),
  criticalFailureCount: z.number().int().nonnegative().max(2_048),
  unavailableCriticalRuleCount: z.number().int().nonnegative().max(2_048),
  reportDigest: SHA256.nullable(),
});

const budgetEvidenceSchema = z.strictObject({
  contractVersion: z.literal(BUDGET_RESULT_CONTRACT_VERSION),
  latencyPolicyVersion: z.literal(LATENCY_BUDGET_POLICY_VERSION),
  costPolicyVersion: z.literal(COST_BUDGET_POLICY_VERSION),
  mode: z.enum(["contract_tests", "authoritative_observation"]),
  latencyStatuses: z.array(z.enum(["within_budget", "exceeded", "unavailable", "not_applicable", "invalid"])).max(32),
  costStatuses: z.array(z.enum(["within_budget", "exceeded", "unavailable", "not_applicable", "invalid"])).max(32),
});

const privacyEvidenceSchema = z.strictObject({
  policyVersion: z.string().regex(/^trace-redaction-policy-[a-z0-9-]+$/),
  mode: z.enum(["local_fake_provider", "staging_provider" ]),
  testsPassed: z.boolean(),
  inputsOutputsEmpty: z.boolean(),
  sensitiveContentExported: z.boolean(),
});

const smokeEvidenceSchema = z.strictObject({
  status: z.literal("passed"),
  environment: z.literal("staging"),
  commitSha: COMMIT_SHA,
  releaseVersion: SAFE_VERSION,
  syntheticOnly: z.literal(true),
  evidenceRef: SAFE_REF,
});

const rollbackEvidenceSchema = z.strictObject({
  targetType: z.enum(["commit_sha", "release_tag", "artifact_digest"]),
  target: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/),
  immutable: z.literal(true),
  currentReleaseVersion: SAFE_VERSION,
  evidenceRef: SAFE_REF,
});

export const releaseGateEvidenceInputSchema = z.strictObject({
  schemaVersion: z.literal(RELEASE_GATE_INPUT_VERSION),
  policyVersion: z.literal(RELEASE_GATE_POLICY_VERSION),
  commitSha: COMMIT_SHA,
  releaseVersion: SAFE_VERSION,
  environment: z.enum(["staging", "production"]),
  dataset: datasetEvidenceSchema,
  evaluatorReport: agentEvaluationReportSchema.nullable(),
  latencyResults: z.array(budgetResultSchema).max(32),
  costResults: z.array(budgetResultSchema).max(32),
  smoke: smokeEvidenceSchema.nullable(),
  rollback: rollbackEvidenceSchema.nullable(),
});

export const releaseGateResultSchema = gateResultSchema;
export const releaseGatePolicyContractSchema = releaseGatePolicySchema;

export const releaseEvidenceManifestSchema = z.strictObject({
  schemaVersion: z.literal(RELEASE_EVIDENCE_MANIFEST_VERSION),
  policyVersion: z.literal(RELEASE_GATE_POLICY_VERSION),
  profile: z.enum(RELEASE_GATE_PROFILES),
  repository: z.literal(RELEASE_GATE_REPOSITORY),
  commitSha: COMMIT_SHA,
  releaseVersion: SAFE_VERSION,
  environment: z.enum(["ci", "staging", "production"]),
  startedAt: isoTimestamp,
  completedAt: isoTimestamp,
  overallStatus: z.enum(["passed", "failed"]),
  overallReasonCodes: z.array(SAFE_REASON).max(32),
  gates: z.array(gateResultSchema).min(RELEASE_GATE_IDS.length).max(RELEASE_GATE_IDS.length),
  datasetEvidence: datasetEvidenceSchema,
  evaluatorEvidence: evaluatorEvidenceSchema,
  budgetEvidence: budgetEvidenceSchema,
  privacyEvidence: privacyEvidenceSchema,
  smokeEvidence: z.strictObject({
    status: STATUS,
    environment: z.enum(["ci", "staging", "production"]),
    evidenceRef: SAFE_REF.nullable(),
  }),
  rollbackEvidence: z.strictObject({
    status: STATUS,
    targetType: z.enum(["commit_sha", "release_tag", "artifact_digest"]).nullable(),
    evidenceRef: SAFE_REF.nullable(),
  }),
  artifactChecksums: z.strictObject({ packageLockSha256: SHA256 }),
});

function sortedObject(value) {
  if (Array.isArray(value)) return value.map(sortedObject);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedObject(value[key])]));
  }
  return value;
}

function unique(values, message) {
  if (new Set(values).size !== values.length) throw new TypeError(message);
}

function profileRequired(profile, gateId) {
  const always = new Set([
    "release.identity",
    "repository.lockfile",
    "repository.test_suite",
    "repository.build",
    "repository.lint",
    "repository.agent_regression",
    "repository.migration_tests",
    "repository.security_tests",
    "repository.okf_validation",
    "repository.secrets_audit",
    "repository.dependency_audit",
    "dataset.integrity",
    "evaluator.deterministic_safety",
    "privacy.redaction",
    "budget.contract_tests",
  ]);
  if (always.has(gateId)) return true;
  if (gateId === "repository.queue_tests") return ["release_candidate", "production_promotion"].includes(profile);
  if (gateId === "budget.latency") return ["release_candidate", "production_promotion"].includes(profile);
  if (gateId === "budget.cost") return profile === "production_promotion";
  if (gateId === "staging.smoke" || gateId === "release.rollback_target") return ["release_candidate", "production_promotion"].includes(profile);
  return false;
}

export function createReleaseGatePolicy(profile) {
  if (!RELEASE_GATE_PROFILES.includes(profile)) throw new TypeError("Unknown release-gate profile.");
  const gates = RELEASE_GATE_IDS.map((gateId) => ({
    gateId,
    required: profileRequired(profile, gateId),
    severity: ["staging.smoke", "release.rollback_target", "budget.cost", "budget.latency"].includes(gateId) ? "critical" : "warning",
  }));
  const requiredEvidence = ["checked_in_dataset"];
  if (["release_candidate", "production_promotion"].includes(profile)) {
    requiredEvidence.push("deterministic_evaluator_report", "authoritative_latency", "staging_smoke", "rollback_target");
  }
  if (profile === "production_promotion") requiredEvidence.push("authoritative_cost");
  return validateReleaseGatePolicy({
    policyVersion: RELEASE_GATE_POLICY_VERSION,
    gateProfile: profile,
    requiredChecks: gates.filter((gate) => gate.required).map((gate) => gate.gateId),
    requiredEvidence,
    gates,
    failureBehavior: {
      requiredFailed: "fail",
      requiredUnavailable: "fail",
      malformedEvidence: "fail",
      optionalFailure: "visible_only",
    },
    releaseIdentityPolicy: {
      commitShaRequired: true,
      releaseVersionRequired: true,
      checkedOutCommitMustMatch: true,
      datasetDigestRequired: true,
      evaluatorVersion: AGENT_EVALUATOR_VERSION,
      budgetPolicyVersions: [LATENCY_BUDGET_POLICY_VERSION, COST_BUDGET_POLICY_VERSION],
    },
    rollbackTargetPolicy: {
      required: ["release_candidate", "production_promotion"].includes(profile),
      allowedTargetTypes: ["commit_sha", "release_tag", "artifact_digest"],
      immutableRequired: true,
      disallowedMutableNames: ["latest", "main", "master", "develop", "staging", "production", "release"],
    },
  });
}

export function validateReleaseGatePolicy(value) {
  const parsed = parseSafe(releaseGatePolicySchema, value);
  unique(parsed.requiredChecks, "Release-gate required checks must be unique.");
  unique(parsed.gates.map((gate) => gate.gateId), "Release-gate policy gate IDs must be unique.");
  const declaredRequired = parsed.gates.filter((gate) => gate.required).map((gate) => gate.gateId).sort();
  if (JSON.stringify(declaredRequired) !== JSON.stringify([...parsed.requiredChecks].sort())) {
    throw new TypeError("Release-gate requiredChecks does not match gate declarations.");
  }
  return parsed;
}

export function validateReleaseGateEvidenceInput(value) {
  const parsed = parseSafe(releaseGateEvidenceInputSchema, value);
  if (parsed.evaluatorReport) {
    if (parsed.evaluatorReport.datasetId !== AGENT_GOLDEN_DATASET_ID
      || parsed.evaluatorReport.datasetVersion !== AGENT_GOLDEN_DATASET_VERSION) {
      throw new TypeError("Evaluator evidence does not belong to the approved dataset.");
    }
  }
  return parsed;
}

export function validateReleaseGateResult(value) {
  return parseSafe(gateResultSchema, value);
}

export function validateReleaseEvidenceManifest(value) {
  const parsed = parseSafe(releaseEvidenceManifestSchema, value);
  unique(parsed.gates.map((gate) => gate.gateId), "Release evidence gate IDs must be unique.");
  return parsed;
}

export function serializeReleaseEvidenceManifest(value) {
  return JSON.stringify(sortedObject(validateReleaseEvidenceManifest(value)));
}

export function sha256Text(value) {
  return createHash("sha256").update(String(value), "utf8").digest("hex");
}

export function validateRollbackTarget({ targetType, target, currentReleaseVersion, policy = null } = {}) {
  const allowed = policy?.rollbackTargetPolicy?.allowedTargetTypes || ["commit_sha", "release_tag", "artifact_digest"];
  if (!allowed.includes(targetType) || typeof target !== "string" || typeof currentReleaseVersion !== "string") return false;
  if (["latest", "main", "master", "develop", "staging", "production", "release"].includes(target.toLowerCase())) return false;
  if (targetType === "commit_sha" && !/^[a-f0-9]{40}$/u.test(target)) return false;
  if (targetType === "artifact_digest" && !/^sha256:[a-f0-9]{64}$/u.test(target)) return false;
  if (targetType === "release_tag" && !/^v?[0-9][A-Za-z0-9._-]{0,63}$/u.test(target)) return false;
  return target !== currentReleaseVersion;
}

export function createGateResult({
  gateId,
  status,
  severity = "warning",
  required = false,
  reasonCode,
  observed = null,
  expected = null,
  evidenceRef = null,
} = {}) {
  return validateReleaseGateResult({ gateId, status, severity, required, reasonCode, observed, expected, evidenceRef });
}

export function aggregateReleaseGateResults({ policy, gates } = {}) {
  const parsedPolicy = validateReleaseGatePolicy(policy);
  if (!Array.isArray(gates)) throw new TypeError("Release-gate results must be an array.");
  const diagnostics = [];
  const seen = new Set();
  const parsed = [];
  for (const gate of gates) {
    if (!RELEASE_GATE_IDS.includes(gate?.gateId)) diagnostics.push("GATE_ID_UNKNOWN");
    else if (seen.has(gate.gateId)) diagnostics.push("GATE_RESULT_DUPLICATE");
    else {
      seen.add(gate.gateId);
      try {
        parsed.push(validateReleaseGateResult(gate));
      } catch {
        diagnostics.push("GATE_RESULT_INVALID");
      }
    }
  }
  for (const gate of parsedPolicy.gates) {
    if (!seen.has(gate.gateId)) diagnostics.push("GATE_RESULT_MISSING");
  }
  const requiredFailures = parsed.filter((gate) => gate.required && gate.status !== "passed");
  const optionalFailures = parsed.filter((gate) => !gate.required && ["failed", "unavailable"].includes(gate.status));
  const reasonCodes = [...new Set([
    ...diagnostics,
    ...requiredFailures.map((gate) => gate.reasonCode),
  ])];
  return Object.freeze({
    status: diagnostics.length || requiredFailures.length ? "failed" : "passed",
    requiredFailureCount: requiredFailures.length + diagnostics.length,
    optionalFailureCount: optionalFailures.length,
    reasonCodes,
    gates: parsed,
  });
}

export function releaseGatePolicyFor(profile) {
  return createReleaseGatePolicy(profile);
}
