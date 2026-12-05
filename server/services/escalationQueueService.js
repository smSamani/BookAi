import { createHash } from "node:crypto";
import {
  ESCALATION_QUEUE_AGE_BUCKETS,
  ESCALATION_QUEUE_PROJECTION_VERSION,
  escalationQueueResponseSchema,
  validateEscalationQueueRequest,
} from "../../shared/contracts/escalationQueue.js";

const CURSOR_VERSION = 1;
const CURSOR_PATTERN = /^[A-Za-z0-9_-]+$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/u;

export class EscalationQueueInputError extends TypeError {
  constructor(message = "The escalation queue request is invalid.") {
    super(message);
    this.name = "EscalationQueueInputError";
    this.code = "escalation_queue_input_invalid";
  }
}

function nowFromClock(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new EscalationQueueInputError("The queue clock returned an invalid time.");
  return date;
}

function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
}

function queryFingerprint(request) {
  const normalized = {
    categories: [...request.categories].sort(),
    createdFrom: request.createdFrom,
    createdTo: request.createdTo,
    deliveryState: request.deliveryState,
    hasAnswer: request.hasAnswer,
    locale: request.locale,
    sort: request.sort,
    statuses: [...request.statuses].sort(),
  };
  return createHash("sha256").update(stableJson(normalized), "utf8").digest("hex");
}

function cursorIntegrity(payload) {
  return createHash("sha256").update(stableJson({
    createdAt: payload.createdAt,
    q: payload.q,
    ticketId: payload.ticketId,
    v: payload.v,
  }), "utf8").digest("hex");
}

function encodeCursor({ request, item }) {
  const payload = {
    v: CURSOR_VERSION,
    q: queryFingerprint(request),
    createdAt: item.createdAt,
    ticketId: item.ticketId,
  };
  return Buffer.from(JSON.stringify({ ...payload, m: cursorIntegrity(payload) }), "utf8").toString("base64url");
}

function decodeCursor(value, request) {
  if (value === null) return null;
  if (typeof value !== "string" || !CURSOR_PATTERN.test(value) || value.length > 2_048) {
    throw new EscalationQueueInputError("The escalation queue cursor is invalid.");
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw new EscalationQueueInputError("The escalation queue cursor is invalid.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
    || Object.keys(payload).sort().join(",") !== "createdAt,m,q,ticketId,v"
    || payload.v !== CURSOR_VERSION
    || payload.q !== queryFingerprint(request)
    || typeof payload.m !== "string"
    || !FINGERPRINT_PATTERN.test(payload.m)
    || typeof payload.createdAt !== "string"
    || !Number.isFinite(new Date(payload.createdAt).getTime())
    || typeof payload.ticketId !== "string"
    || !UUID_PATTERN.test(payload.ticketId)
    || payload.m !== cursorIntegrity(payload)) {
    throw new EscalationQueueInputError("The escalation queue cursor is invalid or does not match the request filters.");
  }
  if (!FINGERPRINT_PATTERN.test(payload.q)) throw new EscalationQueueInputError("The escalation queue cursor is invalid.");
  return Object.freeze({ createdAt: new Date(payload.createdAt).toISOString(), ticketId: payload.ticketId.toLowerCase() });
}

function ageBucket(createdAt, now) {
  const ageMs = Math.max(0, now.getTime() - new Date(createdAt).getTime());
  if (ageMs < 60 * 60 * 1_000) return ESCALATION_QUEUE_AGE_BUCKETS[0];
  if (ageMs < 4 * 60 * 60 * 1_000) return ESCALATION_QUEUE_AGE_BUCKETS[1];
  if (ageMs < 24 * 60 * 60 * 1_000) return ESCALATION_QUEUE_AGE_BUCKETS[2];
  return ESCALATION_QUEUE_AGE_BUCKETS[3];
}

function projectItem(row, now) {
  const expiresAt = row.expiresAt || null;
  const status = row.status;
  return {
    ticketId: row.ticketId,
    conversationId: row.conversationId,
    category: row.category,
    status,
    locale: row.locale || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    expiresAt,
    notification: {
      initialSent: Boolean(row.initialSent),
      initialSentAt: row.initialSentAt || null,
      reminderCount: Number(row.reminderCount || 0),
      lastReminderAt: row.lastReminderAt || null,
    },
    answer: {
      present: Boolean(row.answerPresent),
      answeredAt: row.answerAt || null,
    },
    delivery: {
      state: row.deliveryState,
      completedAt: row.completedAt || null,
    },
    timing: {
      ageBucket: ageBucket(row.createdAt, now),
      expired: status === "expired",
    },
  };
}

export function createEscalationQueueService({ repository, clock = () => new Date() } = {}) {
  if (!repository || typeof repository.listQueue !== "function") throw new TypeError("An escalation queue repository is required.");

  return Object.freeze({
    async list(input = {}) {
      let request;
      try {
        request = validateEscalationQueueRequest(input);
      } catch {
        throw new EscalationQueueInputError();
      }
      const now = nowFromClock(clock);
      const cursor = decodeCursor(request.cursor, request);
      const result = await repository.listQueue({
        ...request,
        cursor,
      });
      if (!result || !Array.isArray(result.items) || typeof result.hasMore !== "boolean") {
        throw new EscalationQueueInputError("The escalation queue repository returned an invalid result.");
      }
      const items = result.items.map((row) => escalationQueueResponseSchema.shape.items.element.parse(projectItem(row, now)));
      const nextCursor = result.hasMore && items.length > 0 ? encodeCursor({ request, item: items.at(-1) }) : null;
      return escalationQueueResponseSchema.parse({
        projectionVersion: ESCALATION_QUEUE_PROJECTION_VERSION,
        items,
        nextCursor,
        hasMore: Boolean(result.hasMore),
      });
    },
  });
}

export { decodeCursor, encodeCursor, queryFingerprint };
