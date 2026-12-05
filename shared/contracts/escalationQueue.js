import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { ESCALATION_TICKET_CATEGORIES, ESCALATION_TICKET_STATUSES } from "./escalationTicket.js";

export const ESCALATION_QUEUE_PROJECTION_VERSION = "escalation-queue-v1";
export const ESCALATION_QUEUE_DEFAULT_STATUSES = Object.freeze([
  "pending",
  "notified",
  "answered",
  "delivery_pending",
  "failed",
]);
export const ESCALATION_QUEUE_MAX_PAGE_SIZE = 100;
export const ESCALATION_QUEUE_MAX_CURSOR_CHARS = 2_048;
export const ESCALATION_QUEUE_SORTS = Object.freeze(["oldest_first", "newest_first"]);
export const ESCALATION_QUEUE_DELIVERY_STATES = Object.freeze(["not_started", "pending", "sent", "failed"]);
export const ESCALATION_QUEUE_AGE_BUCKETS = Object.freeze(["under_1h", "1_to_4h", "4_to_24h", "over_24h"]);

const UUID = z.string().uuid();
const nullableTimestamp = isoTimestamp.nullable().default(null);
const locale = z.enum(["en", "tr"]);

export const escalationQueueRequestSchema = z.strictObject({
  limit: z.number().int().min(1).max(ESCALATION_QUEUE_MAX_PAGE_SIZE).default(25),
  cursor: z.string().trim().min(1).max(ESCALATION_QUEUE_MAX_CURSOR_CHARS).nullable().default(null),
  statuses: z.array(z.enum(ESCALATION_TICKET_STATUSES)).max(ESCALATION_TICKET_STATUSES.length).default([...ESCALATION_QUEUE_DEFAULT_STATUSES]),
  categories: z.array(z.enum(ESCALATION_TICKET_CATEGORIES)).max(ESCALATION_TICKET_CATEGORIES.length).default([]),
  locale: locale.nullable().default(null),
  createdFrom: nullableTimestamp,
  createdTo: nullableTimestamp,
  hasAnswer: z.boolean().nullable().default(null),
  deliveryState: z.enum(ESCALATION_QUEUE_DELIVERY_STATES).nullable().default(null),
  sort: z.enum(ESCALATION_QUEUE_SORTS).default("oldest_first"),
}).superRefine((request, context) => {
  if (request.createdFrom && request.createdTo && new Date(request.createdFrom) >= new Date(request.createdTo)) {
    context.addIssue({ code: "custom", path: ["createdTo"], message: "createdTo must be after createdFrom." });
  }
});

export const escalationQueueItemSchema = z.strictObject({
  ticketId: UUID,
  conversationId: UUID,
  category: z.enum(ESCALATION_TICKET_CATEGORIES),
  status: z.enum(ESCALATION_TICKET_STATUSES),
  locale: locale.nullable(),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
  expiresAt: nullableTimestamp,
  notification: z.strictObject({
    initialSent: z.boolean(),
    initialSentAt: nullableTimestamp,
    reminderCount: z.number().int().min(0).max(10),
    lastReminderAt: nullableTimestamp,
  }),
  answer: z.strictObject({
    present: z.boolean(),
    answeredAt: nullableTimestamp,
  }),
  delivery: z.strictObject({
    state: z.enum(ESCALATION_QUEUE_DELIVERY_STATES),
    completedAt: nullableTimestamp,
  }),
  timing: z.strictObject({
    ageBucket: z.enum(ESCALATION_QUEUE_AGE_BUCKETS),
    expired: z.boolean(),
  }),
});

export const escalationQueueSummarySchema = z.strictObject({
  total: z.number().int().nonnegative(),
  byStatus: z.record(z.enum(ESCALATION_TICKET_STATUSES), z.number().int().nonnegative()),
}).optional();

export const escalationQueueResponseSchema = z.strictObject({
  projectionVersion: z.literal(ESCALATION_QUEUE_PROJECTION_VERSION),
  items: z.array(escalationQueueItemSchema).max(ESCALATION_QUEUE_MAX_PAGE_SIZE),
  nextCursor: z.string().min(1).max(ESCALATION_QUEUE_MAX_CURSOR_CHARS).nullable(),
  hasMore: z.boolean(),
  summary: escalationQueueSummarySchema,
});

const QUERY_KEYS = new Set([
  "limit",
  "cursor",
  "status",
  "category",
  "locale",
  "createdFrom",
  "createdTo",
  "hasAnswer",
  "deliveryState",
  "sort",
]);

function queryValues(searchParams, name) {
  return searchParams.getAll(name).flatMap((value) => String(value).split(",").map((entry) => entry.trim()));
}

function querySingle(searchParams, name) {
  const values = searchParams.getAll(name);
  return values.length <= 1 ? values[0] : values;
}

function invalidQuery(field, message) {
  return {
    success: false,
    error: { issues: [{ path: [field], message }] },
  };
}

export function safeParseEscalationQueueSearchParams(searchParams) {
  if (!searchParams || typeof searchParams.getAll !== "function" || typeof searchParams.keys !== "function") {
    return invalidQuery("request", "Query parameters are invalid.");
  }
  for (const key of searchParams.keys()) {
    if (!QUERY_KEYS.has(key)) return invalidQuery(key, "Unrecognized query parameter.");
  }

  const limitValue = querySingle(searchParams, "limit");
  const raw = {
    ...(limitValue === undefined ? {} : { limit: /^\d+$/u.test(String(limitValue)) ? Number(limitValue) : limitValue }),
    ...(searchParams.has("cursor") ? { cursor: querySingle(searchParams, "cursor") } : {}),
    ...(searchParams.has("status") ? { statuses: queryValues(searchParams, "status") } : {}),
    ...(searchParams.has("category") ? { categories: queryValues(searchParams, "category") } : {}),
    ...(searchParams.has("locale") ? { locale: querySingle(searchParams, "locale") } : {}),
    ...(searchParams.has("createdFrom") ? { createdFrom: querySingle(searchParams, "createdFrom") } : {}),
    ...(searchParams.has("createdTo") ? { createdTo: querySingle(searchParams, "createdTo") } : {}),
    ...(searchParams.has("hasAnswer") ? { hasAnswer: querySingle(searchParams, "hasAnswer") === "true" ? true : querySingle(searchParams, "hasAnswer") === "false" ? false : querySingle(searchParams, "hasAnswer") } : {}),
    ...(searchParams.has("deliveryState") ? { deliveryState: querySingle(searchParams, "deliveryState") } : {}),
    ...(searchParams.has("sort") ? { sort: querySingle(searchParams, "sort") } : {}),
  };
  const parsed = escalationQueueRequestSchema.safeParse(raw);
  if (!parsed.success) return parsed;
  const uniqueStatuses = [...new Set(parsed.data.statuses)];
  const uniqueCategories = [...new Set(parsed.data.categories)];
  return {
    success: true,
    data: {
      ...parsed.data,
      statuses: uniqueStatuses,
      categories: uniqueCategories,
    },
  };
}

function assertSafeData(value, seen = new Set(), depth = 0) {
  if (depth > 8) throw new TypeError("Escalation queue data is too deeply nested.");
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new TypeError("Escalation queue data must not contain cycles.");
  if (Array.isArray(value)) {
    seen.add(value);
    value.forEach((entry) => assertSafeData(entry, seen, depth + 1));
    seen.delete(value);
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Escalation queue data must contain plain objects.");
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new TypeError("Reserved escalation queue key.");
    assertSafeData(value[key], seen, depth + 1);
  }
  seen.delete(value);
}

export function validateEscalationQueueRequest(value) {
  assertSafeData(value);
  const parsed = escalationQueueRequestSchema.parse(value);
  return {
    ...parsed,
    statuses: [...new Set(parsed.statuses)],
    categories: [...new Set(parsed.categories)],
  };
}

export function validateEscalationQueueResponse(value) {
  assertSafeData(value);
  return escalationQueueResponseSchema.parse(value);
}
