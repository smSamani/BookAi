import { z } from "zod";
import { isoTimestamp, serviceMethodSchema } from "./common.js";
import { knowledgeLocaleSchema, KNOWLEDGE_LOCALES, knowledgeContentSchema } from "./knowledge.js";
import { bookingDirectiveSchema, BOOKING_NEXT_ACTIONS } from "./bookingConversation.js";
import { statusDirectiveSchema, STATUS_NEXT_ACTIONS } from "./statusConversation.js";
import { repairGuidanceDirectiveSchema, REPAIR_GUIDANCE_NEXT_ACTIONS } from "./repairGuidance.js";
import { CUSTOMER_LANGUAGE_POLICY_VERSION, languagePolicyResultSchema } from "./customerLanguage.js";
import { escalationFollowUpDirectiveSchema, ESCALATION_FOLLOW_UP_RESPONSE_KEYS } from "./escalationFollowUp.js";
import { conversationReplyDirectiveSchema,CONVERSATION_REPLY_ACTIONS } from "./conversationReply.js";

export const CUSTOMER_RESPONSE_FLOW_VERSION = "customer-response-flow-v1";
export const CUSTOMER_RESPONSE_TEMPLATE_VERSION = "v1";
export const CUSTOMER_RESPONSE_WORKFLOW_TYPES = Object.freeze(["booking", "status", "repair_guidance", "escalation_follow_up", "conversation"]);
export const CUSTOMER_RESPONSE_CHANNELS = Object.freeze(["whatsapp", "telegram"]);
export const CUSTOMER_RESPONSE_STATUSES = Object.freeze(["queued", "existing"]);
export const CUSTOMER_RESPONSE_INTERACTIVE_CAPABILITIES = Object.freeze(["none", "numbered_text"]);

const UUID = z.string().uuid();
const SAFE_KEY = z.string().regex(/^[a-z][a-z0-9._-]{0,119}$/);
const SAFE_VERSION = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/);
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const BOUNDED_TEXT = z.string().trim().min(1).max(4_096);

export const customerResponseWorkflowTypeSchema = z.enum(CUSTOMER_RESPONSE_WORKFLOW_TYPES);
export const customerResponseChannelSchema = z.enum(CUSTOMER_RESPONSE_CHANNELS);
export const customerResponseStatusSchema = z.enum(CUSTOMER_RESPONSE_STATUSES);

export const customerResponseDirectiveSchema = z.union([
  bookingDirectiveSchema,
  statusDirectiveSchema,
  repairGuidanceDirectiveSchema,
  escalationFollowUpDirectiveSchema,
  conversationReplyDirectiveSchema,
]);

export const customerResponseSafeChoiceSchema = z.strictObject({
  id: z.string().regex(/^choice_[a-z0-9][a-z0-9_-]{0,63}$/),
  label: z.string().trim().min(1).max(160),
});

export const customerResponseRequestSchema = z.strictObject({
  responseRequestId: UUID,
  conversationId: UUID,
  normalizedTurnId: UUID.optional(),
  workflowType: customerResponseWorkflowTypeSchema,
  workflowId: UUID,
  workflowVersion: z.number().int().positive(),
  directive: customerResponseDirectiveSchema,
  locale: knowledgeLocaleSchema,
  languagePolicyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
  channel: customerResponseChannelSchema,
  createdAt: isoTimestamp,
}).refine(value => value.channel !== "telegram" || Boolean(value.normalizedTurnId), { message: "Telegram response requires a persisted source turn." });

export const customerResponseProvenanceSchema = z.strictObject({
  workflowType: customerResponseWorkflowTypeSchema,
  workflowId: UUID,
  workflowVersion: z.number().int().positive(),
  directive: SAFE_CODE,
  templateKey: SAFE_KEY,
  templateVersion: SAFE_VERSION,
  locale: knowledgeLocaleSchema,
  languagePolicyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
  responseFlowVersion: SAFE_VERSION,
});

export const queueCustomerResponseCommandSchema = z.strictObject({
  responseId: UUID,
  responseRequestId: UUID,
  conversationId: UUID,
  normalizedTurnId: UUID.optional(),
  idempotencyKey: z.string().regex(/^customer-response-v1:[a-f0-9]{64}$/),
  channel: customerResponseChannelSchema,
  content: z.strictObject({
    type: z.literal("text"),
    text: BOUNDED_TEXT,
    choices: z.array(customerResponseSafeChoiceSchema).max(10).optional(),
  }),
  provenance: customerResponseProvenanceSchema,
}).refine(value => value.channel !== "telegram" || Boolean(value.normalizedTurnId), { message: "Telegram response requires a persisted source turn." });

export const customerResponseResultSchema = z.strictObject({
  responseId: UUID,
  responseRequestId: UUID,
  workflowType: customerResponseWorkflowTypeSchema,
  directiveType: SAFE_CODE,
  templateKey: SAFE_KEY,
  templateVersion: SAFE_VERSION,
  locale: knowledgeLocaleSchema,
  languagePolicyVersion: z.literal(CUSTOMER_LANGUAGE_POLICY_VERSION),
  renderedLength: z.number().int().nonnegative().max(4_096),
  outboxMessageId: UUID,
  status: customerResponseStatusSchema,
  idempotencyKey: z.string().regex(/^customer-response-v1:[a-f0-9]{64}$/),
  policyCodes: z.array(SAFE_CODE).max(16),
});

export const customerResponseSafeVariablesSchema = z.strictObject({
  deviceDisplayName: z.string().trim().min(1).max(320).optional(),
  issueDisplayNames: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
  serviceModeLabel: z.string().trim().min(1).max(80).optional(),
  estimateDisplay: z.string().trim().min(1).max(240).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  maskedPhone: z.string().trim().min(1).max(32).optional(),
  schedulePreference: z.string().trim().min(1).max(120).optional(),
  bookingReference: z.string().regex(/^ATA-\d{8}-[A-Z0-9]{6}$/).optional(),
  publicStatusLabel: z.string().trim().min(1).max(120).optional(),
  lastUpdatedDisplay: z.string().trim().min(1).max(80).optional(),
  candidateLabels: z.string().trim().min(1).max(1_200).optional(),
  reviewSummary: z.string().trim().min(1).max(1_800).optional(),
  approvedGuidanceText: z.string().trim().min(1).max(3_600).optional(),
  approvedSafetyText: z.string().trim().min(1).max(3_600).optional(),
  approvedNextStep: z.string().trim().min(1).max(240).optional(),
  dialogueText: z.string().trim().min(1).max(600).optional(),
}).superRefine((value, context) => {
  const serialized = JSON.stringify(value);
  if (serialized.includes("__proto__") || serialized.includes("constructor")) {
    context.addIssue({ code: "custom", message: "Reserved variable names are not allowed." });
  }
});

export const customerResponseTemplateDeclarationSchema = z.strictObject({
  key: SAFE_KEY,
  workflowType: customerResponseWorkflowTypeSchema,
  directive: SAFE_CODE,
  locale: knowledgeLocaleSchema,
  version: SAFE_VERSION,
  allowedVariables: z.array(z.string().regex(/^[a-z][a-zA-Z0-9._-]{0,119}$/)).max(16),
  maxChars: z.number().int().positive().max(4_096),
  maxLines: z.number().int().positive().max(32),
  sensitivity: z.enum(["customer_safe", "personal_customer_safe", "safety_sensitive"]),
  interactiveCapability: z.enum(CUSTOMER_RESPONSE_INTERACTIVE_CAPABILITIES),
  fallback: z.enum(["safe_failure", "locale_fallback"]),
  text: z.string().trim().min(1).max(4_096),
}).superRefine((value, context) => {
  if (new Set(value.allowedVariables).size !== value.allowedVariables.length) {
    context.addIssue({ code: "custom", path: ["allowedVariables"], message: "Template variables must be unique." });
  }
  const placeholders = [...value.text.matchAll(/{{([a-z][a-zA-Z0-9]*)}}/g)].map((match) => match[1]);
  if (new Set(placeholders).size !== placeholders.length || placeholders.some((name) => !value.allowedVariables.includes(name))) {
    context.addIssue({ code: "custom", path: ["text"], message: "Template placeholders must match the declared variables." });
  }
  const placeholderRemainder = value.text.replace(/{{([a-z][a-zA-Z0-9]*)}}/g, "");
  if (placeholderRemainder.includes("{{") || placeholderRemainder.includes("}}")) {
    context.addIssue({ code: "custom", path: ["text"], message: "Template placeholders use an unsupported syntax." });
  }
  if (value.allowedVariables.some((name) => !placeholders.includes(name))) {
    context.addIssue({ code: "custom", path: ["allowedVariables"], message: "Every declared variable must be used by the template." });
  }
});

export function validateCustomerResponseRequest(value) {
  const parsed = customerResponseRequestSchema.parse(value);
  const expected = parsed.workflowType === "booking"
    ? bookingDirectiveSchema.parse(parsed.directive)
    : parsed.workflowType === "status"
      ? statusDirectiveSchema.parse(parsed.directive)
      : parsed.workflowType === "repair_guidance"
        ? repairGuidanceDirectiveSchema.parse(parsed.directive)
        : parsed.workflowType === "conversation" ? conversationReplyDirectiveSchema.parse(parsed.directive) : escalationFollowUpDirectiveSchema.parse(parsed.directive);
  const expectedWorkflowId = parsed.workflowType === "escalation_follow_up" ? expected.ticketId : expected.workflowId;
  const expectedWorkflowVersion = parsed.workflowType === "escalation_follow_up" ? expected.stateVersion : expected.version;
  if (expectedWorkflowId !== parsed.workflowId || expected.conversationId !== parsed.conversationId) {
    throw new Error("The response request and directive ownership do not match.");
  }
  if (expectedWorkflowVersion !== parsed.workflowVersion) {
    throw new Error("The response request and directive version do not match.");
  }
  return parsed;
}

export function validateQueueCustomerResponseCommand(value) {
  return queueCustomerResponseCommandSchema.parse(value);
}

export function validateCustomerResponseResult(value) {
  return customerResponseResultSchema.parse(value);
}

export function validateCustomerResponseTemplateDeclaration(value) {
  return customerResponseTemplateDeclarationSchema.parse(value);
}

export function supportedCustomerResponseLocale(value) {
  return knowledgeLocaleSchema.parse(value);
}

export function validateCustomerLanguagePolicyResult(value) {
  return languagePolicyResultSchema.parse(value);
}

export const CUSTOMER_RESPONSE_DIRECTIVES = Object.freeze({
  booking: Object.freeze([...BOOKING_NEXT_ACTIONS]),
  status: Object.freeze([...STATUS_NEXT_ACTIONS]),
  repair_guidance: Object.freeze([...REPAIR_GUIDANCE_NEXT_ACTIONS]),
  escalation_follow_up: Object.freeze([...ESCALATION_FOLLOW_UP_RESPONSE_KEYS]),
  conversation: CONVERSATION_REPLY_ACTIONS,
});

export { CUSTOMER_LANGUAGE_POLICY_VERSION, KNOWLEDGE_LOCALES, knowledgeContentSchema, serviceMethodSchema };
