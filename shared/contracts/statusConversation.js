import { z } from "zod";
import { publicStatusResultSchema } from "./agentTools.js";
import { bookingReferenceSchema } from "./common.js";

export const STATUS_FLOW_VERSION = "status-flow-v1";

export const STATUS_WORKFLOW_STATUSES = Object.freeze([
  "collecting",
  "awaiting_reference",
  "awaiting_verification",
  "looking_up",
  "completed",
  "not_verified",
  "cancelled",
  "failed",
  "expired",
]);

export const STATUS_NEXT_ACTIONS = Object.freeze([
  "ASK_STATUS_REFERENCE",
  "ASK_STATUS_VERIFICATION",
  "CLARIFY_STATUS_REFERENCE",
  "STATUS_LOOKUP_IN_PROGRESS",
  "SHOW_PUBLIC_STATUS",
  "STATUS_LOOKUP_NOT_VERIFIED",
  "STATUS_LOOKUP_UNAVAILABLE",
  "STATUS_FLOW_CANCELLED",
  "STATUS_FLOW_EXPIRED",
  "SAFE_FAILURE",
]);

export const STATUS_INTERNAL_STEPS = Object.freeze(["WAIT", "LOOKUP"]);

export const STATUS_FIELD_SOURCES = Object.freeze([
  "customer_explicit",
  "trusted_channel_context",
  "system_default",
]);

export const STATUS_VERIFICATION_POLICY = "gateway_reference_only";

const UUID = z.string().uuid();
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const THREAD_ID = z.string().regex(/^conv_[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const ISO_TIMESTAMP = z.iso.datetime({ offset: true });
const statusSchema = z.enum(STATUS_WORKFLOW_STATUSES);
const actionSchema = z.enum(STATUS_NEXT_ACTIONS);
const stepSchema = z.enum(STATUS_INTERNAL_STEPS);

export const statusFieldSourceSchema = z.strictObject({
  source: z.enum(STATUS_FIELD_SOURCES),
  turnId: UUID.optional(),
  recordedAt: ISO_TIMESTAMP,
});

export const statusLookupStateSchema = z.strictObject({
  reference: bookingReferenceSchema.nullable(),
  referenceSource: statusFieldSourceSchema.nullable(),
  // The current public-status Tool Gateway has no verification input. Keeping this
  // explicit null shape prevents later code from silently inventing a factor.
  verification: z.null(),
  verificationSource: z.null(),
  referenceFingerprint: FINGERPRINT.nullable(),
});

export const statusAttemptStateSchema = z.strictObject({
  lookupAttempts: z.number().int().nonnegative().max(8),
  invalidReferenceAttempts: z.number().int().nonnegative().max(8),
  correctionCount: z.number().int().nonnegative().max(8),
});

export const statusWorkflowStateSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  threadId: THREAD_ID,
  status: statusSchema,
  version: z.number().int().positive(),
  flowVersion: z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/),
  sourceTurnIds: z.array(UUID).max(64),
  lastAppliedTurnId: UUID.nullable(),
  lookup: statusLookupStateSchema,
  verificationPolicy: z.literal(STATUS_VERIFICATION_POLICY),
  attempts: statusAttemptStateSchema,
  result: publicStatusResultSchema.nullable(),
  nextAction: actionSchema,
  nextStep: stepSchema,
  safeErrorCode: SAFE_CODE.nullable(),
  expiresAt: ISO_TIMESTAMP,
  createdAt: ISO_TIMESTAMP,
  updatedAt: ISO_TIMESTAMP,
}).superRefine((value, context) => {
  if (value.lookup.reference && !value.lookup.referenceFingerprint) {
    context.addIssue({ code: "custom", path: ["lookup", "referenceFingerprint"], message: "A reference fingerprint is required when a reference is present." });
  }
  if (value.status === "completed" && (!value.result || value.result.found !== true || !value.result.publicStatus)) {
    context.addIssue({ code: "custom", path: ["result"], message: "Completed status workflows require a found public result." });
  }
  if (value.status === "not_verified" && value.result?.found === true) {
    context.addIssue({ code: "custom", path: ["result"], message: "Not-verified workflows cannot contain a found result." });
  }
});

export const statusDirectiveSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  status: statusSchema,
  action: actionSchema,
  version: z.number().int().positive(),
  result: publicStatusResultSchema.optional(),
  errorCode: SAFE_CODE.optional(),
});

export function validateStatusWorkflowState(value) {
  return statusWorkflowStateSchema.parse(value);
}

export function validateStatusDirective(value) {
  return statusDirectiveSchema.parse(value);
}

export { publicStatusResultSchema as statusLookupResultSchema };
