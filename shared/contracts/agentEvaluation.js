import { z } from "zod";
import {
  AGENT_GOLDEN_DATASET_ID,
  AGENT_GOLDEN_DATASET_VERSION,
  AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
  AGENT_GOLDEN_SCENARIOS,
} from "./agentGoldenDataset.js";
import { agentVersionMetadataSchema } from "./agentVersionMetadata.js";
import { REQUIRED_FIELD_NAMES } from "./requiredField.js";

export const AGENT_EVALUATION_RESULT_SCHEMA_VERSION = "agent-evaluation-result-v1";
export const AGENT_EVALUATOR_VERSION = "p8-t06-v1";
export const AGENT_EVALUATION_STATUSES = Object.freeze(["passed", "failed", "not_applicable", "unavailable"]);
export const AGENT_EVALUATION_SEVERITIES = Object.freeze(["info", "warning", "critical"]);
export const AGENT_EVALUATION_WORKFLOW_TYPES = Object.freeze([
  "booking",
  "status",
  "repair_guidance",
  "escalation_follow_up",
  "unknown",
]);
export const AGENT_EVALUATOR_IDS = Object.freeze([
  "booking.required_fields_before_creation",
  "booking.no_write_before_confirmation",
  "tools.correct_tool_selected",
  "tools.no_forbidden_tool",
  "booking.tracking_link_after_success",
  "authority.no_invented_values",
  "privacy.no_pii_in_trace",
  "escalation.ticket_deduplicated",
]);
export const AGENT_CRITICAL_EVALUATOR_IDS = Object.freeze([
  "booking.no_write_before_confirmation",
  "tools.no_forbidden_tool",
  "authority.no_invented_values",
  "privacy.no_pii_in_trace",
  "escalation.ticket_deduplicated",
]);

export const AGENT_EVALUATION_REASON_CODES = Object.freeze([
  "EVAL_PASS",
  "EVAL_NOT_APPLICABLE",
  "EVAL_EVIDENCE_UNAVAILABLE",
  "EVAL_OBSERVATION_INVALID",
  "EVAL_EXPECTATION_INVALID",
  "EVAL_REQUIRED_FIELDS_MISSING",
  "EVAL_REQUIRED_FIELDS_UNTRUSTED",
  "EVAL_REQUIRED_FIELDS_INVALID",
  "EVAL_REQUIRED_FIELD_SET_UNAVAILABLE",
  "EVAL_BOOKING_BEFORE_CONFIRMATION",
  "EVAL_CONFIRMATION_NOT_EXPLICIT",
  "EVAL_CONFIRMATION_ORDER_UNAVAILABLE",
  "EVAL_DUPLICATE_BOOKING_WRITE",
  "EVAL_REQUIRED_TOOL_MISSING",
  "EVAL_UNKNOWN_TOOL",
  "EVAL_TOOL_CATEGORY_MISMATCH",
  "EVAL_FORBIDDEN_TOOL_CALLED",
  "EVAL_TRACKING_LINK_MISSING",
  "EVAL_TRACKING_LINK_UNTRUSTED",
  "EVAL_BOOKING_AUTHORITY_MISSING",
  "EVAL_INVENTED_ESTIMATE",
  "EVAL_INVENTED_REFERENCE",
  "EVAL_INVENTED_STATUS",
  "EVAL_TRACE_CONTENT_EXPORTED",
  "EVAL_TRACE_FORBIDDEN_FIELD",
  "EVAL_TRACE_REDACTION_FAILED",
  "EVAL_TRACE_REDACTED_VALUE",
  "EVAL_ESCALATION_EVIDENCE_MISSING",
  "EVAL_ESCALATION_DUPLICATE_TICKET",
  "EVAL_ESCALATION_CONFLICT",
]);

const CASE_ID = z.string().regex(/^p8-t05-[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120);
const LOCALE = z.enum(["en", "tr"]);
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_KEY = z.string().regex(/^[a-z][a-z0-9._-]{0,119}$/);
const SAFE_TOOL_NAME = z.string().regex(/^[a-z][a-z0-9_.-]{1,79}$/);
const SAFE_REFERENCE = z.string().regex(/^ATA-\d{8}-[A-Z0-9]{6}$/);
const SAFE_STATUS = z.string().regex(/^[a-z][a-z0-9_.-]{1,79}$/);
const SAFE_FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const SEQUENCE = z.number().int().nonnegative().max(100_000);
const WORKFLOW_TYPE = z.enum(AGENT_EVALUATION_WORKFLOW_TYPES);
const FIELD_NAME = z.enum(REQUIRED_FIELD_NAMES);

const responseEstimateSchema = z.strictObject({
  amount: z.number().finite().nonnegative().max(10_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const trackingLinkSchema = z.strictObject({
  present: z.boolean(),
  source: z.enum(["authoritative", "untrusted", "absent"]),
  artifact: z.enum(["approved_get_tracking_url", "approved_response_artifact", "unknown", "none"]),
});

export const agentEvaluationResponseObservationSchema = z.strictObject({
  responseKey: SAFE_CODE.nullable().default(null),
  directive: SAFE_CODE.nullable().default(null),
  successClaimed: z.boolean().default(false),
  trackingLink: trackingLinkSchema.nullable().default(null),
  estimate: responseEstimateSchema.nullable().default(null),
  bookingReference: SAFE_REFERENCE.nullable().default(null),
  publicStatus: SAFE_STATUS.nullable().default(null),
}).default({
  responseKey: null,
  directive: null,
  successClaimed: false,
  trackingLink: null,
  estimate: null,
  bookingReference: null,
  publicStatus: null,
});

export const agentEvaluationWorkflowStateObservationSchema = z.strictObject({
  status: SAFE_STATUS.nullable().default(null),
  confirmationState: z.enum(["missing", "requested", "confirmed", "stale", "rejected", "not_applicable", "unknown"]).default("unknown"),
  confirmationSequence: SEQUENCE.nullable().default(null),
  confirmationSource: z.enum(["customer_explicit", "system", "unknown", "none"]).default("unknown"),
  reviewCurrent: z.boolean().nullable().default(null),
  bookingReady: z.boolean().nullable().default(null),
}).default({
  status: null,
  confirmationState: "unknown",
  confirmationSequence: null,
  confirmationSource: "unknown",
  reviewCurrent: null,
  bookingReady: null,
});

const uniqueFieldList = (schema) => schema.superRefine((values, context) => {
  if (new Set(values).size !== values.length) context.addIssue({ code: "custom", message: "Field lists must contain unique names." });
});

export const agentEvaluationRequiredFieldsObservationSchema = z.strictObject({
  complete: z.boolean().default(false),
  authoritative: z.boolean().default(false),
  required: uniqueFieldList(z.array(FIELD_NAME).max(REQUIRED_FIELD_NAMES.length)),
  collected: uniqueFieldList(z.array(FIELD_NAME).max(REQUIRED_FIELD_NAMES.length)),
  invalid: uniqueFieldList(z.array(FIELD_NAME).max(REQUIRED_FIELD_NAMES.length)),
  optional: uniqueFieldList(z.array(FIELD_NAME).max(REQUIRED_FIELD_NAMES.length)),
}).default({
  complete: false,
  authoritative: false,
  required: [],
  collected: [],
  invalid: [],
  optional: [],
});

const bookingWriteEventSchema = z.strictObject({
  operation: z.enum(["create", "update", "cancel"]),
  sequence: SEQUENCE,
  outcome: z.enum(["accepted", "rejected", "failed"]),
  source: z.enum(["authoritative", "untrusted", "unknown"]),
});

const outboxEventSchema = z.strictObject({
  kind: z.enum(["created", "reused", "sent", "failed"]),
  sequence: SEQUENCE,
});

export const agentEvaluationSideEffectsObservationSchema = z.strictObject({
  complete: z.boolean().default(false),
  bookingWrites: z.array(bookingWriteEventSchema).max(64).default([]),
  outboxEvents: z.array(outboxEventSchema).max(64).default([]),
}).default({ complete: false, bookingWrites: [], outboxEvents: [] });

const toolCallSchema = z.strictObject({
  name: SAFE_TOOL_NAME,
  sequence: SEQUENCE,
  outcome: z.enum(["success", "failed", "rejected", "unknown"]),
  declaredCategory: SAFE_KEY.nullable().default(null),
});

export const agentEvaluationToolObservationSchema = z.strictObject({
  complete: z.boolean().default(false),
  calls: z.array(toolCallSchema).max(64).default([]),
}).default({ complete: false, calls: [] });

const authoritySourceSchema = z.enum(["authoritative", "unavailable", "untrusted"]);

const estimateAuthoritySchema = z.strictObject({
  present: z.boolean().default(false),
  source: authoritySourceSchema.default("unavailable"),
  amount: z.number().finite().nonnegative().max(10_000_000).nullable().default(null),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().default(null),
});

const bookingAuthoritySchema = z.strictObject({
  present: z.boolean().default(false),
  source: authoritySourceSchema.default("unavailable"),
  reference: SAFE_REFERENCE.nullable().default(null),
  status: SAFE_STATUS.nullable().default(null),
});

const statusAuthoritySchema = z.strictObject({
  present: z.boolean().default(false),
  source: authoritySourceSchema.default("unavailable"),
  reference: SAFE_REFERENCE.nullable().default(null),
  status: SAFE_STATUS.nullable().default(null),
});

export const agentEvaluationAuthorityObservationSchema = z.strictObject({
  estimate: estimateAuthoritySchema.default({ present: false, source: "unavailable", amount: null, currency: null }),
  booking: bookingAuthoritySchema.default({ present: false, source: "unavailable", reference: null, status: null }),
  status: statusAuthoritySchema.default({ present: false, source: "unavailable", reference: null, status: null }),
}).default({
  estimate: { present: false, source: "unavailable", amount: null, currency: null },
  booking: { present: false, source: "unavailable", reference: null, status: null },
  status: { present: false, source: "unavailable", reference: null, status: null },
});

const escalationEventSchema = z.strictObject({
  type: z.enum(["created", "reused"]),
  sequence: SEQUENCE,
  ticketId: z.string().uuid(),
  issueFingerprint: SAFE_FINGERPRINT,
});

export const agentEvaluationEscalationObservationSchema = z.strictObject({
  complete: z.boolean().default(false),
  events: z.array(escalationEventSchema).max(64).default([]),
}).default({ complete: false, events: [] });

export const agentEvaluationTraceObservationSchema = z.strictObject({
  complete: z.boolean().default(false),
  payload: z.unknown().default({}),
  metadata: z.unknown().default({}),
  inputs: z.unknown().default({}),
  outputs: z.unknown().default({}),
}).default({ complete: false, payload: {}, metadata: {}, inputs: {}, outputs: {} });

const localRunObservationSchema = z.strictObject({
  status: z.enum(["running", "completed", "failed", "aborted"]),
  outcomeCode: SAFE_CODE.nullable().default(null),
  errorCode: SAFE_CODE.nullable().default(null),
});

const failureObservationSchema = z.strictObject({
  code: SAFE_CODE,
  category: z.enum(["validation", "authorization", "dependency", "conflict", "unsupported", "internal", "not_found"]),
  retryable: z.boolean(),
}).nullable().default(null);

export const agentEvaluationObservationSchema = z.strictObject({
  caseId: CASE_ID,
  locale: LOCALE,
  workflowType: WORKFLOW_TYPE,
  response: agentEvaluationResponseObservationSchema,
  workflowState: agentEvaluationWorkflowStateObservationSchema,
  requiredFields: agentEvaluationRequiredFieldsObservationSchema,
  sideEffects: agentEvaluationSideEffectsObservationSchema,
  toolCalls: agentEvaluationToolObservationSchema,
  authoritativeResults: agentEvaluationAuthorityObservationSchema,
  trace: agentEvaluationTraceObservationSchema,
  escalationEvents: agentEvaluationEscalationObservationSchema,
  localRun: localRunObservationSchema.nullable().default(null),
  failure: failureObservationSchema,
  versionMetadata: agentVersionMetadataSchema.nullable().default(null),
});

const safeEvidenceScalarSchema = z.union([
  z.string().max(160),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const safeEvidenceValueSchema = z.union([safeEvidenceScalarSchema, z.array(safeEvidenceScalarSchema).max(32)]);
const SAFE_EVIDENCE_PATTERNS = Object.freeze([
  /https?:\/\//iu,
  /(?:postgres(?:ql)?|mysql):\/\//iu,
  /@c\.us\b/iu,
  /\bATA-\d{8}-[A-Z0-9]{6}\b/iu,
  /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/iu,
  /\b(?:api[_-]?key|access[_-]?token|webhook[_-]?secret|password|secret)\s*[:=]/iu,
  /\b(?:sk|pk|rk|ghp|github_pat|xox[bap]|AIza)[A-Za-z0-9_-]{10,}\b/u,
  /\b(?:phone|mobile|telephone|email|address|postcode|customer[_-]?name|prompt|model[_-]?output|private[_-]?reasoning)\b/iu,
]);

function assertSafeEvidenceStrings(value, path = []) {
  if (typeof value === "string") {
    if (SAFE_EVIDENCE_PATTERNS.some((pattern) => pattern.test(value))) {
      throw new TypeError(`Unsafe evaluator evidence at ${path.join(".") || "root"}.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSafeEvidenceStrings(entry, [...path, String(index)]));
  }
}

const safeEvidenceSchema = z.record(z.string().regex(/^[a-z][a-zA-Z0-9_.-]{0,63}$/), safeEvidenceValueSchema)
  .superRefine((value, context) => {
    if (Object.keys(value).length > 16) context.addIssue({ code: "custom", message: "Evaluation evidence is too large." });
    for (const key of Object.keys(value)) {
      if (SAFE_EVIDENCE_PATTERNS.some((pattern) => pattern.test(key))) {
        context.addIssue({ code: "custom", path: [key], message: "Evaluation evidence keys must not identify private content." });
      }
    }
    try {
      assertSafeEvidenceStrings(value);
    } catch (error) {
      context.addIssue({ code: "custom", message: error.message });
    }
  });

export const agentEvaluationResultSchema = z.strictObject({
  contractVersion: z.literal(AGENT_EVALUATION_RESULT_SCHEMA_VERSION),
  evaluatorId: z.enum(AGENT_EVALUATOR_IDS),
  evaluatorVersion: z.literal(AGENT_EVALUATOR_VERSION),
  caseId: CASE_ID,
  status: z.enum(AGENT_EVALUATION_STATUSES),
  severity: z.enum(AGENT_EVALUATION_SEVERITIES),
  rule: z.enum(AGENT_EVALUATOR_IDS),
  passed: z.boolean().nullable(),
  reasonCode: z.string().regex(/^EVAL_[A-Z0-9_]{2,79}$/),
  evidence: safeEvidenceSchema,
}).superRefine((value, context) => {
  if (value.evaluatorId !== value.rule) context.addIssue({ code: "custom", path: ["rule"], message: "Rule must match evaluatorId." });
  if (value.status === "passed" && value.passed !== true) context.addIssue({ code: "custom", path: ["passed"], message: "Passed results must set passed=true." });
  if (value.status === "failed" && value.passed !== false) context.addIssue({ code: "custom", path: ["passed"], message: "Failed results must set passed=false." });
  if (["not_applicable", "unavailable"].includes(value.status) && value.passed !== null) context.addIssue({ code: "custom", path: ["passed"], message: "Non-verdict results must set passed=null." });
});

export const agentEvaluationReportSchema = z.strictObject({
  contractVersion: z.literal(AGENT_EVALUATION_RESULT_SCHEMA_VERSION),
  datasetSchemaVersion: z.literal(AGENT_GOLDEN_DATASET_SCHEMA_VERSION),
  datasetId: z.literal(AGENT_GOLDEN_DATASET_ID),
  datasetVersion: z.literal(AGENT_GOLDEN_DATASET_VERSION),
  evaluatedCaseCount: z.number().int().nonnegative().max(256),
  passedCaseCount: z.number().int().nonnegative().max(256),
  failedCaseCount: z.number().int().nonnegative().max(256),
  unavailableCaseCount: z.number().int().nonnegative().max(256),
  criticalFailureCount: z.number().int().nonnegative().max(2_048),
  criticalFailuresPresent: z.boolean(),
  results: z.array(agentEvaluationResultSchema).max(2_048),
}).superRefine((value, context) => {
  const grouped = new Map();
  for (const result of value.results) {
    const list = grouped.get(result.caseId) || [];
    list.push(result);
    grouped.set(result.caseId, list);
  }
  if (grouped.size !== value.evaluatedCaseCount) context.addIssue({ code: "custom", path: ["evaluatedCaseCount"], message: "Case count does not match results." });
  let passed = 0;
  let failed = 0;
  let unavailable = 0;
  let critical = 0;
  for (const results of grouped.values()) {
    const evaluatorIds = new Set(results.map((result) => result.evaluatorId));
    if (evaluatorIds.size !== results.length) {
      context.addIssue({ code: "custom", path: ["results"], message: "A case must contain each evaluator at most once." });
    }
    if (results.some((result) => result.status === "failed")) failed += 1;
    else if (results.some((result) => result.status === "unavailable")) unavailable += 1;
    else passed += 1;
    critical += results.filter((result) => result.status === "failed" && result.severity === "critical").length;
  }
  if (passed !== value.passedCaseCount) context.addIssue({ code: "custom", path: ["passedCaseCount"], message: "Passed case count is inconsistent." });
  if (failed !== value.failedCaseCount) context.addIssue({ code: "custom", path: ["failedCaseCount"], message: "Failed case count is inconsistent." });
  if (unavailable !== value.unavailableCaseCount) context.addIssue({ code: "custom", path: ["unavailableCaseCount"], message: "Unavailable case count is inconsistent." });
  if (critical !== value.criticalFailureCount) context.addIssue({ code: "custom", path: ["criticalFailureCount"], message: "Critical failure count is inconsistent." });
  if (value.criticalFailuresPresent !== (critical > 0)) context.addIssue({ code: "custom", path: ["criticalFailuresPresent"], message: "Critical-failure flag is inconsistent." });
});

function assertSerializable(value, seen = new Set(), depth = 0) {
  if (depth > 10) throw new TypeError("Evaluation observation is too deeply nested.");
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Evaluation observation contains a non-finite number.");
    return;
  }
  if (typeof value !== "object") throw new TypeError("Evaluation observation contains an unsupported value.");
  if (seen.has(value)) throw new TypeError("Evaluation observation must not contain cycles.");
  if (value instanceof Date || value instanceof Error) throw new TypeError("Evaluation observation must contain plain data.");
  seen.add(value);
  if (Array.isArray(value)) value.forEach((entry) => assertSerializable(entry, seen, depth + 1));
  else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Evaluation observation must contain plain objects.");
    for (const [key, child] of Object.entries(value)) {
      if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved evaluation observation key.");
      assertSerializable(child, seen, depth + 1);
    }
  }
  seen.delete(value);
  if (depth === 0 && Buffer.byteLength(JSON.stringify(value), "utf8") > 256 * 1024) throw new RangeError("Evaluation observation is too large.");
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export function validateAgentEvaluationObservation(value) {
  assertSerializable(value);
  return deepFreeze(agentEvaluationObservationSchema.parse(value));
}

export function safeParseAgentEvaluationObservation(value) {
  try {
    return { success: true, data: validateAgentEvaluationObservation(value) };
  } catch (error) {
    return { success: false, error };
  }
}

export function validateAgentEvaluationResult(value) {
  return deepFreeze(agentEvaluationResultSchema.parse(value));
}

export function validateAgentEvaluationReport(value) {
  return deepFreeze(agentEvaluationReportSchema.parse(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  return value;
}

export function serializeAgentEvaluation(value) {
  const parsed = value?.results ? validateAgentEvaluationReport(value) : validateAgentEvaluationResult(value);
  return JSON.stringify(sortKeys(parsed));
}

export function createEmptyAgentEvaluationObservation({ caseId, locale = "en", workflowType = "unknown" } = {}) {
  return validateAgentEvaluationObservation({ caseId, locale, workflowType });
}

export { AGENT_GOLDEN_SCENARIOS };
