import { z } from "zod";
import {
  ESCALATION_TICKET_STATUSES,
} from "./escalationTicket.js";
import {
  unknownAnswerEscalationRequestSchema,
  unknownAnswerPolicyResultSchema,
} from "./unknownAnswerPolicy.js";

export const TICKET_DEDUPLICATION_VERSION = "ticket-deduplication-v1";
export const TICKET_QUESTION_FINGERPRINT_VERSION = "ticket-question-fingerprint-v1";

const FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);
const NEXT_STEP = z.enum([
  "complete_current_run",
  "continue_workflow",
  "request_clarification",
  "safe_deny",
  "safe_failure",
]);

export const ticketDeduplicationRequestSchema = unknownAnswerEscalationRequestSchema.extend({
  normalizedQuestionFingerprint: FINGERPRINT,
});

export const ticketDeduplicationResultSchema = z.strictObject({
  deduplicationVersion: z.literal(TICKET_DEDUPLICATION_VERSION),
  policy: unknownAnswerPolicyResultSchema,
  created: z.boolean(),
  deduplicated: z.boolean(),
  ticket: z.strictObject({
    ticketId: z.string().uuid(),
    status: z.enum(ESCALATION_TICKET_STATUSES),
    stateVersion: z.number().int().positive(),
    duplicate: z.boolean(),
  }).nullable(),
  nextStep: NEXT_STEP,
  errorCode: z.literal("UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED").nullable(),
});

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 8) throw new TypeError("Ticket deduplication input is too deeply nested.");
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Ticket deduplication input must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Ticket deduplication input must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved ticket deduplication key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function normalizeTicketQuestionText(value, { language = null } = {}) {
  if (typeof value !== "string") throw new TypeError("The ticket question must be text.");
  const normalized = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/gu, " ")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .toLocaleLowerCase(language === "tr" ? "tr-TR" : "en-US");
  if (!normalized) throw new TypeError("The ticket question cannot be empty after normalization.");
  if (new TextEncoder().encode(normalized).byteLength > 4096) throw new RangeError("The normalized ticket question is too large.");
  return normalized;
}

export function validateTicketDeduplicationRequest(value) {
  assertSafeData(value);
  return ticketDeduplicationRequestSchema.parse(value);
}

export function validateTicketDeduplicationResult(value) {
  assertSafeData(value);
  return ticketDeduplicationResultSchema.parse(value);
}
