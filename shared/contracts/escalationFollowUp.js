import { z } from "zod";
import { supportedCustomerLocaleSchema } from "./customerLanguage.js";
import { ESCALATION_TICKET_STATUSES } from "./escalationTicket.js";
import {
  ticketDeduplicationResultSchema,
} from "./ticketDeduplication.js";

export const ESCALATION_FOLLOW_UP_VERSION = "escalation-follow-up-v1";
export const ESCALATION_FOLLOW_UP_ACTIONS = Object.freeze([
  "pending_follow_up",
  "answer_delivery_in_progress",
  "no_follow_up",
]);
export const ESCALATION_FOLLOW_UP_RESPONSE_KEYS = Object.freeze([
  "ESCALATION_PENDING_PROCESSING",
  "ESCALATION_PENDING_ADMIN",
  "ESCALATION_ANSWER_PROCESSING",
  "ESCALATION_ANSWER_DELIVERY_PENDING",
]);
export const ESCALATION_FOLLOW_UP_ACTIVE_STATES = Object.freeze([
  "pending",
  "notified",
  "answered",
  "delivery_pending",
]);
export const ESCALATION_FOLLOW_UP_ERROR_CODES = Object.freeze([
  "ESCALATION_FOLLOW_UP_INPUT_INVALID",
  "ESCALATION_FOLLOW_UP_TICKET_NOT_FOUND",
  "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH",
  "ESCALATION_FOLLOW_UP_STATE_UNSUPPORTED",
  "ESCALATION_FOLLOW_UP_RESPONSE_INVALID",
  "ESCALATION_FOLLOW_UP_PERSISTENCE_FAILED",
]);

const UUID = z.string().uuid();
const TICKET_STATUS = z.enum(ESCALATION_TICKET_STATUSES);
const ACTIVE_STATUS = z.enum(ESCALATION_FOLLOW_UP_ACTIVE_STATES);
const RESPONSE_KEY = z.enum(ESCALATION_FOLLOW_UP_RESPONSE_KEYS);
const ACTION = z.enum(ESCALATION_FOLLOW_UP_ACTIONS);

export const escalationFollowUpDirectiveSchema = z.strictObject({
  action: ACTION,
  ticketId: UUID,
  conversationId: UUID,
  ticketState: ACTIVE_STATUS,
  stateVersion: z.number().int().positive(),
  responseKey: RESPONSE_KEY,
  locale: supportedCustomerLocaleSchema,
  schemaVersion: z.literal(ESCALATION_FOLLOW_UP_VERSION),
}).superRefine((directive, context) => {
  const expected = {
    pending: { action: "pending_follow_up", responseKey: "ESCALATION_PENDING_PROCESSING" },
    notified: { action: "pending_follow_up", responseKey: "ESCALATION_PENDING_ADMIN" },
    answered: { action: "answer_delivery_in_progress", responseKey: "ESCALATION_ANSWER_PROCESSING" },
    delivery_pending: { action: "answer_delivery_in_progress", responseKey: "ESCALATION_ANSWER_DELIVERY_PENDING" },
  }[directive.ticketState];
  if (!expected || directive.action !== expected.action || directive.responseKey !== expected.responseKey) {
    context.addIssue({ code: "custom", path: ["responseKey"], message: "The follow-up response does not match the server-owned ticket state." });
  }
});

export const escalationFollowUpInputSchema = z.strictObject({
  conversationId: UUID,
  sourceTurnId: UUID,
  locale: supportedCustomerLocaleSchema,
  deduplicationResult: ticketDeduplicationResultSchema,
});

export const escalationFollowUpTicketProjectionSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  status: TICKET_STATUS,
  stateVersion: z.number().int().positive(),
});

export const escalationFollowUpResultSchema = z.strictObject({
  followUpVersion: z.literal(ESCALATION_FOLLOW_UP_VERSION),
  matchedExistingTicket: z.boolean(),
  action: ACTION,
  ticket: escalationFollowUpTicketProjectionSchema.nullable(),
  directive: escalationFollowUpDirectiveSchema.nullable(),
  nextStep: z.enum(["complete_current_run", "continue_workflow", "safe_failure"]),
  errorCode: z.enum(ESCALATION_FOLLOW_UP_ERROR_CODES).nullable(),
});

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 10) throw new TypeError("Escalation follow-up input is too deeply nested.");
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Escalation follow-up input must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Escalation follow-up input must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved escalation follow-up key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function validateEscalationFollowUpInput(value) {
  assertSafeData(value);
  return escalationFollowUpInputSchema.parse(value);
}

export function validateEscalationFollowUpDirective(value) {
  assertSafeData(value);
  return escalationFollowUpDirectiveSchema.parse(value);
}

export function validateEscalationFollowUpResult(value) {
  assertSafeData(value);
  return escalationFollowUpResultSchema.parse(value);
}

export function createEscalationFollowUpDirective({ conversationId, ticketId, ticketState, stateVersion, locale } = {}) {
  const response = {
    pending: { action: "pending_follow_up", responseKey: "ESCALATION_PENDING_PROCESSING" },
    notified: { action: "pending_follow_up", responseKey: "ESCALATION_PENDING_ADMIN" },
    answered: { action: "answer_delivery_in_progress", responseKey: "ESCALATION_ANSWER_PROCESSING" },
    delivery_pending: { action: "answer_delivery_in_progress", responseKey: "ESCALATION_ANSWER_DELIVERY_PENDING" },
  }[ticketState];
  if (!response) throw new TypeError("The ticket state does not have a pending follow-up directive.");
  return Object.freeze(escalationFollowUpDirectiveSchema.parse({
    ...response,
    ticketId,
    conversationId,
    ticketState,
    stateVersion,
    locale,
    schemaVersion: ESCALATION_FOLLOW_UP_VERSION,
  }));
}
