import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { REQUIRED_FIELD_NAMES, REQUIRED_FIELD_SYSTEM_ACTIONS, requiredFieldResultSchema } from "./requiredField.js";

export const BOOKING_DRAFT_LIFECYCLE_VERSION = "booking-draft-lifecycle-v1";
export const BOOKING_DRAFT_LIFECYCLE_ACTIONS = Object.freeze(["pause", "resume", "cancel", "restart"]);
export const BOOKING_DRAFT_LIFECYCLE_EVENTS = Object.freeze(["pause", "resume", "cancel", "restart", "expire"]);
export const BOOKING_DRAFT_LIFECYCLE_STATUSES = Object.freeze(["active", "paused", "expired", "completed", "cancelled"]);

const UUID = z.string().uuid();
const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const statusSchema = z.enum(BOOKING_DRAFT_LIFECYCLE_STATUSES);
const eventSchema = z.enum(BOOKING_DRAFT_LIFECYCLE_EVENTS);
const customerFieldSchema = z.enum(REQUIRED_FIELD_NAMES).nullable();
const systemActionSchema = z.enum(REQUIRED_FIELD_SYSTEM_ACTIONS);

export const BOOKING_DRAFT_LIFECYCLE_TRANSITIONS = Object.freeze({
  active: Object.freeze({ pause: "paused", cancel: "cancelled" }),
  paused: Object.freeze({ resume: "active", cancel: "cancelled" }),
  expired: Object.freeze({ restart: "active" }),
  completed: Object.freeze({}),
  cancelled: Object.freeze({ restart: "active" }),
});

export const bookingDraftLifecycleCommandSchema = z.strictObject({
  conversationId: UUID,
  draftId: UUID,
  expectedDraftVersion: z.number().int().positive(),
  normalizedTurnId: UUID,
  action: z.enum(BOOKING_DRAFT_LIFECYCLE_ACTIONS),
  now: isoTimestamp,
});

export const bookingDraftLifecycleEventSchema = z.strictObject({
  commandFingerprint: FINGERPRINT.nullable(),
  normalizedTurnId: UUID.nullable(),
  action: eventSchema,
  statusBefore: statusSchema,
  statusAfter: statusSchema,
  appliedAt: isoTimestamp,
  replacementDraftId: UUID.nullable(),
});

export const bookingDraftLifecycleResultSchema = z.strictObject({
  action: z.enum(BOOKING_DRAFT_LIFECYCLE_ACTIONS),
  previousStatus: statusSchema,
  currentStatus: statusSchema,
  previousDraftId: UUID,
  currentDraftId: UUID,
  previousDraftVersion: z.number().int().positive(),
  currentDraftVersion: z.number().int().positive(),
  changed: z.boolean(),
  duplicate: z.boolean(),
  createdNewDraft: z.boolean(),
  lifecycleStatus: statusSchema,
  nextCustomerField: customerFieldSchema,
  nextSystemAction: systemActionSchema,
  requiredFieldEvaluation: requiredFieldResultSchema.optional(),
});

export const bookingDraftLifecycleStateSchema = z.strictObject({
  version: z.literal(BOOKING_DRAFT_LIFECYCLE_VERSION),
  lastAction: eventSchema.nullable(),
  lastNormalizedTurnId: UUID.nullable(),
  lastActionAt: isoTimestamp.nullable(),
  supersededByDraftId: UUID.nullable(),
  applied: z.array(bookingDraftLifecycleEventSchema).max(32),
});

export function createEmptyBookingDraftLifecycleState() {
  return {
    version: BOOKING_DRAFT_LIFECYCLE_VERSION,
    lastAction: null,
    lastNormalizedTurnId: null,
    lastActionAt: null,
    supersededByDraftId: null,
    applied: [],
  };
}

export function appendBookingDraftLifecycleEvent(state, event) {
  const current = bookingDraftLifecycleStateSchema.parse(state || createEmptyBookingDraftLifecycleState());
  const nextEvent = bookingDraftLifecycleEventSchema.parse(event);
  return bookingDraftLifecycleStateSchema.parse({
    ...current,
    lastAction: nextEvent.action,
    lastNormalizedTurnId: nextEvent.normalizedTurnId,
    lastActionAt: nextEvent.appliedAt,
    supersededByDraftId: nextEvent.replacementDraftId || current.supersededByDraftId,
    applied: [...current.applied, nextEvent].slice(-32),
  });
}

export function lifecycleTargetFor(status, action) {
  return BOOKING_DRAFT_LIFECYCLE_TRANSITIONS[status]?.[action] || null;
}

export function validateBookingDraftLifecycleStatus(value) {
  return statusSchema.parse(value);
}
