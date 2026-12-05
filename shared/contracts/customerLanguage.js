import { z } from "zod";

export const SUPPORTED_CUSTOMER_LOCALES = Object.freeze(["en", "tr"]);
export const CUSTOMER_LANGUAGE_POLICY_VERSION = "customer-language-policy-v1";
export const CUSTOMER_LANGUAGE_CONFIDENCES = Object.freeze([
  "explicit",
  "strong",
  "weak",
  "ambiguous",
  "fallback",
]);
export const CUSTOMER_LANGUAGE_REASON_CODES = Object.freeze([
  "EXPLICIT_ENGLISH_REQUEST",
  "EXPLICIT_TURKISH_REQUEST",
  "CURRENT_TURN_ENGLISH",
  "CURRENT_TURN_TURKISH",
  "ESTABLISHED_CONVERSATION_LOCALE",
  "MIXED_PRESERVE_ESTABLISHED",
  "AMBIGUOUS_PRESERVE_ESTABLISHED",
  "TRUSTED_TRANSCRIPT_LOCALE",
  "UNSUPPORTED_LANGUAGE_FALLBACK",
  "NO_LANGUAGE_SIGNAL_FALLBACK",
]);

const UUID = z.string().uuid();
const ISO_TIMESTAMP = z.iso.datetime({ offset: true });
const BOUNDED_TEXT = z.string().trim().min(1).max(10_000);

export const supportedCustomerLocaleSchema = z.enum(SUPPORTED_CUSTOMER_LOCALES);
export const customerLanguageConfidenceSchema = z.enum(CUSTOMER_LANGUAGE_CONFIDENCES);
export const customerLanguageReasonCodeSchema = z.enum(CUSTOMER_LANGUAGE_REASON_CODES);

export const languagePolicyInputSchema = z.strictObject({
  establishedLocale: supportedCustomerLocaleSchema.nullable().default(null),
  explicitLocale: supportedCustomerLocaleSchema.nullable().default(null),
  authoredTexts: z.array(BOUNDED_TEXT).max(32).default([]),
  authoredCaptions: z.array(BOUNDED_TEXT).max(32).default([]),
  trustedTranscriptLocale: supportedCustomerLocaleSchema.nullable().default(null),
});

export const languagePolicyResultSchema = z.strictObject({
  locale: supportedCustomerLocaleSchema,
  confidence: customerLanguageConfidenceSchema,
  changed: z.boolean(),
  reasonCode: customerLanguageReasonCodeSchema,
  policyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
});

export const normalizedTurnCustomerLanguageSchema = z.strictObject({
  locale: supportedCustomerLocaleSchema,
  confidence: customerLanguageConfidenceSchema,
  reasonCode: customerLanguageReasonCodeSchema,
  policyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
});

export const conversationLanguageStateSchema = z.strictObject({
  conversationId: UUID,
  locale: supportedCustomerLocaleSchema,
  policyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
  updatedAt: ISO_TIMESTAMP,
});

export const conversationLanguageUpdateSchema = z.strictObject({
  conversationId: UUID,
  normalizedTurnId: UUID.optional(),
  expectedUpdatedAt: ISO_TIMESTAMP,
  locale: supportedCustomerLocaleSchema,
  policyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
  now: ISO_TIMESTAMP,
});

export function validateLanguagePolicyInput(value) {
  return languagePolicyInputSchema.parse(value);
}

export function validateLanguagePolicyResult(value) {
  return languagePolicyResultSchema.parse(value);
}

export function validateNormalizedTurnCustomerLanguage(value) {
  return normalizedTurnCustomerLanguageSchema.parse(value);
}

export function validateConversationLanguageState(value) {
  return conversationLanguageStateSchema.parse(value);
}
