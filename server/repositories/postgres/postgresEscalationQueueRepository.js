import { withRepositoryErrors } from "../repositoryErrors.js";
import { ESCALATION_TICKET_CATEGORIES, ESCALATION_TICKET_STATUSES } from "../../../shared/contracts/escalationTicket.js";
import {
  ESCALATION_QUEUE_DELIVERY_STATES,
  ESCALATION_QUEUE_SORTS,
  validateEscalationQueueRequest,
} from "../../../shared/contracts/escalationQueue.js";
import { requiredUuid, timestamp } from "./messagingValidation.js";

const CATEGORY_SET = new Set(ESCALATION_TICKET_CATEGORIES);
const STATUS_SET = new Set(ESCALATION_TICKET_STATUSES);
const DELIVERY_STATE_SET = new Set(ESCALATION_QUEUE_DELIVERY_STATES);
const SORT_SET = new Set(ESCALATION_QUEUE_SORTS);

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function nullableIso(value) {
  return value ? new Date(value).toISOString() : null;
}

function normalizeFilters(input) {
  const { cursor: rawCursor, ...requestInput } = input;
  const request = validateEscalationQueueRequest(requestInput);
  if (!request.statuses.every((status) => STATUS_SET.has(status))) throw new TypeError("Queue statuses are invalid.");
  if (!request.categories.every((category) => CATEGORY_SET.has(category))) throw new TypeError("Queue categories are invalid.");
  if (request.deliveryState !== null && !DELIVERY_STATE_SET.has(request.deliveryState)) throw new TypeError("Queue delivery state is invalid.");
  if (!SORT_SET.has(request.sort)) throw new TypeError("Queue sort is invalid.");
  const cursor = rawCursor === null || rawCursor === undefined
    ? null
    : {
        createdAt: timestamp(rawCursor.createdAt, "queue cursor createdAt"),
        ticketId: requiredUuid(rawCursor.ticketId, "queue cursor ticketId"),
      };
  return { request, cursor };
}

function rowToQueueRecord(row) {
  return {
    ticketId: row.ticket_id,
    conversationId: row.conversation_id,
    category: row.category,
    status: row.status,
    locale: row.locale || null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    expiresAt: nullableIso(row.expires_at),
    initialSent: row.initial_sent === true,
    initialSentAt: nullableIso(row.initial_sent_at),
    reminderCount: Number(row.reminder_count || 0),
    lastReminderAt: nullableIso(row.last_reminder_at),
    answerPresent: row.answer_present === true,
    answerAt: nullableIso(row.answer_at),
    deliveryState: row.delivery_state,
    completedAt: nullableIso(row.completed_at),
  };
}

export function createPostgresEscalationQueueRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  return Object.freeze({
    async listQueue(input = {}) {
      const { request, cursor } = normalizeFilters(input);
      const values = [];
      const predicates = [];
      const add = (value, cast = "") => {
        values.push(value);
        return `$${values.length}${cast}`;
      };

      predicates.push(`t.status = ANY(${add(request.statuses, "::text[]")})`);
      if (request.categories.length > 0) predicates.push(`t.category = ANY(${add(request.categories, "::text[]")})`);
      if (request.locale) predicates.push(`t.safe_context_json->>'language' = ${add(request.locale)}`);
      if (request.createdFrom) predicates.push(`t.created_at >= ${add(request.createdFrom, "::timestamptz")}`);
      if (request.createdTo) predicates.push(`t.created_at < ${add(request.createdTo, "::timestamptz")}`);
      if (request.hasAnswer !== null) {
        predicates.push(`EXISTS (
          SELECT 1
          FROM escalation_ticket_answers answer_filter
          WHERE answer_filter.ticket_id = t.id
            AND answer_filter.conversation_id = t.conversation_id
            AND answer_filter.provider = 'telegram'
        ) = ${add(request.hasAnswer, "::boolean")}`);
      }
      if (request.deliveryState) {
        predicates.push(`CASE t.status
          WHEN 'completed' THEN 'sent'
          WHEN 'delivery_pending' THEN 'pending'
          WHEN 'failed' THEN 'failed'
          ELSE 'not_started'
        END = ${add(request.deliveryState)}`);
      }
      if (cursor) {
        const created = add(cursor.createdAt, "::timestamptz");
        const id = add(cursor.ticketId, "::uuid");
        predicates.push(request.sort === "oldest_first"
          ? `(t.created_at, t.id) > (${created}, ${id})`
          : `(t.created_at, t.id) < (${created}, ${id})`);
      }

      const direction = request.sort === "oldest_first" ? "ASC" : "DESC";
      values.push(request.limit + 1);
      const limitPlaceholder = `$${values.length}`;
      const where = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
      return run("escalation dashboard queue listing", async () => {
        const result = await executor.query(
          `WITH base_tickets AS (
             SELECT t.id AS ticket_id,
                    t.conversation_id,
                    t.category,
                    t.status,
                    CASE WHEN t.safe_context_json->>'language' IN ('en', 'tr')
                      THEN t.safe_context_json->>'language' ELSE NULL END AS locale,
                    t.created_at,
                    t.updated_at,
                    t.expires_at,
                    t.answered_at,
                    t.completed_at
             FROM escalation_tickets t
             ${where}
             ORDER BY t.created_at ${direction}, t.id ${direction}
             LIMIT ${limitPlaceholder}
           )
           SELECT b.ticket_id,
                  b.conversation_id,
                  b.category,
                  b.status,
                  b.locale,
                  b.created_at,
                  b.updated_at,
                  b.expires_at,
                  COALESCE(n.initial_sent, false) AS initial_sent,
                  n.initial_sent_at,
                  COALESCE(n.reminder_count, 0) AS reminder_count,
                  n.last_reminder_at,
                  COALESCE(a.answer_present, false) AS answer_present,
                  COALESCE(b.answered_at, a.answer_at) AS answer_at,
                  CASE b.status
                    WHEN 'completed' THEN 'sent'
                    WHEN 'delivery_pending' THEN 'pending'
                    WHEN 'failed' THEN 'failed'
                    ELSE 'not_started'
                  END AS delivery_state,
                  b.completed_at
           FROM base_tickets b
           LEFT JOIN LATERAL (
             SELECT BOOL_OR(kind = 'initial' AND status = 'sent') AS initial_sent,
                    MAX(sent_at) FILTER (WHERE kind = 'initial' AND status = 'sent') AS initial_sent_at,
                    COUNT(*) FILTER (WHERE kind = 'reminder' AND status = 'sent') AS reminder_count,
                    MAX(sent_at) FILTER (WHERE kind = 'reminder' AND status = 'sent') AS last_reminder_at
             FROM escalation_ticket_notifications n
             WHERE n.ticket_id = b.ticket_id
               AND n.conversation_id = b.conversation_id
               AND n.provider = 'telegram'
           ) n ON true
           LEFT JOIN LATERAL (
             SELECT TRUE AS answer_present,
                    MAX(created_at) AS answer_at
             FROM escalation_ticket_answers a
             WHERE a.ticket_id = b.ticket_id
               AND a.conversation_id = b.conversation_id
               AND a.provider = 'telegram'
           ) a ON true
           ORDER BY b.created_at ${direction}, b.ticket_id ${direction}`,
          values,
        );
        const rows = result.rows.map(rowToQueueRecord);
        const hasMore = rows.length > request.limit;
        return {
          items: hasMore ? rows.slice(0, request.limit) : rows,
          hasMore,
        };
      });
    },
  });
}
