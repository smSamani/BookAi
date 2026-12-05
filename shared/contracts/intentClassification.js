import { z } from "zod";

export const APPROVED_INTENTS = Object.freeze([
  "booking",
  "status",
  "repair_guidance",
  "human_help",
  "unknown",
]);

export const INTENT_SOURCES = Object.freeze(["rule", "model", "fallback"]);
export const INTENT_CONTENT_KINDS = Object.freeze([
  "text",
  "caption",
  "voice_transcript",
  "image_description",
  "document_metadata",
  "unknown",
]);

export const INTENT_REASON_CODES = Object.freeze([
  "EMPTY_INPUT",
  "CONTENT_UNUSABLE",
  "EXPLICIT_HUMAN_REQUEST",
  "BOOKING_REVIEW_REQUIRED",
  "EXPLICIT_STATUS_REQUEST",
  "EXPLICIT_BOOKING_REQUEST",
  "REPAIR_GUIDANCE_REQUEST",
  "BOOKING_LANGUAGE",
  "GENERATED_CONTENT_UNTRUSTED",
  "MULTIMODAL_CONTENT",
  "UNSUPPORTED_MEDIA",
  "PROMPT_INJECTION",
  "MODEL_CLASSIFIED",
  "MODEL_CONFIDENCE_LOW",
  "AMBIGUOUS_INTENT",
  "PROVIDER_UNCONFIGURED",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_TIMEOUT",
  "PROVIDER_OUTPUT_INVALID",
  "UNSUPPORTED_LANGUAGE",
  "CLASSIFIER_DISABLED",
  "SAFE_FALLBACK",
  "CUSTOMER_FRUSTRATION",
  "SAFETY_CONCERN",
  "SECURITY_BOUNDARY",
  "UNSUPPORTED_QUESTION",
  "INSUFFICIENT_SIGNAL",
  "MALFORMED_INPUT",
]);

export const INTENT_CLASSIFIER_VERSION = "intent-classifier-v1";
export const INTENT_POLICY_VERSION = "intent-policy-v1";

const UUID = z.string().uuid();
const SAFE_IDENTIFIER = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,119}$/);
const SAFE_VERSION = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/);
const SAFE_REASON_CODE = z.enum(INTENT_REASON_CODES);
const LANGUAGE_HINT = z.string().trim().min(2).max(35).regex(/^[a-z]{2,3}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/);
const boundedContent = z.string().max(4_000);

export const intentClassifierContentSchema = z.strictObject({
  kind: z.enum(INTENT_CONTENT_KINDS),
  content: boundedContent.optional(),
  sourceMessageId: UUID,
  generated: z.boolean(),
});

export const intentClassifierInputSchema = z.strictObject({
  normalizedTurnId: UUID,
  languageHint: LANGUAGE_HINT.nullable().default(null),
  orderedContent: z.array(intentClassifierContentSchema).min(1).max(64),
});

export const intentClassificationCandidateSchema = z.strictObject({
  intent: z.enum(APPROVED_INTENTS),
  confidence: z.number().finite().min(0).max(1),
});

export const intentClassifierProviderResultSchema = z.strictObject({
  intent: z.enum(APPROVED_INTENTS),
  confidence: z.number().finite().min(0).max(1),
  reasonCodes: z.array(SAFE_REASON_CODE).min(1).max(8),
  candidates: z.array(intentClassificationCandidateSchema).max(5).optional(),
  provider: SAFE_IDENTIFIER.optional(),
  model: SAFE_IDENTIFIER.optional(),
});

export const intentClassifierResultSchema = z.strictObject({
  intent: z.enum(APPROVED_INTENTS),
  confidence: z.number().finite().min(0).max(1),
  source: z.enum(INTENT_SOURCES),
  requiresClarification: z.boolean(),
  reasonCodes: z.array(SAFE_REASON_CODE).min(1).max(8),
  classifierVersion: SAFE_VERSION,
  provider: SAFE_IDENTIFIER.optional(),
  model: SAFE_IDENTIFIER.optional(),
  policyVersion: SAFE_VERSION,
});

export function isApprovedIntent(value) {
  return APPROVED_INTENTS.includes(value);
}

export function validateIntentClassifierInput(value) {
  return intentClassifierInputSchema.parse(value);
}

export function validateIntentClassifierResult(value) {
  return intentClassifierResultSchema.parse(value);
}
