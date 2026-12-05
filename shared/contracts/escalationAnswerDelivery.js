import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { supportedCustomerLocaleSchema } from "./customerLanguage.js";

export const ESCALATION_ANSWER_DELIVERY_VERSION = "escalation-answer-delivery-v1";
export const ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION = "escalation-customer-answer-v1";
export const ESCALATION_CUSTOMER_ANSWER_MAX_CHARS = 4_096;
export const ESCALATION_CUSTOMER_ANSWER_MAX_LINES = 24;

const UUID = z.string().uuid();
const SAFE_CODE = z.string().regex(/^[a-z][a-z0-9._-]{0,79}$/);

export const ESCALATION_CUSTOMER_ANSWER_WRAPPERS = Object.freeze({
  en: "Here's the update from our support team:\n\n",
  tr: "Destek ekibimizden gelen yanıt:\n\n",
});

export const escalationAnswerDeliveryCommandSchema = z.strictObject({
  ticketId: UUID,
  answerId: UUID,
  conversationId: UUID,
  deliveryOperationId: UUID,
  requestedAt: isoTimestamp,
});

export const escalationAnswerDeliveryResultSchema = z.strictObject({
  deliveryVersion: z.literal(ESCALATION_ANSWER_DELIVERY_VERSION),
  ticketId: UUID,
  answerId: UUID,
  conversationId: UUID,
  outboxMessageId: UUID.nullable(),
  status: z.enum(["scheduled", "existing", "already_sent", "disabled"]),
  duplicate: z.boolean(),
});

export const escalationAnswerDeliveryMetadataSchema = z.strictObject({
  source: z.literal("escalation_answer_delivery"),
  deliveryVersion: z.literal(ESCALATION_ANSWER_DELIVERY_VERSION),
  templateVersion: z.literal(ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION),
  ticketId: UUID,
  answerId: UUID,
  conversationId: UUID,
  locale: supportedCustomerLocaleSchema,
  answerVersion: SAFE_CODE,
  consentEpoch: z.string().regex(/^[1-9][0-9]{0,15}$/u).optional(),
  automationGeneration: z.string().regex(/^(0|[1-9][0-9]{0,15})$/u).optional(),
});

// The answer is persisted provider content, but it must still pass the same
// customer-safe boundary as other fixed responses before it enters the Outbox.
export function sanitizeEscalationAnswerText(value, { maxChars = ESCALATION_CUSTOMER_ANSWER_MAX_CHARS, maxLines = ESCALATION_CUSTOMER_ANSWER_MAX_LINES } = {}) {
  if (typeof value !== "string") throw new TypeError("The escalation answer must be text.");
  const normalized = value
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "")
    .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u206A-\u206F\uFFF9-\uFFFB]/gu, "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  if (!normalized || normalized.length > maxChars || normalized.split("\n").length > maxLines) {
    throw new RangeError("The escalation answer is too large.");
  }
  if (/<\/?[a-z!/][^>]*>/iu.test(normalized) || /(?:javascript|data|vbscript):/iu.test(normalized) || /(?:https?|ftp):\/\//iu.test(normalized)) {
    throw new TypeError("The escalation answer contains unsupported markup or a link.");
  }
  if (/^\s*[[{]/u.test(normalized)) throw new TypeError("Structured data cannot be delivered as an escalation answer.");
  return normalized;
}

export function renderEscalationCustomerAnswer(answer, locale) {
  const parsedLocale = supportedCustomerLocaleSchema.parse(locale);
  const wrapper = ESCALATION_CUSTOMER_ANSWER_WRAPPERS[parsedLocale];
  const safeAnswer = sanitizeEscalationAnswerText(answer, {
    maxChars: ESCALATION_CUSTOMER_ANSWER_MAX_CHARS - wrapper.length,
    maxLines: ESCALATION_CUSTOMER_ANSWER_MAX_LINES - wrapper.split("\n").length + 1,
  });
  const rendered = sanitizeEscalationAnswerText(`${wrapper}${safeAnswer}`);
  if (rendered.length > ESCALATION_CUSTOMER_ANSWER_MAX_CHARS) throw new RangeError("The rendered escalation answer is too large.");
  return rendered;
}

export function validateEscalationAnswerDeliveryCommand(value) {
  return escalationAnswerDeliveryCommandSchema.parse(value);
}

export function validateEscalationAnswerDeliveryResult(value) {
  return escalationAnswerDeliveryResultSchema.parse(value);
}
