import { z } from "zod";
import {
  BOOKING_FLOW_VERSION,
  BOOKING_WORKFLOW_STATUSES,
} from "./bookingConversation.js";
import { serviceMethodSchema } from "./common.js";

export const REQUIRED_FIELD_ENGINE_VERSION = "required-field-engine-v1";
export const REQUIRED_FIELD_REGISTRY_VERSION = "booking-fields-v1";
export const REQUIRED_FIELD_RULE_VERSION = "booking-required-rules-v1";
export const REQUIRED_FIELD_EVALUATION_VERSION = 4;

export const REQUIRED_FIELD_WORKFLOW_TYPES = Object.freeze(["booking"]);
export const REQUIRED_FIELD_NAMES = Object.freeze([
  "device",
  "issues",
  "service_mode",
  "postcode",
  "customer_name",
  "phone",
  "email",
  "requested_date",
  "requested_window",
  "estimate",
  "service_area",
  "review",
  "confirmation",
]);
export const REQUIRED_FIELD_APPLICABILITY = Object.freeze(["required", "optional", "not_applicable"]);
export const REQUIRED_FIELD_STATES = Object.freeze([
  "missing",
  "present_unvalidated",
  "invalid",
  "pending_authority",
  "satisfied",
  "blocked",
  "stale",
  "not_applicable",
]);
export const REQUIRED_FIELD_SOURCES = Object.freeze([
  "customer_explicit",
  "trusted_channel_context",
  "tool_result",
  "system_default",
]);
export const REQUIRED_FIELD_LIFECYCLE_STATUSES = Object.freeze(["active", "paused", "expired", "completed", "cancelled"]);
export const REQUIRED_FIELD_SYSTEM_ACTIONS = Object.freeze([
  "resolve_device",
  "load_issues",
  "calculate_estimate",
  "validate_service_area",
  "build_review",
  "await_confirmation",
  "ready_for_booking_creation",
  "none",
]);
export const REQUIRED_FIELD_REASON_CODES = Object.freeze([
  "FIELD_REQUIRED",
  "FIELD_OPTIONAL",
  "FIELD_NOT_APPLICABLE",
  "FIELD_MISSING",
  "FIELD_INVALID",
  "FIELD_PRESENT_UNVALIDATED",
  "FIELD_SOURCE_NOT_ALLOWED",
  "FIELD_DEPENDENCY_UNRESOLVED",
  "FIELD_AUTHORITY_RESULT_PENDING",
  "FIELD_AUTHORITY_RESULT_CURRENT",
  "FIELD_AUTHORITY_RESULT_STALE",
  "FIELD_AUTHORITY_RESULT_INVALID",
  "SERVICE_MODE_REQUIRES_POSTCODE",
  "SERVICE_MODE_DOES_NOT_REQUIRE_POSTCODE",
  "SERVICE_MODE_REQUIRED_FOR_APPLICABILITY",
  "ESTIMATE_PREREQUISITES_INCOMPLETE",
  "ESTIMATE_REQUIRED",
  "SERVICE_AREA_VALIDATION_REQUIRED",
  "SERVICE_AREA_INELIGIBLE",
  "REVIEW_NOT_CURRENT",
  "REVIEW_REQUIRED",
  "CONFIRMATION_REQUIRED",
  "CONFIRMATION_STALE",
  "CONFIRMATION_UNTRUSTED",
  "DEVICE_AMBIGUOUS",
  "BOOKING_COMPLETED",
  "BOOKING_CANCELLED",
  "INVALIDATION_REQUIRED",
  "WORKFLOW_INCOMPLETE",
  "BOOKING_DRAFT_PAUSED",
  "BOOKING_DRAFT_EXPIRED",
]);

const VERSION = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/);
const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const fieldNameSchema = z.enum(REQUIRED_FIELD_NAMES);
const sourceSchema = z.enum(REQUIRED_FIELD_SOURCES);
const stateSchema = z.enum(REQUIRED_FIELD_STATES);
const applicabilitySchema = z.enum(REQUIRED_FIELD_APPLICABILITY);
const reasonCodeSchema = z.enum(REQUIRED_FIELD_REASON_CODES);
const systemActionSchema = z.enum(REQUIRED_FIELD_SYSTEM_ACTIONS);

function uniqueArray(schema, maximum) {
  return z.array(schema).max(maximum).superRefine((values, context) => {
    if (new Set(values).size !== values.length) context.addIssue({ code: "custom", message: "Values must be unique." });
  });
}

function isRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function assertSafeRequiredFieldInput(value, seen = new Set(), depth = 0) {
  if (depth > 16) throw new TypeError("Required-field input is too deeply nested.");
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) throw new TypeError("Required-field input contains a cycle.");
  if (!Array.isArray(value) && !isRecord(value)) throw new TypeError("Required-field input must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved object key.");
    assertSafeRequiredFieldInput(value[key], seen, depth + 1);
  }
  seen.delete(value);
  return value;
}

const valueStateBaseSchema = z.strictObject({
  present: z.boolean(),
  valid: z.boolean().nullable(),
  source: sourceSchema.nullable(),
  trusted: z.boolean(),
  fingerprint: FINGERPRINT.nullable(),
  version: z.number().int().positive().nullable(),
  ambiguous: z.boolean(),
});

export const requiredFieldValueStateSchema = valueStateBaseSchema.superRefine((value, context) => {
  if (!value.present) {
    if (value.valid !== null || value.source !== null || value.trusted || value.fingerprint !== null || value.version !== null || value.ambiguous) {
      context.addIssue({ code: "custom", message: "An absent field cannot carry value metadata." });
    }
    return;
  }
  if (value.source === null) context.addIssue({ code: "custom", message: "A present field needs a source." });
  if (value.fingerprint === null) context.addIssue({ code: "custom", message: "A present field needs an opaque fingerprint." });
  if ((value.source === "tool_result" || value.source === "system_default") && !value.trusted) {
    context.addIssue({ code: "custom", message: "Authority-derived sources must be trusted." });
  }
  if (value.ambiguous && value.valid === true) context.addIssue({ code: "custom", message: "An ambiguous field cannot be valid." });
});

export const requiredFieldAuthorityResultSchema = z.strictObject({
  status: z.enum(["missing", "pending", "current", "ineligible", "stale", "invalid"]),
  source: z.enum(["tool_result", "system_default"]).nullable(),
  trusted: z.boolean(),
  inputFingerprint: FINGERPRINT.nullable(),
  expectedFingerprint: FINGERPRINT.nullable(),
  version: z.number().int().positive().nullable(),
}).superRefine((value, context) => {
  if (["current", "ineligible", "stale", "invalid"].includes(value.status)) {
    if (value.source === null || !value.trusted || value.inputFingerprint === null) {
      context.addIssue({ code: "custom", message: "A resolved authority result needs trusted provenance." });
    }
  }
  if ((value.source === "tool_result" || value.source === "system_default") && !value.trusted) {
    context.addIssue({ code: "custom", message: "Authority results must be trusted." });
  }
  if (value.status === "missing" && value.source !== null) context.addIssue({ code: "custom", message: "Missing authority has no source." });
});

const requiredFieldValuesSchema = z.strictObject(Object.fromEntries(
  ["device", "issues", "service_mode", "postcode", "customer_name", "phone", "email", "requested_date", "requested_window"]
    .map((name) => [name, requiredFieldValueStateSchema.optional()]),
));

export const requiredFieldContextSchema = z.strictObject({
  workflowType: z.string().trim().min(1).max(64),
  workflowVersion: VERSION,
  evaluationVersion: z.number().int().positive(),
  workflowStatus: z.enum(BOOKING_WORKFLOW_STATUSES),
  lifecycleStatus: z.enum(REQUIRED_FIELD_LIFECYCLE_STATUSES).default("active"),
  workflowRevision: z.number().int().positive(),
  serviceMode: serviceMethodSchema.nullable(),
  values: requiredFieldValuesSchema,
  authority: z.strictObject({
    estimate: requiredFieldAuthorityResultSchema.optional(),
    serviceArea: requiredFieldAuthorityResultSchema.optional(),
  }),
  catalog: z.strictObject({ issuesLoaded: z.boolean() }),
  review: z.strictObject({
    available: z.boolean(),
    current: z.boolean(),
    reviewVersion: z.number().int().positive().nullable(),
  }),
  confirmation: z.strictObject({
    required: z.boolean(),
    present: z.boolean(),
    current: z.boolean(),
    trusted: z.boolean(),
    reviewVersion: z.number().int().positive().nullable(),
  }),
  changedFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
});

export const requiredFieldEvaluationSchema = z.strictObject({
  field: fieldNameSchema,
  applicability: applicabilitySchema,
  state: stateSchema,
  source: sourceSchema.nullable(),
  blockedBy: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  reasonCodes: uniqueArray(reasonCodeSchema, REQUIRED_FIELD_REASON_CODES.length),
  valueVersion: z.number().int().positive().nullable(),
});

export const requiredFieldDefinitionSchema = z.strictObject({
  name: fieldNameSchema,
  field: fieldNameSchema,
  workflowType: z.literal("booking"),
  valueKind: z.enum(["string", "enum", "string_list", "date", "boolean", "object", "authority_result"]),
  evaluationKind: z.enum(["value", "authority", "review", "confirmation"]),
  sensitivity: z.enum(["public", "personal", "sensitive", "internal"]),
  priority: z.number().int().positive(),
  ruleVersion: VERSION,
  baseApplicability: applicabilitySchema,
  dynamicApplicability: z.enum(["none", "service_mode_non_post", "current_review"]),
  allowedSources: uniqueArray(sourceSchema, REQUIRED_FIELD_SOURCES.length),
  dependencies: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  invalidationTargets: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
});

export const requiredFieldResultSchema = z.strictObject({
  workflowType: z.enum(REQUIRED_FIELD_WORKFLOW_TYPES),
  workflowVersion: VERSION,
  lifecycleStatus: z.enum(REQUIRED_FIELD_LIFECYCLE_STATUSES).default("active"),
  engineVersion: z.literal(REQUIRED_FIELD_ENGINE_VERSION),
  registryVersion: z.literal(REQUIRED_FIELD_REGISTRY_VERSION),
  ruleVersion: z.literal(REQUIRED_FIELD_RULE_VERSION),
  evaluationVersion: z.literal(REQUIRED_FIELD_EVALUATION_VERSION),
  fields: z.array(requiredFieldEvaluationSchema).length(REQUIRED_FIELD_NAMES.length),
  requiredFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  optionalFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  missingFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  invalidFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  blockedFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  staleFields: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  nextCustomerField: fieldNameSchema.nullable(),
  nextSystemAction: systemActionSchema,
  invalidationTargets: uniqueArray(fieldNameSchema, REQUIRED_FIELD_NAMES.length),
  complete: z.boolean(),
  reasonCodes: uniqueArray(reasonCodeSchema, REQUIRED_FIELD_REASON_CODES.length),
}).superRefine((result, context) => {
  const names = result.fields.map((field) => field.field);
  if (new Set(names).size !== names.length) context.addIssue({ code: "custom", message: "Evaluation fields must be unique." });
  if (JSON.stringify(names) !== JSON.stringify(REQUIRED_FIELD_NAMES)) context.addIssue({ code: "custom", message: "Evaluation fields must use registry order." });
  const byApplicability = (applicability) => result.fields.filter((field) => field.applicability === applicability).map((field) => field.field);
  if (JSON.stringify(result.requiredFields) !== JSON.stringify(byApplicability("required"))) context.addIssue({ code: "custom", message: "Required-field projection is inconsistent." });
  if (JSON.stringify(result.optionalFields) !== JSON.stringify(byApplicability("optional"))) context.addIssue({ code: "custom", message: "Optional-field projection is inconsistent." });
  const byState = (state, applicability = null) => result.fields.filter((field) => field.state === state && (applicability === null || field.applicability === applicability)).map((field) => field.field);
  const byStates = (states) => result.fields.filter((field) => states.includes(field.state)).map((field) => field.field);
  if (JSON.stringify(result.missingFields) !== JSON.stringify(byState("missing", "required"))) context.addIssue({ code: "custom", message: "Missing-field projection is inconsistent." });
  if (JSON.stringify(result.invalidFields) !== JSON.stringify(byState("invalid"))) context.addIssue({ code: "custom", message: "Invalid-field projection is inconsistent." });
  if (JSON.stringify(result.blockedFields) !== JSON.stringify(byStates(["blocked", "pending_authority"]))) context.addIssue({ code: "custom", message: "Blocked-field projection is inconsistent." });
  if (JSON.stringify(result.staleFields) !== JSON.stringify(byState("stale"))) context.addIssue({ code: "custom", message: "Stale-field projection is inconsistent." });
});

export function validateRequiredFieldContext(value) {
  assertSafeRequiredFieldInput(value);
  return requiredFieldContextSchema.parse(value);
}

export function validateRequiredFieldResult(value) {
  assertSafeRequiredFieldInput(value);
  return requiredFieldResultSchema.parse(value);
}

export function safeParseRequiredFieldContext(value) {
  try {
    return { success: true, data: validateRequiredFieldContext(value) };
  } catch (error) {
    return { success: false, error };
  }
}

export function safeParseRequiredFieldResult(value) {
  try {
    return { success: true, data: validateRequiredFieldResult(value) };
  } catch (error) {
    return { success: false, error };
  }
}

export const requiredFieldNamesSchema = fieldNameSchema;
export const requiredFieldSourceSchema = sourceSchema;
export const requiredFieldStateSchema = stateSchema;
export const requiredFieldApplicabilitySchema = applicabilitySchema;
export const requiredFieldReasonCodeSchema = reasonCodeSchema;
export const requiredFieldSystemActionSchema = systemActionSchema;
export const requiredFieldFingerprintSchema = FINGERPRINT;

export {
  BOOKING_FLOW_VERSION,
};
