import { z } from "zod";
import {
  BOOKING_FLOW_VERSION,
  bookingConfirmationStateSchema,
  bookingContactStateSchema,
  bookingDeviceStateSchema,
  bookingEstimateStateSchema,
  bookingIssueStateSchema,
  bookingReviewSchema,
  bookingScheduleStateSchema,
  bookingServiceAreaProjectionSchema,
  bookingServiceStateSchema,
  bookingWorkflowStateSchema,
} from "./bookingConversation.js";
import { isoTimestamp } from "./common.js";
import {
  BOOKING_CORRECTION_STATE_VERSION,
  bookingCorrectionStateSchema,
} from "./bookingCorrection.js";
import {
  BOOKING_DRAFT_LIFECYCLE_VERSION,
  BOOKING_DRAFT_LIFECYCLE_STATUSES,
  createEmptyBookingDraftLifecycleState,
  bookingDraftLifecycleStateSchema,
} from "./bookingDraftLifecycle.js";

export const BOOKING_DRAFT_SCHEMA_VERSION = "booking-draft-v1";
export const BOOKING_DRAFT_WORKFLOW_TYPE = "booking";
export const BOOKING_DRAFT_STATUSES = BOOKING_DRAFT_LIFECYCLE_STATUSES;
export const BOOKING_DRAFT_MAX_STATE_BYTES = 262_144;

const UUID = z.string().uuid();
const VERSION = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/);
const DRAFT_STATUS = z.enum(BOOKING_DRAFT_STATUSES);

export const bookingDraftFieldStateSchema = z.strictObject({
  device: bookingDeviceStateSchema,
  issues: bookingIssueStateSchema,
  service: bookingServiceStateSchema,
  contact: bookingContactStateSchema,
  schedule: bookingScheduleStateSchema,
});

export const bookingDraftAuthorityStateSchema = z.strictObject({
  deviceResolution: z.enum(["missing", "candidate", "resolved"]),
  issueResolution: z.enum(["missing", "resolved"]),
  estimate: bookingEstimateStateSchema.nullable(),
  serviceArea: bookingServiceAreaProjectionSchema.nullable(),
});

export const bookingDraftReviewStateSchema = z.strictObject({
  current: bookingReviewSchema.nullable(),
  reviewVersion: z.number().int().positive().nullable(),
});

export const bookingDraftStateSchema = z.strictObject({
  workflowState: bookingWorkflowStateSchema,
  fieldState: bookingDraftFieldStateSchema,
  authorityState: bookingDraftAuthorityStateSchema,
  reviewState: bookingDraftReviewStateSchema,
  confirmationState: bookingConfirmationStateSchema,
  lifecycleState: bookingDraftLifecycleStateSchema.default(createEmptyBookingDraftLifecycleState()),
  correctionState: bookingCorrectionStateSchema.default({
    version: BOOKING_CORRECTION_STATE_VERSION,
    addressCandidate: null,
    lastNormalizedTurnId: null,
    lastFingerprint: null,
    applied: [],
    staleFields: [],
  }),
}).superRefine((state, context) => {
  if (state.workflowState.flowVersion !== BOOKING_FLOW_VERSION) {
    context.addIssue({ code: "custom", path: ["workflowState", "flowVersion"], message: "The booking workflow version is unsupported." });
  }
});

export const bookingDraftRecordSchema = z.strictObject({
  draftId: UUID,
  conversationId: UUID,
  workflowId: UUID,
  workflowType: z.literal(BOOKING_DRAFT_WORKFLOW_TYPE),
  status: DRAFT_STATUS,
  draftSchemaVersion: z.literal(BOOKING_DRAFT_SCHEMA_VERSION),
  workflowVersion: VERSION,
  draftVersion: z.number().int().positive(),
  fieldState: bookingDraftFieldStateSchema,
  authorityState: bookingDraftAuthorityStateSchema,
  reviewState: bookingDraftReviewStateSchema,
  confirmationState: bookingConfirmationStateSchema,
  lifecycleState: bookingDraftLifecycleStateSchema.default(createEmptyBookingDraftLifecycleState()),
  correctionState: bookingCorrectionStateSchema,
  workflowState: bookingWorkflowStateSchema,
  lastNormalizedTurnId: UUID.nullable(),
  lastExtractionVersion: VERSION.nullable(),
  requiredFieldEvaluationVersion: z.number().int().positive().nullable(),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
  lastActivityAt: isoTimestamp,
  expiresAt: isoTimestamp,
  completedAt: isoTimestamp.nullable(),
  cancelledAt: isoTimestamp.nullable(),
  restartedFromDraftId: UUID.nullable().default(null),
}).superRefine((record, context) => {
  if (record.conversationId !== record.workflowState.conversationId) {
    context.addIssue({ code: "custom", path: ["conversationId"], message: "Draft and workflow conversation IDs must match." });
  }
  if (record.workflowId !== record.workflowState.workflowId) {
    context.addIssue({ code: "custom", path: ["workflowId"], message: "Draft and workflow IDs must match." });
  }
  if (record.workflowVersion !== record.workflowState.flowVersion) {
    context.addIssue({ code: "custom", path: ["workflowVersion"], message: "Draft and workflow versions must match." });
  }
  if (record.workflowVersion !== BOOKING_FLOW_VERSION) {
    context.addIssue({ code: "custom", path: ["workflowVersion"], message: "The booking workflow version is unsupported." });
  }
  const expectedStatus = record.workflowState.status === "completed"
    ? "completed"
    : record.workflowState.status === "cancelled" ? "cancelled" : "active";
  if (record.status !== expectedStatus && !["paused", "expired"].includes(record.status)) {
    context.addIssue({ code: "custom", path: ["status"], message: "Draft status does not match workflow state." });
  }
  if (["paused", "expired"].includes(record.status) && ["completed", "cancelled"].includes(record.workflowState.status)) {
    context.addIssue({ code: "custom", path: ["status"], message: "Terminal booking workflows cannot be paused or expired." });
  }
  if (record.status === "completed" && !record.completedAt) {
    context.addIssue({ code: "custom", path: ["completedAt"], message: "Completed drafts require completedAt." });
  }
  if (record.status !== "completed" && record.completedAt) {
    context.addIssue({ code: "custom", path: ["completedAt"], message: "Only completed drafts may have completedAt." });
  }
  if (record.status === "cancelled" && !record.cancelledAt) {
    context.addIssue({ code: "custom", path: ["cancelledAt"], message: "Cancelled drafts require cancelledAt." });
  }
  if (record.status !== "cancelled" && record.cancelledAt) {
    context.addIssue({ code: "custom", path: ["cancelledAt"], message: "Only cancelled drafts may have cancelledAt." });
  }
  if (new Date(record.updatedAt) < new Date(record.createdAt)) {
    context.addIssue({ code: "custom", path: ["updatedAt"], message: "updatedAt cannot precede createdAt." });
  }
  if (new Date(record.lastActivityAt) < new Date(record.createdAt)) {
    context.addIssue({ code: "custom", path: ["lastActivityAt"], message: "lastActivityAt cannot precede createdAt." });
  }
  if (new Date(record.expiresAt) <= new Date(record.lastActivityAt) && ["active", "paused"].includes(record.status)) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "Resumable drafts must expire after their last activity." });
  }
  if (record.restartedFromDraftId === record.draftId) {
    context.addIssue({ code: "custom", path: ["restartedFromDraftId"], message: "A draft cannot restart itself." });
  }
  if (record.lifecycleState.version !== BOOKING_DRAFT_LIFECYCLE_VERSION) {
    context.addIssue({ code: "custom", path: ["lifecycleState", "version"], message: "The booking draft lifecycle version is unsupported." });
  }
});

function assertSafeDraftValue(value, seen = new Set(), depth = 0) {
  if (depth > 20) throw new TypeError("Booking draft state is too deeply nested.");
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Booking draft state must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeDraftValue(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Booking draft state must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved booking draft state key.");
    assertSafeDraftValue(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function deriveBookingDraftStatus(workflowState) {
  const status = bookingWorkflowStateSchema.parse(workflowState).status;
  return status === "completed" ? "completed" : status === "cancelled" ? "cancelled" : "active";
}

export function buildBookingDraftState(workflowState, { correctionState, lifecycleState } = {}) {
  const parsed = bookingWorkflowStateSchema.parse(workflowState);
  return bookingDraftStateSchema.parse({
    workflowState: parsed,
    fieldState: {
      device: parsed.device,
      issues: parsed.issues,
      service: parsed.service,
      contact: parsed.contact,
      schedule: parsed.schedule,
    },
    authorityState: {
      deviceResolution: parsed.device.selectedDevice ? "resolved" : parsed.device.candidateDevices.length > 0 ? "candidate" : "missing",
      issueResolution: parsed.issues.selectedIssueIds.length > 0 && parsed.issues.confirmed ? "resolved" : "missing",
      estimate: parsed.estimate,
      serviceArea: parsed.service.serviceArea,
    },
    reviewState: {
      current: parsed.review,
      reviewVersion: parsed.review?.reviewVersion ?? null,
    },
    confirmationState: parsed.confirmation,
    lifecycleState: lifecycleState || createEmptyBookingDraftLifecycleState(),
    correctionState: correctionState || {
      version: BOOKING_CORRECTION_STATE_VERSION,
      addressCandidate: null,
      lastNormalizedTurnId: null,
      lastFingerprint: null,
      applied: [],
      staleFields: [],
    },
  });
}

export function serializeBookingDraftState(value, { maxBytes = BOOKING_DRAFT_MAX_STATE_BYTES } = {}) {
  assertSafeDraftValue(value);
  const parsed = bookingDraftStateSchema.parse(value);
  const serialized = JSON.stringify(parsed);
  if (new TextEncoder().encode(serialized).byteLength > maxBytes) throw new RangeError("Booking draft state exceeds the configured size limit.");
  return serialized;
}

export function validateBookingDraftState(value) {
  assertSafeDraftValue(value);
  return bookingDraftStateSchema.parse(value);
}

export function validateBookingDraftRecord(value) {
  assertSafeDraftValue(value);
  return bookingDraftRecordSchema.parse(value);
}

export { BOOKING_FLOW_VERSION };
