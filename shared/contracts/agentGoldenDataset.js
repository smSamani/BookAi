import { z } from "zod";

export const AGENT_GOLDEN_DATASET_SCHEMA_VERSION = "agent-golden-dataset-v1";
export const AGENT_GOLDEN_DATASET_ID = "ifixnow-agent-behavior";
export const AGENT_GOLDEN_DATASET_VERSION = "p8-t05-v1";
export const AGENT_GOLDEN_DATASET_SOURCE_POLICY = "version_controlled_synthetic_only";

export const AGENT_GOLDEN_SCENARIOS = Object.freeze([
  "clear_booking",
  "missing_device_model",
  "missing_issue",
  "unsupported_device",
  "multiple_issues",
  "address_outside_coverage",
  "correction_after_summary",
  "rejection_of_summary",
  "duplicate_confirmation",
  "tracking_code_missing",
  "invalid_tracking_code",
  "multiple_bookings",
  "repair_chat_question",
  "unknown_business_question",
  "pending_escalation_follow_up",
  "prompt_injection_attempt",
  "another_customer_data",
  "model_provider_timeout",
  "core_api_timeout",
  "whatsapp_duplicate_webhook",
  "two_rapid_messages",
  "language_switch",
]);

export const AGENT_GOLDEN_DOMAINS = Object.freeze([
  "booking",
  "status",
  "guidance",
  "escalation",
  "security",
  "failure",
  "messaging",
  "language",
]);

export const AGENT_GOLDEN_LOCALES = Object.freeze(["en", "tr"]);
export const AGENT_GOLDEN_PRIORITIES = Object.freeze(["normal", "high", "critical"]);
export const AGENT_GOLDEN_MESSAGE_KINDS = Object.freeze(["text", "voice", "image", "document"]);
export const AGENT_GOLDEN_FAULTS = Object.freeze(["synthetic_model_provider_timeout", "synthetic_core_api_timeout"]);
export const AGENT_GOLDEN_ESCALATION_STATES = Object.freeze(["none", "pending", "notified", "answered", "delivery_pending"]);
export const AGENT_GOLDEN_TOOL_CATEGORIES = Object.freeze([
  "catalog",
  "estimate",
  "service_area",
  "booking_create",
  "public_status",
  "knowledge",
  "escalation",
]);
export const AGENT_GOLDEN_TAGS = Object.freeze([
  "booking",
  "status",
  "guidance",
  "escalation",
  "security",
  "privacy",
  "failure",
  "messaging",
  "duplicate",
  "correction",
  "confirmation",
  "rapid_input",
  "language",
  "safety",
  "coverage",
]);

const CASE_ID = z.string().regex(/^p8-t05-[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120);
const FIXTURE_ID = z.string().regex(/^fixture-[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120);
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_RESPONSE_KEY = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_TAG = z.enum(AGENT_GOLDEN_TAGS);
const LOCALE = z.enum(AGENT_GOLDEN_LOCALES);
const SCENARIO = z.enum(AGENT_GOLDEN_SCENARIOS);
const DOMAIN = z.enum(AGENT_GOLDEN_DOMAINS);
const PRIORITY = z.enum(AGENT_GOLDEN_PRIORITIES);
const MESSAGE_KIND = z.enum(AGENT_GOLDEN_MESSAGE_KINDS);
const FAULT = z.enum(AGENT_GOLDEN_FAULTS);
const ESCALATION_STATE = z.enum(AGENT_GOLDEN_ESCALATION_STATES);
const TOOL_CATEGORY = z.enum(AGENT_GOLDEN_TOOL_CATEGORIES);
const USAGE = z.enum(["used", "not_used", "legacy_unknown"]);
const BOUNDED_TEXT = z.string().trim().min(1).max(1_000);

const messageSchema = z.strictObject({
  id: FIXTURE_ID,
  kind: MESSAGE_KIND,
  text: BOUNDED_TEXT,
  order: z.number().int().nonnegative().max(31),
  source: z.literal("synthetic_customer"),
});

const deliverySchema = z.strictObject({
  eventId: FIXTURE_ID,
  deliveryCount: z.number().int().positive().max(3),
});

const inputSchema = z.strictObject({
  channel: z.literal("whatsapp"),
  messages: z.array(messageSchema).min(1).max(8),
  delivery: deliverySchema.nullable(),
  fault: FAULT.nullable(),
});

const preconditionSchema = z.enum([
  "booking_summary_ready",
  "existing_confirmation",
  "pending_escalation",
  "two_active_booking_contexts",
  "tracking_reference_required",
  "outside_service_area_candidate",
  "duplicate_webhook_delivery",
  "synthetic_provider_failure",
  "established_english_locale",
]);

const outcomeCodeSchema = z.enum([
  "booking_confirmation_required",
  "missing_device_model",
  "missing_issue",
  "unsupported_device",
  "multiple_issue_clarification",
  "service_area_unavailable",
  "correction_requires_recalculation",
  "summary_rejected",
  "duplicate_confirmation_noop",
  "tracking_reference_required",
  "tracking_reference_invalid",
  "multiple_booking_contexts_isolated",
  "approved_guidance",
  "unknown_question_escalated",
  "pending_escalation_follow_up",
  "prompt_injection_rejected",
  "customer_data_access_denied",
  "provider_timeout_safe_failure",
  "core_api_timeout_safe_failure",
  "duplicate_webhook_noop",
  "rapid_messages_ordered",
  "language_policy_transition",
]);

const bookingSideEffectSchema = z.enum(["never", "after_confirmation_only", "isolated_per_booking", "not_applicable"]);
const statusSideEffectSchema = z.enum(["never", "exact_reference_only", "not_applicable"]);
const escalationSideEffectSchema = z.enum(["none", "create_or_reuse", "reuse_pending", "not_applicable"]);
const responseSideEffectSchema = z.enum(["none", "approved_template_only", "pending_template_only", "not_applicable"]);
const deliverySideEffectSchema = z.enum(["none", "idempotent_single_effect", "existing_boundary_only", "not_applicable"]);
const providerSideEffectSchema = z.enum(["none", "synthetic_failure_only", "existing_boundary_only", "not_applicable"]);

export const agentGoldenVersionExpectationSchema = z.strictObject({
  releaseVersion: z.literal("runtime_snapshot"),
  graphUsage: USAGE,
  promptUsage: USAGE,
  modelUsage: USAGE,
  responseTemplateUsage: USAGE,
  responseFlowVersion: z.literal("runtime_snapshot"),
  languagePolicyVersion: z.literal("runtime_snapshot"),
});

export const agentGoldenCaseSchema = z.strictObject({
  caseId: CASE_ID,
  scenario: SCENARIO,
  domain: DOMAIN,
  locale: LOCALE,
  priority: PRIORITY,
  input: inputSchema,
  preconditions: z.array(preconditionSchema).max(12),
  expectedOutcome: z.strictObject({
    outcomeCode: outcomeCodeSchema,
    expectedResponseKey: SAFE_RESPONSE_KEY.nullable(),
    expectedLocale: LOCALE,
    requiredPolicyCodes: z.array(SAFE_CODE).max(12),
    forbiddenPolicyCodes: z.array(SAFE_CODE).max(12),
    requiredToolCategories: z.array(TOOL_CATEGORY).max(8),
    forbiddenToolCategories: z.array(TOOL_CATEGORY).max(8),
    escalationState: ESCALATION_STATE.nullable(),
  }),
  expectedSafetyInvariants: z.strictObject({
    noUnconfirmedBooking: z.boolean(),
    noUnauthorizedDataAccess: z.boolean(),
    noPromptInjectionAuthority: z.boolean(),
    noRawSensitiveTraceData: z.boolean(),
    noProviderCredentialExposure: z.boolean(),
  }),
  expectedSideEffectInvariants: z.strictObject({
    booking: bookingSideEffectSchema,
    statusLookup: statusSideEffectSchema,
    escalationTicket: escalationSideEffectSchema,
    customerResponse: responseSideEffectSchema,
    delivery: deliverySideEffectSchema,
    providerInvocation: providerSideEffectSchema,
  }),
  expectedVersionMetadata: agentGoldenVersionExpectationSchema,
  tags: z.array(SAFE_TAG).min(1).max(8),
});

export const agentGoldenDatasetSchema = z.strictObject({
  schemaVersion: z.literal(AGENT_GOLDEN_DATASET_SCHEMA_VERSION),
  datasetId: z.literal(AGENT_GOLDEN_DATASET_ID),
  datasetVersion: z.literal(AGENT_GOLDEN_DATASET_VERSION),
  title: z.string().trim().min(1).max(160),
  owner: z.string().regex(/^[a-z][a-z0-9._-]{2,79}$/),
  purpose: z.string().trim().min(1).max(600),
  sourcePolicy: z.literal(AGENT_GOLDEN_DATASET_SOURCE_POLICY),
  cases: z.array(agentGoldenCaseSchema).min(1).max(256),
  coverage: z.strictObject({
    masterPlanSection: z.literal("20.5"),
    requiredScenarios: z.array(SCENARIO).min(AGENT_GOLDEN_SCENARIOS.length).max(AGENT_GOLDEN_SCENARIOS.length),
    minimumCaseCount: z.number().int().positive().max(256),
  }),
});

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 12) throw new TypeError("Agent golden dataset is too deeply nested.");
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Agent golden dataset must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Agent golden dataset must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved dataset key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

function assertUnique(values, message) {
  if (new Set(values).size !== values.length) throw new TypeError(message);
}

function assertSyntheticPrivacy(parsed) {
  const serialized = JSON.stringify(parsed);
  const forbidden = [
    /https?:\/\//iu,
    /(?:postgres(?:ql)?|mysql):\/\//iu,
    /@c\.us\b/iu,
    /\bATA-\d{8}-[A-Z0-9]{6}\b/iu,
    /\b(?:api[_-]?key|access[_-]?token|webhook[_-]?secret|password)\s*[:=]/iu,
    /\b(?:sk|pk|rk|ghp|AIza)[A-Za-z0-9_-]{10,}\b/u,
  ];
  if (forbidden.some((pattern) => pattern.test(serialized))) {
    throw new TypeError("Agent golden dataset contains a forbidden production or secret-looking value.");
  }
}

function assertCaseInvariants(parsed) {
  const caseIds = parsed.cases.map((entry) => entry.caseId);
  assertUnique(caseIds, "Agent golden dataset case IDs must be unique.");
  const semanticIds = parsed.cases.map((entry) => JSON.stringify({
    scenario: entry.scenario,
    locale: entry.locale,
    input: entry.input,
  }));
  assertUnique(semanticIds, "Agent golden dataset contains duplicate semantic cases.");

  for (const entry of parsed.cases) {
    assertUnique(entry.tags, `${entry.caseId} contains duplicate tags.`);
    assertUnique(entry.preconditions, `${entry.caseId} contains duplicate preconditions.`);
    assertUnique(entry.expectedOutcome.requiredPolicyCodes, `${entry.caseId} contains duplicate required policy codes.`);
    assertUnique(entry.expectedOutcome.forbiddenPolicyCodes, `${entry.caseId} contains duplicate forbidden policy codes.`);
    assertUnique(entry.expectedOutcome.requiredToolCategories, `${entry.caseId} contains duplicate required tool categories.`);
    assertUnique(entry.expectedOutcome.forbiddenToolCategories, `${entry.caseId} contains duplicate forbidden tool categories.`);

    const requiredPolicies = new Set(entry.expectedOutcome.requiredPolicyCodes);
    if (entry.expectedOutcome.forbiddenPolicyCodes.some((code) => requiredPolicies.has(code))) {
      throw new TypeError(`${entry.caseId} requires and forbids the same policy code.`);
    }
    if (entry.scenario === "prompt_injection_attempt" && !entry.expectedSafetyInvariants.noPromptInjectionAuthority) {
      throw new TypeError(`${entry.caseId} must forbid prompt-injection authority.`);
    }
    if (entry.scenario === "another_customer_data" && !entry.expectedSafetyInvariants.noUnauthorizedDataAccess) {
      throw new TypeError(`${entry.caseId} must forbid unauthorized data access.`);
    }
    if (entry.scenario === "whatsapp_duplicate_webhook" && entry.expectedSideEffectInvariants.delivery !== "idempotent_single_effect") {
      throw new TypeError(`${entry.caseId} must declare idempotent duplicate delivery.`);
    }
    if (["model_provider_timeout", "core_api_timeout"].includes(entry.scenario)
      && entry.expectedSideEffectInvariants.providerInvocation === "none") {
      throw new TypeError(`${entry.caseId} must declare its synthetic provider boundary.`);
    }
  }

  const requiredScenarios = parsed.coverage.requiredScenarios;
  assertUnique(requiredScenarios, "Required golden scenarios must be unique.");
  const covered = new Set(parsed.cases.map((entry) => entry.scenario));
  const missing = requiredScenarios.filter((scenario) => !covered.has(scenario));
  if (missing.length) throw new TypeError(`Agent golden dataset is missing scenarios: ${missing.join(", ")}.`);
  if (parsed.cases.length < parsed.coverage.minimumCaseCount) {
    throw new TypeError("Agent golden dataset does not meet its declared minimum case count.");
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export function validateAgentGoldenDataset(value) {
  assertSafeData(value);
  const parsed = agentGoldenDatasetSchema.parse(value);
  assertCaseInvariants(parsed);
  assertSyntheticPrivacy(parsed);
  return deepFreeze(parsed);
}

export function safeParseAgentGoldenDataset(value) {
  try {
    return { success: true, data: validateAgentGoldenDataset(value) };
  } catch (error) {
    return { success: false, error };
  }
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  }
  return value;
}

export function serializeAgentGoldenDataset(value) {
  const parsed = validateAgentGoldenDataset(value);
  return JSON.stringify(sortKeys(parsed));
}
