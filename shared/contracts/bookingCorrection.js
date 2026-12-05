import { z } from "zod";
import { isoTimestamp } from "./common.js";
import {
  REQUIRED_FIELD_NAMES,
  REQUIRED_FIELD_SYSTEM_ACTIONS,
  requiredFieldResultSchema,
} from "./requiredField.js";

export const BOOKING_CORRECTION_VERSION = "booking-correction-v1";
export const BOOKING_INVALIDATION_MATRIX_VERSION = "booking-invalidation-v1";
export const BOOKING_CORRECTION_STATE_VERSION = "booking-correction-state-v1";

export const BOOKING_CORRECTION_FIELDS = Object.freeze([
  "device",
  "issues",
  "service_mode",
  "postcode",
  "customer_name",
  "phone",
  "email",
  "address",
  "requested_date",
  "requested_window",
]);

export const BOOKING_CORRECTION_OPERATIONS = Object.freeze(["replace", "clear", "add", "remove"]);

const FIELD_ORDER = Object.freeze([
  ...BOOKING_CORRECTION_FIELDS,
  "estimate",
  "service_area",
  "review",
  "confirmation",
]);
const FIELD_SET = new Set(FIELD_ORDER);
const UUID = z.string().uuid();
const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const FIELD = z.enum(BOOKING_CORRECTION_FIELDS);
const OPERATION = z.enum(BOOKING_CORRECTION_OPERATIONS);
const CANDIDATE = z.strictObject({
  query: z.string().trim().min(1).max(320).optional(),
  label: z.string().trim().min(1).max(320).optional(),
  text: z.string().trim().min(1).max(320).optional(),
  line1: z.string().trim().min(1).max(320).optional(),
  line2: z.string().trim().min(1).max(320).optional(),
  city: z.string().trim().min(1).max(320).optional(),
  postcode: z.string().trim().min(1).max(32).optional(),
  country: z.string().trim().min(1).max(160).optional(),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  requestedWindow: z.string().trim().min(1).max(120).nullable().optional(),
}).nullable();
const ADDRESS_CANDIDATE = z.strictObject({
  line1: z.string().trim().min(1).max(320).optional(),
  line2: z.string().trim().min(1).max(320).optional(),
  city: z.string().trim().min(1).max(320).optional(),
  postcode: z.string().trim().min(1).max(32).optional(),
  country: z.string().trim().min(1).max(160).optional(),
}).nullable();

const SOURCE = z.literal("customer_explicit");
const CONFIDENCE = z.enum(["explicit", "strong_candidate", "ambiguous", "generated_candidate"]);

export const bookingCorrectionItemSchema = z.strictObject({
  field: FIELD,
  operation: OPERATION,
  candidate: CANDIDATE,
  targetEvidence: z.literal("current_workflow_field"),
  sourceParts: z.array(UUID).min(1).max(8),
  confidence: CONFIDENCE,
  source: SOURCE,
}).superRefine((item, context) => {
  const candidateKeys = item.candidate ? Object.keys(item.candidate) : [];
  if (item.operation !== "clear" && candidateKeys.length === 0) {
    context.addIssue({ code: "custom", path: ["candidate"], message: "A non-clear correction needs a candidate." });
  }
  if (item.operation === "clear" && item.candidate !== null) {
    context.addIssue({ code: "custom", path: ["candidate"], message: "A clear correction cannot carry a candidate." });
  }
});

export const applyBookingCorrectionCommandSchema = z.strictObject({
  conversationId: UUID,
  draftId: UUID,
  expectedDraftVersion: z.number().int().positive(),
  normalizedTurnId: UUID,
  correction: bookingCorrectionItemSchema.optional(),
  corrections: z.array(bookingCorrectionItemSchema).min(1).max(8).optional(),
  now: isoTimestamp,
}).superRefine((command, context) => {
  if (Boolean(command.correction) === Boolean(command.corrections)) {
    context.addIssue({ code: "custom", path: ["correction"], message: "Provide exactly one correction or corrections array." });
  }
});

export const bookingCorrectionStateSchema = z.strictObject({
  version: z.literal(BOOKING_CORRECTION_STATE_VERSION),
  addressCandidate: ADDRESS_CANDIDATE,
  lastNormalizedTurnId: UUID.nullable(),
  lastFingerprint: FINGERPRINT.nullable(),
  applied: z.array(z.strictObject({
    normalizedTurnId: UUID,
    fingerprint: FINGERPRINT,
    appliedAt: isoTimestamp,
    changedFields: z.array(FIELD).max(BOOKING_CORRECTION_FIELDS.length),
    invalidatedFields: z.array(z.string().refine((value) => FIELD_SET.has(value))).max(FIELD_ORDER.length),
  })).max(32),
  staleFields: z.array(z.string().refine((value) => FIELD_SET.has(value))).max(FIELD_ORDER.length),
});

export const bookingCorrectionResultSchema = z.strictObject({
  correctionVersion: z.literal(BOOKING_CORRECTION_VERSION),
  invalidationMatrixVersion: z.literal(BOOKING_INVALIDATION_MATRIX_VERSION),
  changed: z.boolean(),
  duplicate: z.boolean(),
  draftVersion: z.number().int().positive(),
  previousDraftVersion: z.number().int().positive(),
  changedFields: z.array(FIELD).max(BOOKING_CORRECTION_FIELDS.length),
  invalidatedFields: z.array(z.string().refine((value) => FIELD_SET.has(value))).max(FIELD_ORDER.length),
  staleFields: z.array(z.string().refine((value) => FIELD_SET.has(value))).max(FIELD_ORDER.length),
  nextCustomerField: z.enum(REQUIRED_FIELD_NAMES).nullable(),
  nextSystemAction: z.enum(REQUIRED_FIELD_SYSTEM_ACTIONS),
  requiredFieldEvaluation: requiredFieldResultSchema,
  draft: z.unknown(),
});

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

// This is intentionally data-only. Changes require a new matrix version, not runtime configuration.
export const BOOKING_INVALIDATION_RULES = deepFreeze({
  device: ["issues", "estimate", "review", "confirmation"],
  issues: ["estimate", "review", "confirmation"],
  service_mode: ["service_area", "estimate", "review", "confirmation"],
  postcode: ["service_area", "review", "confirmation"],
  customer_name: ["review", "confirmation"],
  phone: ["review", "confirmation"],
  email: ["review", "confirmation"],
  address: [],
  requested_date: ["review", "confirmation"],
  requested_window: ["review", "confirmation"],
});

function sortFields(fields) {
  return [...new Set(fields)].sort((left, right) => FIELD_ORDER.indexOf(left) - FIELD_ORDER.indexOf(right));
}

export function getBookingInvalidationTargets(changedFields = []) {
  const parsed = z.array(FIELD).parse(changedFields);
  const targets = new Set();
  const visit = (field) => {
    for (const target of BOOKING_INVALIDATION_RULES[field]) {
      if (targets.has(target)) continue;
      targets.add(target);
      if (BOOKING_INVALIDATION_RULES[target]) visit(target);
    }
  };
  for (const field of sortFields(parsed)) visit(field);
  return sortFields([...targets]);
}

export function normalizeBookingCorrectionItems(command) {
  const parsed = applyBookingCorrectionCommandSchema.parse(command);
  return parsed.corrections ? [...parsed.corrections] : [parsed.correction];
}

export function correctionItemFromStructuredExtraction(value) {
  const parsed = z.strictObject({
    field: FIELD,
    operation: OPERATION,
    newCandidate: CANDIDATE,
    targetEvidence: z.literal("current_workflow_field"),
    sourceParts: z.array(UUID).min(1).max(8),
    confidence: CONFIDENCE,
    source: SOURCE,
  }).parse(value);
  return {
    field: parsed.field,
    operation: parsed.operation,
    candidate: parsed.newCandidate,
    targetEvidence: parsed.targetEvidence,
    sourceParts: parsed.sourceParts,
    confidence: parsed.confidence,
    source: parsed.source,
  };
}

export { BOOKING_CORRECTION_FIELDS as bookingCorrectionFields, FIELD_ORDER as bookingCorrectionFieldOrder };
