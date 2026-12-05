import { z } from "zod";
import { isoTimestamp } from "./common.js";

export const ESCALATION_TICKET_SCHEMA_VERSION = "escalation-ticket-v1";
export const ESCALATION_STATE_MACHINE_VERSION = "escalation-state-machine-v1";
export const ESCALATION_TICKET_CATEGORIES = Object.freeze(["unknown", "human_help", "unsupported"]);
export const ESCALATION_TICKET_STATUSES = Object.freeze([
  "pending",
  "notified",
  "answered",
  "delivery_pending",
  "completed",
  "cancelled",
  "expired",
  "failed",
]);
export const ESCALATION_TICKET_DEDUPLICABLE_STATUSES = Object.freeze([
  "pending",
  "notified",
  "answered",
  "delivery_pending",
]);
export const ESCALATION_TICKET_ACTIONS = Object.freeze([
  "mark_notified",
  "accept_answer",
  "begin_delivery",
  "complete_delivery",
  "mark_failed",
  "retry_delivery",
  "cancel",
  "expire",
]);
export const ESCALATION_TICKET_TERMINAL_STATUSES = Object.freeze(["completed", "cancelled", "expired"]);

const UUID = z.string().uuid();
const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const POSITIVE_VERSION = z.number().int().positive();
const nullableUuid = UUID.nullable().optional().default(null);
const nullableTimestamp = isoTimestamp.nullable().default(null);

export const ESCALATION_TICKET_TRANSITIONS = Object.freeze({
  pending: Object.freeze({
    mark_notified: "notified",
    cancel: "cancelled",
    expire: "expired",
  }),
  notified: Object.freeze({
    accept_answer: "answered",
    cancel: "cancelled",
    expire: "expired",
  }),
  answered: Object.freeze({
    begin_delivery: "delivery_pending",
    cancel: "cancelled",
  }),
  delivery_pending: Object.freeze({
    complete_delivery: "completed",
    mark_failed: "failed",
  }),
  failed: Object.freeze({
    retry_delivery: "delivery_pending",
  }),
  completed: Object.freeze({}),
  cancelled: Object.freeze({}),
  expired: Object.freeze({}),
});

export const escalationSafeContextSchema = z.strictObject({
  intent: z.enum(["unknown", "human_help", "repair_guidance", "unsupported"]).nullable().optional().default(null),
  conversationWorkflowType: z.enum(["booking", "status", "repair_guidance"]).nullable().optional().default(null),
  language: z.enum(["en", "tr"]).nullable().optional().default(null),
});

export const escalationTicketSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  sourceTurnId: UUID,
  sourceWorkflowId: nullableUuid,
  sourceRunId: nullableUuid,
  category: z.enum(ESCALATION_TICKET_CATEGORIES),
  status: z.enum(ESCALATION_TICKET_STATUSES),
  schemaVersion: z.literal(ESCALATION_TICKET_SCHEMA_VERSION),
  stateMachineVersion: z.literal(ESCALATION_STATE_MACHINE_VERSION),
  stateVersion: POSITIVE_VERSION,
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
  notifiedAt: nullableTimestamp,
  answeredAt: nullableTimestamp,
  completedAt: nullableTimestamp,
  cancelledAt: nullableTimestamp,
  expiredAt: nullableTimestamp,
  failedAt: nullableTimestamp,
  expiresAt: nullableTimestamp,
  questionFingerprint: FINGERPRINT,
  safeContext: escalationSafeContextSchema,
}).superRefine((ticket, context) => {
  if (new Date(ticket.updatedAt) < new Date(ticket.createdAt)) {
    context.addIssue({ code: "custom", path: ["updatedAt"], message: "updatedAt cannot precede createdAt." });
  }
  const timestampByStatus = {
    notified: ticket.notifiedAt,
    answered: ticket.answeredAt,
    delivery_pending: ticket.answeredAt,
    completed: ticket.completedAt,
    cancelled: ticket.cancelledAt,
    expired: ticket.expiredAt,
    failed: ticket.failedAt,
  };
  const requiredTimestamp = timestampByStatus[ticket.status];
  if (ticket.status !== "pending" && !requiredTimestamp) {
    context.addIssue({ code: "custom", path: ["status"], message: "The current status requires its lifecycle timestamp." });
  }
  for (const [field, value] of Object.entries({
    notifiedAt: ticket.notifiedAt,
    answeredAt: ticket.answeredAt,
    completedAt: ticket.completedAt,
    cancelledAt: ticket.cancelledAt,
    expiredAt: ticket.expiredAt,
    failedAt: ticket.failedAt,
  })) {
    if (value && new Date(value) < new Date(ticket.createdAt)) {
      context.addIssue({ code: "custom", path: [field], message: `${field} cannot precede createdAt.` });
    }
  }
});

export const createEscalationTicketCommandSchema = z.strictObject({
  conversationId: UUID,
  sourceTurnId: UUID,
  sourceWorkflowId: nullableUuid,
  sourceRunId: nullableUuid,
  category: z.enum(ESCALATION_TICKET_CATEGORIES),
  normalizedQuestionFingerprint: FINGERPRINT,
  createOperationId: UUID,
  safeContext: escalationSafeContextSchema.default({}),
  createdAt: isoTimestamp,
});

export const transitionEscalationTicketCommandSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  expectedStateVersion: POSITIVE_VERSION,
  action: z.enum(ESCALATION_TICKET_ACTIONS),
  operationId: UUID,
  requestedAt: isoTimestamp,
});

export const escalationTicketCreateResultSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  status: z.literal("pending"),
  stateVersion: z.literal(1),
  createdAt: isoTimestamp,
  duplicate: z.boolean(),
});

export const escalationTicketDeduplicationResultSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  status: z.enum(ESCALATION_TICKET_STATUSES),
  stateVersion: POSITIVE_VERSION,
  createdAt: isoTimestamp,
  duplicate: z.boolean(),
});

export const escalationTicketTransitionResultSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  action: z.enum(ESCALATION_TICKET_ACTIONS),
  previousStatus: z.enum(ESCALATION_TICKET_STATUSES),
  currentStatus: z.enum(ESCALATION_TICKET_STATUSES),
  previousStateVersion: POSITIVE_VERSION,
  currentStateVersion: POSITIVE_VERSION,
  changed: z.boolean(),
  duplicate: z.boolean(),
  occurredAt: isoTimestamp,
});

export const escalationTicketEventSchema = z.strictObject({
  eventId: UUID,
  ticketId: UUID,
  conversationId: UUID,
  operationId: UUID,
  eventType: z.enum(["created", "transitioned"]),
  action: z.enum(ESCALATION_TICKET_ACTIONS).nullable(),
  previousStatus: z.enum(ESCALATION_TICKET_STATUSES).nullable(),
  currentStatus: z.enum(ESCALATION_TICKET_STATUSES),
  stateVersion: POSITIVE_VERSION,
  occurredAt: isoTimestamp,
});

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 8) throw new TypeError("Escalation data is too deeply nested.");
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Escalation data must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Escalation data must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved escalation data key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function validateEscalationSafeContext(value) {
  assertSafeData(value);
  const parsed = escalationSafeContextSchema.parse(value);
  if (new TextEncoder().encode(JSON.stringify(parsed)).byteLength > 2048) throw new RangeError("Escalation safe context is too large.");
  return parsed;
}

export function validateEscalationTicket(value) {
  assertSafeData(value);
  return escalationTicketSchema.parse(value);
}

export function validateCreateEscalationTicketCommand(value) {
  assertSafeData(value);
  return createEscalationTicketCommandSchema.parse(value);
}

export function validateTransitionEscalationTicketCommand(value) {
  assertSafeData(value);
  return transitionEscalationTicketCommandSchema.parse(value);
}

export function escalationTransitionTarget(status, action) {
  return ESCALATION_TICKET_TRANSITIONS[status]?.[action] || null;
}

export function isEscalationTicketTerminal(status) {
  return ESCALATION_TICKET_TERMINAL_STATUSES.includes(status);
}
