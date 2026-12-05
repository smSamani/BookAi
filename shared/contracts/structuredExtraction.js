import { z } from "zod";

export const STRUCTURED_EXTRACTION_VERSION = "structured-booking-extraction-v1";
export const STRUCTURED_EXTRACTION_POLICY_VERSION = "structured-booking-policy-v1";
export const STRUCTURED_EXTRACTION_PROVIDER_VERSION = "structured-extraction-provider-v1";

export const STRUCTURED_EXTRACTION_PART_KINDS = Object.freeze([
  "text",
  "caption",
  "voice_transcript",
  "image_description",
  "document_metadata",
]);

export const STRUCTURED_EXTRACTION_FIELDS = Object.freeze([
  "device",
  "issues",
  "customer_name",
  "phone",
  "email",
  "address",
  "postcode",
  "requested_date",
  "requested_window",
]);

export const STRUCTURED_EXTRACTION_TRUST_LEVELS = Object.freeze([
  "customer_explicit",
  "customer_ambiguous",
  "generated_transcript_candidate",
  "generated_image_observation",
  "unsupported",
]);

export const STRUCTURED_EXTRACTION_CONFIDENCE = Object.freeze([
  "explicit",
  "strong_candidate",
  "ambiguous",
  "generated_candidate",
]);

export const STRUCTURED_EXTRACTION_CANDIDATE_STATUSES = Object.freeze([
  "candidate",
  "ambiguous",
  "invalid",
  "observation",
]);

export const STRUCTURED_EXTRACTION_CORRECTION_OPERATIONS = Object.freeze([
  "replace",
  "clear",
  "add",
  "remove",
]);

export const STRUCTURED_EXTRACTION_CORRECTION_FIELDS = Object.freeze([
  ...STRUCTURED_EXTRACTION_FIELDS,
]);

export const STRUCTURED_EXTRACTION_REASON_CODES = Object.freeze([
  "DEVICE_TOO_BROAD",
  "MULTIPLE_DEVICE_CANDIDATES",
  "ISSUE_AMBIGUOUS",
  "MULTIPLE_ISSUE_CANDIDATES",
  "CONTACT_AMBIGUOUS",
  "ADDRESS_INCOMPLETE",
  "MULTIPLE_ADDRESSES",
  "SCHEDULE_AMBIGUOUS",
  "CORRECTION_DETECTED",
  "CORRECTION_TARGET_AMBIGUOUS",
  "GENERATED_EVIDENCE_ONLY",
  "GENERATED_CONFLICT_IGNORED",
  "GENERATED_MEDIA_UNUSABLE",
  "UNSUPPORTED_MEDIA",
  "UNRESOLVED_CONTENT",
  "PROMPT_INJECTION_CONTENT",
  "INVALID_PHONE_CANDIDATE",
  "INVALID_EMAIL_CANDIDATE",
  "INVALID_DATE_CANDIDATE",
  "ADDRESS_CANDIDATE_ONLY",
  "SCHEDULE_PREFERENCE_ONLY",
]);

const UUID = z.string().uuid();
const SHORT_TEXT = z.string().trim().min(1).max(320);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const FIELD = z.enum(STRUCTURED_EXTRACTION_FIELDS);
const TRUST = z.enum(STRUCTURED_EXTRACTION_TRUST_LEVELS);
const CONFIDENCE = z.enum(STRUCTURED_EXTRACTION_CONFIDENCE);
const CANDIDATE_STATUS = z.enum(STRUCTURED_EXTRACTION_CANDIDATE_STATUSES);
const REASON_CODE = z.enum(STRUCTURED_EXTRACTION_REASON_CODES);
const CORRECTION_FIELD = z.enum(STRUCTURED_EXTRACTION_CORRECTION_FIELDS);
const CORRECTION_OPERATION = z.enum(STRUCTURED_EXTRACTION_CORRECTION_OPERATIONS);

function uniqueArray(schema, maximum) {
  return z.array(schema).max(maximum).superRefine((values, context) => {
    if (new Set(values).size !== values.length) {
      context.addIssue({ code: "custom", message: "Values must be unique." });
    }
  });
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function assertSafeStructuredExtractionInput(value, seen = new Set(), depth = 0) {
  if (depth > 16) throw new TypeError("Structured extraction input is too deeply nested.");
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) throw new TypeError("Structured extraction input contains a cycle.");
  if (!Array.isArray(value) && !isPlainObject(value)) throw new TypeError("Structured extraction input must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved object key.");
    assertSafeStructuredExtractionInput(value[key], seen, depth + 1);
  }
  seen.delete(value);
  return value;
}

const currentFieldMetadataSchema = z.strictObject({
  present: z.boolean(),
  state: z.enum(["missing", "present_unvalidated", "invalid", "pending_authority", "satisfied", "blocked", "stale", "not_applicable"]).optional(),
});

const extractionPartSchema = z.strictObject({
  sourcePartId: UUID,
  kind: z.enum(STRUCTURED_EXTRACTION_PART_KINDS),
  content: z.string().max(4_000).optional(),
  generated: z.boolean(),
  valid: z.boolean(),
  order: z.number().int().nonnegative().max(64).optional(),
}).superRefine((part, context) => {
  if (["voice_transcript", "image_description"].includes(part.kind) && !part.generated) {
    context.addIssue({ code: "custom", path: ["generated"], message: "Generated media evidence must be marked generated." });
  }
  if (["text", "caption"].includes(part.kind) && part.generated) {
    context.addIssue({ code: "custom", path: ["generated"], message: "Customer-authored content cannot be marked generated." });
  }
});

export const structuredBookingExtractionInputSchema = z.strictObject({
  normalizedTurnId: UUID,
  conversationId: UUID,
  parts: z.array(extractionPartSchema).min(1).max(32),
  expectedFields: uniqueArray(FIELD, STRUCTURED_EXTRACTION_FIELDS.length).optional(),
  currentFieldPresence: z.strictObject(Object.fromEntries(STRUCTURED_EXTRACTION_FIELDS.map((field) => [field, currentFieldMetadataSchema.optional()]))).optional(),
  languageHint: z.string().trim().min(2).max(35).regex(/^[a-z]{2,3}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/).nullable().optional(),
  evaluationDate: DATE.optional(),
}).superRefine((input, context) => {
  const ids = new Set();
  let totalCharacters = 0;
  for (let index = 0; index < input.parts.length; index += 1) {
    const part = input.parts[index];
    if (ids.has(part.sourcePartId)) context.addIssue({ code: "custom", path: ["parts", index, "sourcePartId"], message: "Source part IDs must be unique." });
    ids.add(part.sourcePartId);
    totalCharacters += part.content?.length || 0;
  }
  if (totalCharacters > 12_000) context.addIssue({ code: "too_big", maximum: 12_000, origin: "string", path: ["parts"], message: "Extraction content is too large." });
  if (input.evaluationDate) {
    const parsed = new Date(`${input.evaluationDate}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== input.evaluationDate) context.addIssue({ code: "custom", path: ["evaluationDate"], message: "Evaluation date is invalid." });
  }
});

const sourcePartsSchema = uniqueArray(UUID, 8);

const candidateEnvelope = (valueSchema) => z.strictObject({
  status: CANDIDATE_STATUS,
  value: valueSchema,
  confidence: CONFIDENCE,
  source: TRUST,
  sourceParts: sourcePartsSchema,
});

const nullableBounded = z.string().trim().min(1).max(320).nullable();

export const structuredDeviceCandidateSchema = candidateEnvelope(z.strictObject({
  query: SHORT_TEXT,
  rawCandidate: SHORT_TEXT.optional(),
  brandCandidate: nullableBounded,
  modelCandidate: nullableBounded,
}));

export const structuredIssueCandidateSchema = candidateEnvelope(z.strictObject({
  label: SHORT_TEXT,
}));

export const structuredContactCandidateSchema = candidateEnvelope(SHORT_TEXT);

export const structuredContactCandidatesSchema = z.strictObject({
  customerName: structuredContactCandidateSchema.nullable(),
  phone: structuredContactCandidateSchema.nullable(),
  email: structuredContactCandidateSchema.nullable(),
});

const addressValueSchema = z.strictObject({
  line1: SHORT_TEXT.optional(),
  line2: SHORT_TEXT.optional(),
  city: SHORT_TEXT.optional(),
  postcode: z.string().trim().min(1).max(32).optional(),
  country: SHORT_TEXT.optional(),
}).superRefine((value, context) => {
  if (!Object.values(value).some(Boolean)) context.addIssue({ code: "custom", message: "An address candidate needs at least one value." });
});

export const structuredAddressCandidateSchema = candidateEnvelope(addressValueSchema);

const scheduleValueSchema = z.strictObject({
  requestedDate: DATE.nullable(),
  requestedWindow: SHORT_TEXT.nullable(),
}).superRefine((value, context) => {
  if (!value.requestedDate && !value.requestedWindow) context.addIssue({ code: "custom", message: "A schedule candidate needs a date or window." });
});

export const structuredScheduleCandidateSchema = candidateEnvelope(scheduleValueSchema);

const correctionValueSchema = z.strictObject({
  query: SHORT_TEXT.optional(),
  label: SHORT_TEXT.optional(),
  text: SHORT_TEXT.optional(),
  line1: SHORT_TEXT.optional(),
  line2: SHORT_TEXT.optional(),
  city: SHORT_TEXT.optional(),
  postcode: z.string().trim().min(1).max(32).optional(),
  country: SHORT_TEXT.optional(),
  requestedDate: DATE.nullable().optional(),
  requestedWindow: SHORT_TEXT.nullable().optional(),
}).nullable();

export const structuredCorrectionSchema = z.strictObject({
  field: CORRECTION_FIELD,
  operation: CORRECTION_OPERATION,
  newCandidate: correctionValueSchema,
  targetEvidence: z.literal("current_workflow_field"),
  sourceParts: sourcePartsSchema,
  confidence: CONFIDENCE,
  source: z.literal("customer_explicit"),
});

export const structuredExtractionProvenanceSchema = z.strictObject({
  sourcePartId: UUID,
  trust: TRUST,
  generated: z.boolean(),
  precedence: z.number().int().min(0).max(3),
  accepted: z.boolean(),
  reasonCode: REASON_CODE.nullable(),
});

export const structuredBookingExtractionResultSchema = z.strictObject({
  extractionVersion: z.literal(STRUCTURED_EXTRACTION_VERSION),
  policyVersion: z.literal(STRUCTURED_EXTRACTION_POLICY_VERSION),
  sourceTurnId: UUID,
  extractionFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  candidates: z.strictObject({
    device: structuredDeviceCandidateSchema.nullable(),
    issues: z.array(structuredIssueCandidateSchema).max(8),
    contact: structuredContactCandidatesSchema,
    address: structuredAddressCandidateSchema.nullable(),
    schedule: structuredScheduleCandidateSchema.nullable(),
  }),
  corrections: z.array(structuredCorrectionSchema).max(8),
  ambiguousFields: uniqueArray(FIELD, STRUCTURED_EXTRACTION_FIELDS.length),
  unresolvedFragments: uniqueArray(REASON_CODE, STRUCTURED_EXTRACTION_REASON_CODES.length),
  reasonCodes: uniqueArray(REASON_CODE, STRUCTURED_EXTRACTION_REASON_CODES.length),
  requiresClarification: z.boolean(),
  provenance: z.array(structuredExtractionProvenanceSchema).max(32),
}).superRefine((result, context) => {
  const sourceIds = result.provenance.map((item) => item.sourcePartId);
  if (new Set(sourceIds).size !== sourceIds.length) context.addIssue({ code: "custom", path: ["provenance"], message: "Provenance source IDs must be unique." });
  const generatedCorrections = result.corrections.some((item) => item.source !== "customer_explicit");
  if (generatedCorrections) context.addIssue({ code: "custom", path: ["corrections"], message: "Generated evidence cannot create corrections." });
});

export function validateStructuredBookingExtractionInput(value) {
  assertSafeStructuredExtractionInput(value);
  return structuredBookingExtractionInputSchema.parse(value);
}

export function validateStructuredBookingExtractionResult(value) {
  assertSafeStructuredExtractionInput(value);
  return structuredBookingExtractionResultSchema.parse(value);
}

export function safeParseStructuredBookingExtractionInput(value) {
  try {
    return { success: true, data: validateStructuredBookingExtractionInput(value) };
  } catch (error) {
    return { success: false, error };
  }
}

export function safeParseStructuredBookingExtractionResult(value) {
  try {
    return { success: true, data: validateStructuredBookingExtractionResult(value) };
  } catch (error) {
    return { success: false, error };
  }
}

export const structuredExtractionInputSchema = structuredBookingExtractionInputSchema;
export const structuredExtractionResultSchema = structuredBookingExtractionResultSchema;
export const validateStructuredExtractionInput = validateStructuredBookingExtractionInput;
export const validateStructuredExtractionResult = validateStructuredBookingExtractionResult;

export {
  DATE as structuredExtractionDateSchema,
  FIELD as structuredExtractionFieldSchema,
  TRUST as structuredExtractionTrustSchema,
  CONFIDENCE as structuredExtractionConfidenceSchema,
  REASON_CODE as structuredExtractionReasonCodeSchema,
};
