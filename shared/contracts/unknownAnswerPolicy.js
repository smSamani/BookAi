import { z } from "zod";
import { intentClassifierResultSchema } from "./intentClassification.js";
import { repairGuidanceDirectiveSchema } from "./repairGuidance.js";
import { ESCALATION_TICKET_STATUSES } from "./escalationTicket.js";

export const UNKNOWN_ANSWER_POLICY_VERSION = "unknown-answer-policy-v1";
export const UNKNOWN_ANSWER_POLICY_ACTIONS = Object.freeze(["escalate", "do_not_escalate", "clarify"]);
export const UNKNOWN_ANSWER_POLICY_CATEGORIES = Object.freeze(["unknown", "human_help", "unsupported"]);
export const UNKNOWN_ANSWER_POLICY_NEXT_STEPS = Object.freeze([
  "complete_current_run",
  "continue_workflow",
  "request_clarification",
  "safe_deny",
  "safe_failure",
]);
export const UNKNOWN_ANSWER_POLICY_REASON_CODES = Object.freeze([
  "SUPPORTED_BOOKING",
  "SUPPORTED_STATUS",
  "SUPPORTED_GUIDANCE",
  "EXPLICIT_HUMAN_HELP",
  "UNSUPPORTED_QUESTION",
  "UNSUPPORTED_HIGH_CONFIDENCE",
  "AMBIGUOUS_SUPPORTED_INTENT",
  "INSUFFICIENT_SIGNAL",
  "MALFORMED_INPUT",
  "SECURITY_BOUNDARY_REJECTION",
  "GUIDANCE_ESCALATION_REQUIRED",
  "GUIDANCE_OUTCOME_REQUIRED",
  "HUMAN_REQUEST_NOT_EXPLICIT",
  "SAFETY_ESCALATION_REQUIRED",
  "PROMPT_INJECTION_REJECTED",
  "GENERATED_CONTENT_UNTRUSTED",
]);

const UUID = z.string().uuid();
const POLICY_REASON = z.enum(UNKNOWN_ANSWER_POLICY_REASON_CODES);
const POLICY_ACTION = z.enum(UNKNOWN_ANSWER_POLICY_ACTIONS);
const POLICY_CATEGORY = z.enum(UNKNOWN_ANSWER_POLICY_CATEGORIES);
const NEXT_STEP = z.enum(UNKNOWN_ANSWER_POLICY_NEXT_STEPS);
const WORKFLOW_CONTEXT = z.enum(["booking", "status", "repair_guidance"]);
const CONTENT_TRUST = z.enum(["customer_authored", "mixed", "generated_only", "none", "unknown"]);

export const unknownAnswerGuidanceOutcomeSchema = z.strictObject({
  status: z.enum(["answerable", "requires_escalation", "clarification_required", "safe_denial"]),
  reasonCodes: z.array(POLICY_REASON).max(7).default([]),
  source: z.enum(["approved_guidance", "approved_policy", "trusted_guidance_directive"]),
});

export const unknownAnswerGuidanceOutcomeInputSchema = z.union([
  unknownAnswerGuidanceOutcomeSchema,
  repairGuidanceDirectiveSchema,
]);

export const unknownAnswerPolicyInputSchema = z.strictObject({
  conversationId: UUID,
  sourceTurnId: UUID,
  sourceWorkflowId: UUID.nullable().optional().default(null),
  sourceRunId: UUID.nullable().optional().default(null),
  intentClassification: intentClassifierResultSchema,
  workflowContext: WORKFLOW_CONTEXT.nullable().optional().default(null),
  guidanceOutcome: unknownAnswerGuidanceOutcomeInputSchema.nullable().optional().default(null),
  language: z.enum(["en", "tr"]).nullable().optional().default(null),
  contentTrust: CONTENT_TRUST.default("unknown"),
});

export const unknownAnswerPolicyResultSchema = z.strictObject({
  action: POLICY_ACTION,
  category: POLICY_CATEGORY.nullable(),
  reasonCode: POLICY_REASON,
  policyVersion: z.literal(UNKNOWN_ANSWER_POLICY_VERSION),
  nextStep: NEXT_STEP,
});

export const unknownAnswerEscalationRequestSchema = z.strictObject({
  conversationId: UUID,
  sourceTurnId: UUID,
  sourceWorkflowId: UUID.nullable().optional().default(null),
  sourceRunId: UUID.nullable().optional().default(null),
  intentClassification: intentClassifierResultSchema,
  workflowContext: WORKFLOW_CONTEXT.nullable().optional().default(null),
  guidanceOutcome: unknownAnswerGuidanceOutcomeInputSchema.nullable().optional().default(null),
  language: z.enum(["en", "tr"]).nullable().optional().default(null),
  contentTrust: CONTENT_TRUST.default("unknown"),
  normalizedQuestionFingerprint: z.string().regex(/^[a-f0-9]{64}$/).nullable().optional().default(null),
  createOperationId: UUID.optional(),
});

export const unknownAnswerEscalationTicketProjectionSchema = z.strictObject({
  ticketId: UUID,
  status: z.enum(ESCALATION_TICKET_STATUSES),
  stateVersion: z.number().int().positive(),
  duplicate: z.boolean(),
});

export const unknownAnswerEscalationResultSchema = z.strictObject({
  policy: unknownAnswerPolicyResultSchema,
  created: z.boolean(),
  ticket: unknownAnswerEscalationTicketProjectionSchema.nullable(),
  nextStep: NEXT_STEP,
  errorCode: z.literal("UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED").nullable().default(null),
});

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 8) throw new TypeError("Unknown-answer policy input is too deeply nested.");
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Unknown-answer policy input must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Unknown-answer policy input must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved unknown-answer policy key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function validateUnknownAnswerPolicyInput(value) {
  assertSafeData(value);
  return unknownAnswerPolicyInputSchema.parse(value);
}

export function validateUnknownAnswerPolicyResult(value) {
  assertSafeData(value);
  return unknownAnswerPolicyResultSchema.parse(value);
}

export function validateUnknownAnswerEscalationRequest(value) {
  assertSafeData(value);
  return unknownAnswerEscalationRequestSchema.parse(value);
}

export function validateUnknownAnswerEscalationResult(value) {
  assertSafeData(value);
  return unknownAnswerEscalationResultSchema.parse(value);
}
