import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { REQUIRED_FIELD_NAMES, REQUIRED_FIELD_SYSTEM_ACTIONS, requiredFieldResultSchema } from "./requiredField.js";

export const CONVERSATION_WORKFLOW_CONTEXT_VERSION = "conversation-workflow-context-v1";
export const CONVERSATION_WORKFLOW_CONTEXT_ACTIONS = Object.freeze([
  "register_primary",
  "switch_to_status",
  "update_temporary",
  "return_to_booking",
]);
export const CONVERSATION_WORKFLOW_TYPES = Object.freeze(["booking", "status"]);
export const TEMPORARY_WORKFLOW_STATUSES = Object.freeze([
  "active",
  "failed",
  "completed",
  "not_verified",
  "cancelled",
  "expired",
]);
export const TEMPORARY_WORKFLOW_TERMINAL_STATUSES = Object.freeze([
  "failed",
  "completed",
  "not_verified",
  "cancelled",
  "expired",
]);

const UUID = z.string().uuid();
const CONTEXT_VERSION = z.number().int().nonnegative().max(2_147_483_647);
const POSITIVE_CONTEXT_VERSION = CONTEXT_VERSION.min(1);
const actionSchema = z.enum(CONVERSATION_WORKFLOW_CONTEXT_ACTIONS);
const temporaryStatusSchema = z.enum(TEMPORARY_WORKFLOW_STATUSES);
const primaryDraftStatusSchema = z.enum(["active", "paused", "expired", "completed", "cancelled"]);
const customerFieldSchema = z.enum(REQUIRED_FIELD_NAMES).nullable();
const systemActionSchema = z.enum(REQUIRED_FIELD_SYSTEM_ACTIONS);

export const primaryBookingWorkflowSchema = z.strictObject({
  type: z.literal("booking"),
  workflowId: UUID,
  draftId: UUID,
});

export const temporaryStatusWorkflowSchema = z.strictObject({
  type: z.literal("status"),
  workflowId: UUID,
  status: temporaryStatusSchema,
  startedAt: isoTimestamp,
});

export const conversationWorkflowContextSchema = z.strictObject({
  version: z.literal(CONVERSATION_WORKFLOW_CONTEXT_VERSION),
  conversationId: UUID,
  primaryWorkflow: primaryBookingWorkflowSchema.nullable(),
  temporaryWorkflow: temporaryStatusWorkflowSchema.nullable(),
  contextVersion: POSITIVE_CONTEXT_VERSION,
  updatedAt: isoTimestamp,
});

const baseCommand = {
  conversationId: UUID,
  normalizedTurnId: UUID,
  expectedContextVersion: CONTEXT_VERSION,
  now: isoTimestamp,
};

export const registerPrimaryWorkflowCommandSchema = z.strictObject({
  ...baseCommand,
  primaryWorkflowType: z.literal("booking"),
  primaryWorkflowId: UUID,
  draftId: UUID,
});

export const temporaryIntentSwitchCommandSchema = z.strictObject({
  ...baseCommand,
  sourceWorkflowType: z.literal("booking"),
  sourceWorkflowId: UUID,
  sourceDraftId: UUID,
  targetIntent: z.literal("status"),
});

export const updateTemporaryWorkflowCommandSchema = z.strictObject({
  ...baseCommand,
  temporaryWorkflowId: UUID,
  status: temporaryStatusSchema,
});

export const resumePrimaryWorkflowCommandSchema = z.strictObject({
  ...baseCommand,
  temporaryWorkflowId: UUID,
});

export const conversationWorkflowContextResultSchema = z.strictObject({
  action: actionSchema,
  conversationId: UUID,
  context: conversationWorkflowContextSchema,
  contextVersion: POSITIVE_CONTEXT_VERSION,
  changed: z.boolean(),
  duplicate: z.boolean(),
  primaryPreserved: z.boolean(),
  primaryDraftStatus: primaryDraftStatusSchema.nullable(),
  nextCustomerField: customerFieldSchema,
  nextSystemAction: systemActionSchema,
  requiredFieldEvaluation: requiredFieldResultSchema.optional(),
});

export function validateConversationWorkflowContext(value) {
  return conversationWorkflowContextSchema.parse(value);
}

export function validateConversationWorkflowContextResult(value) {
  return conversationWorkflowContextResultSchema.parse(value);
}

export function isTemporaryWorkflowTerminal(status) {
  return TEMPORARY_WORKFLOW_TERMINAL_STATUSES.includes(status);
}
