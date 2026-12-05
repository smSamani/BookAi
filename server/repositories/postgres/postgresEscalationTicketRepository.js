import { createHash, randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  ESCALATION_TICKET_DEDUPLICABLE_STATUSES,
  escalationTicketEventSchema,
  escalationTransitionTarget,
  transitionEscalationTicketCommandSchema,
  validateEscalationTicket,
} from "../../../shared/contracts/escalationTicket.js";
import { validateTelegramAdminAnswer, TELEGRAM_ADMIN_ANSWER_VERSION } from "../../../shared/contracts/telegramEscalationNotification.js";
import { canonicalTelegramId } from "../../config/telegram.js";
import {
  repositoryConflict,
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";
import { requiredUuid } from "./messagingValidation.js";

const TICKET_COLUMNS = [
  "id",
  "conversation_id",
  "source_turn_id",
  "source_workflow_id",
  "source_run_id",
  "category",
  "status",
  "schema_version",
  "state_machine_version",
  "state_version",
  "create_operation_id",
  "create_operation_fingerprint",
  "question_fingerprint",
  "safe_context_json",
  "created_at",
  "updated_at",
  "notified_at",
  "answered_at",
  "completed_at",
  "cancelled_at",
  "expired_at",
  "failed_at",
  "expires_at",
].join(", ");

const EVENT_COLUMNS = [
  "id",
  "ticket_id",
  "conversation_id",
  "operation_id",
  "operation_fingerprint",
  "event_type",
  "action",
  "previous_status",
  "current_status",
  "state_version",
  "occurred_at",
].join(", ");
const ANSWER_COLUMNS = [
  "id",
  "ticket_id",
  "conversation_id",
  "notification_id",
  "source",
  "provider",
  "external_update_id",
  "external_chat_id",
  "external_message_id",
  "external_reply_to_message_id",
  "external_user_id",
  "answer_text",
  "answer_fingerprint",
  "schema_version",
  "created_at",
].join(", ");
const QUALIFIED_ANSWER_COLUMNS = ANSWER_COLUMNS.split(", ").map((column) => `a.${column}`).join(", ");

const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;
const DEDUPLICABLE_STATUS_SQL = ESCALATION_TICKET_DEDUPLICABLE_STATUSES.map((candidateStatus) => `'${candidateStatus}'`).join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function requiredFingerprint(value, field) {
  if (typeof value !== "string" || !FINGERPRINT_PATTERN.test(value)) {
    throw repositoryValidationError(`The ${field} is invalid.`);
  }
  return value;
}

function positiveTelegramId(value, field) {
  try {
    const normalized = canonicalTelegramId(value, field, { allowNumber: false, user: field === "externalUserId" });
    if (normalized.startsWith("-")) throw new Error("negative");
    return normalized;
  } catch {
    throw repositoryValidationError(`${field} must be an exact positive Telegram identifier.`);
  }
}

function positiveMessageId(value, field) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value.trim()) || value.trim().length > 40) {
    throw repositoryValidationError(`${field} must be an exact positive Telegram message identifier.`);
  }
  try {
    return BigInt(value.trim()).toString(10);
  } catch {
    throw repositoryValidationError(`${field} must be an exact positive Telegram message identifier.`);
  }
}

function telegramChatId(value, field) {
  try {
    return canonicalTelegramId(value, field, { allowNumber: false });
  } catch {
    throw repositoryValidationError(`${field} must be an exact Telegram chat identifier.`);
  }
}

function normalizedAnswerText(value) {
  if (typeof value !== "string") throw repositoryValidationError("The Telegram admin answer is invalid.");
  const normalized = value.normalize("NFC").replace(/\r\n?/gu, "\n").trim();
  if (!normalized || normalized.length > 4_000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(normalized)) {
    throw repositoryValidationError("The Telegram admin answer is invalid.");
  }
  return normalized;
}

function parseTicket(value) {
  try {
    return validateEscalationTicket(value);
  } catch (cause) {
    throw repositoryValidationError("The escalation ticket is invalid.", { cause });
  }
}

function parseTransition(value) {
  try {
    return transitionEscalationTicketCommandSchema.parse(value);
  } catch (cause) {
    throw repositoryValidationError("The escalation transition command is invalid.", { cause });
  }
}

function timestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function ticketRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored escalation ticket is invalid.");
  return parseTicket({
    ticketId: row.id,
    conversationId: row.conversation_id,
    sourceTurnId: row.source_turn_id,
    sourceWorkflowId: row.source_workflow_id,
    sourceRunId: row.source_run_id,
    category: row.category,
    status: row.status,
    schemaVersion: row.schema_version,
    stateMachineVersion: row.state_machine_version,
    stateVersion: Number(row.state_version),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    notifiedAt: timestamp(row.notified_at),
    answeredAt: timestamp(row.answered_at),
    completedAt: timestamp(row.completed_at),
    cancelledAt: timestamp(row.cancelled_at),
    expiredAt: timestamp(row.expired_at),
    failedAt: timestamp(row.failed_at),
    expiresAt: timestamp(row.expires_at),
    questionFingerprint: row.question_fingerprint,
    safeContext: row.safe_context_json || {},
  });
}

function eventRowToDomain(row) {
  try {
    return escalationTicketEventSchema.parse({
      eventId: row.id,
      ticketId: row.ticket_id,
      conversationId: row.conversation_id,
      operationId: row.operation_id,
      eventType: row.event_type,
      action: row.action,
      previousStatus: row.previous_status,
      currentStatus: row.current_status,
      stateVersion: Number(row.state_version),
      occurredAt: timestamp(row.occurred_at),
    });
  } catch (cause) {
    throw repositoryValidationError("Stored escalation ticket event is invalid.", { cause });
  }
}

function answerRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored Telegram admin answer is invalid.");
  try {
    return validateTelegramAdminAnswer({
      answerId: row.id,
      ticketId: row.ticket_id,
      conversationId: row.conversation_id,
      notificationId: row.notification_id,
      source: row.source,
      provider: row.provider,
      telegramUpdateId: row.external_update_id,
      telegramChatId: row.external_chat_id,
      telegramMessageId: row.external_message_id,
      telegramReplyToMessageId: row.external_reply_to_message_id,
      telegramUserId: row.external_user_id,
      normalizedAnswer: row.answer_text,
      answerVersion: row.schema_version,
      answerFingerprint: row.answer_fingerprint,
      createdAt: new Date(row.created_at).toISOString(),
    });
  } catch (cause) {
    throw repositoryValidationError("Stored Telegram admin answer is invalid.", { cause });
  }
}

function answerOperationFingerprint({ ticketId, conversationId, notificationId, updateId, chatId, messageId, replyToMessageId, userId, answerFingerprint }) {
  return createHash("sha256").update(JSON.stringify({
    version: TELEGRAM_ADMIN_ANSWER_VERSION,
    ticketId,
    conversationId,
    notificationId,
    updateId,
    chatId,
    messageId,
    replyToMessageId,
    userId,
    answerFingerprint,
  }), "utf8").digest("hex");
}

async function findTicket(database, ticketId, conversationId, { forUpdate = false } = {}) {
  const result = await database.query(
    `SELECT ${TICKET_COLUMNS}
     FROM escalation_tickets
     WHERE id = $1 AND conversation_id = $2${forUpdate ? " FOR UPDATE" : ""}`,
    [ticketId, conversationId],
  );
  return result.rows[0] || null;
}

async function assertTicketOwnership(database, ticketId, conversationId) {
  const owner = await database.query("SELECT conversation_id FROM escalation_tickets WHERE id = $1", [ticketId]);
  if (!owner.rows[0]) throw repositoryNotFound("Escalation ticket");
  if (owner.rows[0].conversation_id !== conversationId) {
    throw repositoryConflict("The escalation ticket does not belong to this conversation.", { details: { reason: "ownership" } });
  }
}

async function assertSourceTurnOwnership(database, ticket) {
  const exact = await database.query(
    "SELECT id FROM normalized_turns WHERE id = $1 AND conversation_id = $2",
    [ticket.sourceTurnId, ticket.conversationId],
  );
  if (exact.rows[0]) return;
  const source = await database.query("SELECT conversation_id FROM normalized_turns WHERE id = $1", [ticket.sourceTurnId]);
  if (source.rows[0]) {
    throw repositoryConflict("The source normalized turn does not belong to this conversation.", { details: { reason: "source_turn_ownership" } });
  }
  throw repositoryConflict("The source normalized turn was not found.", { details: { reason: "source_turn_not_found" } });
}

async function findOperation(database, operationId, { forUpdate = false } = {}) {
  const result = await database.query(
    `SELECT ${EVENT_COLUMNS} FROM escalation_ticket_events WHERE operation_id = $1${forUpdate ? " FOR UPDATE" : ""}`,
    [operationId],
  );
  return result.rows[0] || null;
}

function eventValues({ ticket, eventId, operationId, operationFingerprint, eventType, action, previousStatus, currentStatus, stateVersion, occurredAt }) {
  return [
    eventId,
    ticket.ticketId,
    ticket.conversationId,
    operationId,
    operationFingerprint,
    eventType,
    action,
    previousStatus,
    currentStatus,
    stateVersion,
    occurredAt,
  ];
}

export function createPostgresEscalationTicketRepository({ executor, pool, client } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for escalation ticket writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : withTransaction(pool, callback)));

  return Object.freeze({
    async createTicket(input = {}) {
      const ticket = parseTicket(input.ticket);
      const createOperationId = requiredUuid(input.createOperationId, "createOperationId");
      const operationFingerprint = requiredFingerprint(input.operationFingerprint, "create operation fingerprint");
      return atomic("escalation ticket creation", async (database) => {
        await assertSourceTurnOwnership(database, ticket);
        const inserted = await database.query(
          `INSERT INTO escalation_tickets (
             id, conversation_id, source_turn_id, source_workflow_id, source_run_id,
             category, status, schema_version, state_machine_version, state_version,
             create_operation_id, create_operation_fingerprint, question_fingerprint,
             safe_context_json, created_at, updated_at, notified_at, answered_at,
             completed_at, cancelled_at, expired_at, failed_at, expires_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb,
                     $15, $16, $17, $18, $19, $20, $21, $22, $23)
           ON CONFLICT (create_operation_id) DO NOTHING
           RETURNING ${TICKET_COLUMNS}`,
          [ticket.ticketId, ticket.conversationId, ticket.sourceTurnId, ticket.sourceWorkflowId, ticket.sourceRunId,
            ticket.category, ticket.status, ticket.schemaVersion, ticket.stateMachineVersion, ticket.stateVersion,
            createOperationId, operationFingerprint, ticket.questionFingerprint, JSON.stringify(ticket.safeContext),
            ticket.createdAt, ticket.updatedAt, ticket.notifiedAt, ticket.answeredAt, ticket.completedAt,
            ticket.cancelledAt, ticket.expiredAt, ticket.failedAt, ticket.expiresAt],
        );
        if (!inserted.rows[0]) {
          const existing = await database.query(
            `SELECT ${TICKET_COLUMNS} FROM escalation_tickets WHERE create_operation_id = $1 FOR UPDATE`,
            [createOperationId],
          );
          if (!existing.rows[0]) throw repositoryConflict("The escalation ticket could not be resolved after a concurrent create.", { details: { reason: "create_conflict" } });
          if (existing.rows[0].create_operation_fingerprint !== operationFingerprint) {
            throw repositoryConflict("The escalation create operation was reused with different data.", { details: { reason: "duplicate_operation" } });
          }
          return { outcome: "duplicate", ticket: ticketRowToDomain(existing.rows[0]) };
        }
        const persisted = ticketRowToDomain(inserted.rows[0]);
        await database.query(
          `INSERT INTO escalation_ticket_events (
             id, ticket_id, conversation_id, operation_id, operation_fingerprint,
             event_type, action, previous_status, current_status, state_version, occurred_at
           ) VALUES ($1, $2, $3, $4, $5, 'created', NULL, NULL, $6, $7, $8)`,
          [randomUUID(), persisted.ticketId, persisted.conversationId, createOperationId, operationFingerprint, "pending", 1, ticket.createdAt],
        );
        return { outcome: "created", ticket: persisted };
      });
    },

    async createTicketWithPendingDeduplication(input = {}) {
      const ticket = parseTicket(input.ticket);
      const createOperationId = requiredUuid(input.createOperationId, "createOperationId");
      const operationFingerprint = requiredFingerprint(input.operationFingerprint, "create operation fingerprint");
      return atomic("deduplicated escalation ticket creation", async (database) => {
        await assertSourceTurnOwnership(database, ticket);
        const sameOperation = await database.query(
          `SELECT ${TICKET_COLUMNS} FROM escalation_tickets WHERE create_operation_id = $1 FOR UPDATE`,
          [createOperationId],
        );
        if (sameOperation.rows[0]) {
          if (sameOperation.rows[0].create_operation_fingerprint !== operationFingerprint) {
            throw repositoryConflict("The escalation create operation was reused with different data.", { details: { reason: "duplicate_operation" } });
          }
          return { outcome: "duplicate", ticket: ticketRowToDomain(sameOperation.rows[0]) };
        }

        const inserted = await database.query(
          `INSERT INTO escalation_tickets (
             id, conversation_id, source_turn_id, source_workflow_id, source_run_id,
             category, status, schema_version, state_machine_version, state_version,
             create_operation_id, create_operation_fingerprint, question_fingerprint,
             safe_context_json, created_at, updated_at, notified_at, answered_at,
             completed_at, cancelled_at, expired_at, failed_at, expires_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb,
                     $15, $16, $17, $18, $19, $20, $21, $22, $23)
           ON CONFLICT (conversation_id, category, question_fingerprint)
             WHERE status IN (${DEDUPLICABLE_STATUS_SQL})
           DO NOTHING
           RETURNING ${TICKET_COLUMNS}`,
          [ticket.ticketId, ticket.conversationId, ticket.sourceTurnId, ticket.sourceWorkflowId, ticket.sourceRunId,
            ticket.category, ticket.status, ticket.schemaVersion, ticket.stateMachineVersion, ticket.stateVersion,
            createOperationId, operationFingerprint, ticket.questionFingerprint, JSON.stringify(ticket.safeContext),
            ticket.createdAt, ticket.updatedAt, ticket.notifiedAt, ticket.answeredAt, ticket.completedAt,
            ticket.cancelledAt, ticket.expiredAt, ticket.failedAt, ticket.expiresAt],
        );
        if (!inserted.rows[0]) {
          const existing = await database.query(
            `SELECT ${TICKET_COLUMNS}
             FROM escalation_tickets
             WHERE conversation_id = $1
               AND category = $2
               AND question_fingerprint = $3
               AND status IN (${DEDUPLICABLE_STATUS_SQL})
             ORDER BY updated_at DESC, id ASC
             LIMIT 1
             FOR UPDATE`,
            [ticket.conversationId, ticket.category, ticket.questionFingerprint],
          );
          if (!existing.rows[0]) throw repositoryConflict("The active escalation ticket could not be resolved after a concurrent deduplicated create.", { details: { reason: "deduplication_conflict" } });
          return { outcome: "deduplicated", ticket: ticketRowToDomain(existing.rows[0]) };
        }
        const persisted = ticketRowToDomain(inserted.rows[0]);
        await database.query(
          `INSERT INTO escalation_ticket_events (
             id, ticket_id, conversation_id, operation_id, operation_fingerprint,
             event_type, action, previous_status, current_status, state_version, occurred_at
           ) VALUES ($1, $2, $3, $4, $5, 'created', NULL, NULL, $6, $7, $8)`,
          [randomUUID(), persisted.ticketId, persisted.conversationId, createOperationId, operationFingerprint, "pending", 1, ticket.createdAt],
        );
        return { outcome: "created", ticket: persisted };
      });
    },

    async getTicketForConversation(ticketId, conversationId, { forUpdate = false } = {}) {
      const id = requiredUuid(ticketId, "ticketId");
      const owner = requiredUuid(conversationId, "conversationId");
      return run("conversation-scoped escalation ticket lookup", async () => {
        const row = await findTicket(queryExecutor, id, owner, { forUpdate });
        if (row) return ticketRowToDomain(row);
        if (forUpdate) {
          await assertTicketOwnership(queryExecutor, id, owner).catch((error) => {
            if (error?.code === "repository_not_found") return undefined;
            throw error;
          });
          return undefined;
        }
        await assertTicketOwnership(queryExecutor, id, owner).catch((error) => {
          if (error?.code === "repository_not_found") return undefined;
          throw error;
        });
        return undefined;
      });
    },

    async findAcceptedAnswerById(answerId, { forUpdate = false } = {}) {
      const id = requiredUuid(answerId, "answerId");
      return run("escalation answer lookup", async () => {
        const result = await queryExecutor.query(
          `SELECT ${ANSWER_COLUMNS} FROM escalation_ticket_answers WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
          [id],
        );
        return result.rows[0] ? answerRowToDomain(result.rows[0]) : undefined;
      });
    },

    async listAcceptedAnswersForDelivery({ limit = 100 } = {}) {
      const boundedLimit = Number.isInteger(limit) && limit > 0 && limit <= 500 ? limit : 100;
      return run("escalation answer delivery candidate listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${QUALIFIED_ANSWER_COLUMNS},
                  t.status AS ticket_status,
                  delivery.id AS delivery_outbox_id,
                  delivery.status AS delivery_outbox_status
           FROM escalation_ticket_answers a
           JOIN escalation_tickets t ON t.id = a.ticket_id AND t.conversation_id = a.conversation_id
           LEFT JOIN outbox_messages delivery
             ON delivery.idempotency_key = 'escalation-answer-delivery-v1:' || a.id
           WHERE t.status IN ('answered', 'delivery_pending')
           ORDER BY a.created_at ASC, a.id ASC
           LIMIT $1`,
          [boundedLimit],
        );
        return result.rows.map((row) => ({
          answer: answerRowToDomain(row),
          ticketStatus: row.ticket_status,
          outboxId: row.delivery_outbox_id || null,
          outboxStatus: row.delivery_outbox_status || null,
        }));
      });
    },

    async listTicketsForConversation(conversationId, { limit = 50 } = {}) {
      const owner = requiredUuid(conversationId, "conversationId");
      const boundedLimit = Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 50;
      return run("conversation escalation ticket listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${TICKET_COLUMNS} FROM escalation_tickets
           WHERE conversation_id = $1
           ORDER BY created_at ASC, id ASC
           LIMIT $2`,
          [owner, boundedLimit],
        );
        return result.rows.map(ticketRowToDomain);
      });
    },

    async listActiveTicketsForTimePolicy({ limit = 100 } = {}) {
      const boundedLimit = Number.isInteger(limit) && limit > 0 && limit <= 1_000 ? limit : 100;
      return run("escalation time-policy ticket listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${TICKET_COLUMNS}
           FROM escalation_tickets
           WHERE status IN ('pending', 'notified')
           ORDER BY created_at ASC, id ASC
           LIMIT $1`,
          [boundedLimit],
        );
        return result.rows.map(ticketRowToDomain);
      });
    },

    async acceptAdminAnswer({
      replyToMessageId,
      externalUpdateId,
      externalChatId,
      externalMessageId,
      externalUserId,
      answerText,
      answerFingerprint,
      createdAt = new Date(),
    } = {}) {
      const replyMessage = positiveMessageId(replyToMessageId, "replyToMessageId");
      const updateId = positiveTelegramId(externalUpdateId, "externalUpdateId");
      const chat = telegramChatId(externalChatId, "externalChatId");
      const message = positiveMessageId(externalMessageId, "externalMessageId");
      const user = positiveTelegramId(externalUserId, "externalUserId");
      const text = normalizedAnswerText(answerText);
      const fingerprint = requiredFingerprint(answerFingerprint, "answer fingerprint");
      const at = timestamp(createdAt);
      if (!at) throw repositoryValidationError("The Telegram admin answer timestamp is invalid.");
      return atomic("Telegram admin answer acceptance", async (database) => {
        const byUpdate = await database.query(
          `SELECT ${ANSWER_COLUMNS}
           FROM escalation_ticket_answers
           WHERE provider = 'telegram' AND external_update_id = $1
           FOR UPDATE`,
          [updateId],
        );
        if (byUpdate.rows[0]) {
          const existing = answerRowToDomain(byUpdate.rows[0]);
          if (existing.telegramChatId !== chat
            || existing.telegramMessageId !== message
            || existing.telegramReplyToMessageId !== replyMessage
            || existing.telegramUserId !== user
            || existing.answerFingerprint !== fingerprint) {
            throw repositoryConflict("The Telegram update was already used with different answer data.", { details: { reason: "answer_update_conflict" } });
          }
          return { outcome: "duplicate", answer: existing };
        }

        const byMessage = await database.query(
          `SELECT ${ANSWER_COLUMNS}
           FROM escalation_ticket_answers
           WHERE provider = 'telegram' AND external_chat_id = $1 AND external_message_id = $2
           FOR UPDATE`,
          [chat, message],
        );
        if (byMessage.rows[0]) {
          const existing = answerRowToDomain(byMessage.rows[0]);
          if (existing.telegramReplyToMessageId !== replyMessage || existing.answerFingerprint !== fingerprint || existing.telegramUserId !== user) {
            throw repositoryConflict("The Telegram reply message was already used with different answer data.", { details: { reason: "answer_message_conflict" } });
          }
          return { outcome: "duplicate", answer: existing };
        }

        const notificationResult = await database.query(
          `SELECT id, ticket_id, conversation_id, status
           FROM escalation_ticket_notifications
           WHERE provider = 'telegram' AND external_chat_id = $1 AND external_message_id = $2
           FOR UPDATE`,
          [chat, replyMessage],
        );
        if (!notificationResult.rows[0]) return { outcome: "not_correlated" };
        const notification = notificationResult.rows[0];
        if (notification.status !== "sent") return { outcome: "notification_not_sent" };

        const ticketRow = await findTicket(database, notification.ticket_id, notification.conversation_id, { forUpdate: true });
        if (!ticketRow) throw repositoryNotFound("Escalation ticket");
        const ticket = ticketRowToDomain(ticketRow);
        if (ticket.status === "answered") return { outcome: "already_answered" };
        if (["completed", "cancelled", "expired"].includes(ticket.status)) return { outcome: "ticket_terminal" };
        if (ticket.status !== "notified") return { outcome: "ticket_not_notified" };

        const existingTicketAnswer = await database.query(
          `SELECT ${ANSWER_COLUMNS} FROM escalation_ticket_answers WHERE ticket_id = $1 FOR UPDATE`,
          [ticket.ticketId],
        );
        if (existingTicketAnswer.rows[0]) {
          const existing = answerRowToDomain(existingTicketAnswer.rows[0]);
          if (existing.telegramChatId === chat && existing.telegramMessageId === message && existing.answerFingerprint === fingerprint) {
            return { outcome: "duplicate", answer: existing };
          }
          throw repositoryConflict("The escalation ticket already has an accepted answer.", { details: { reason: "answer_ticket_conflict" } });
        }

        const answerId = randomUUID();
        const operationId = randomUUID();
        const operationFingerprint = answerOperationFingerprint({
          ticketId: ticket.ticketId,
          conversationId: ticket.conversationId,
          notificationId: notification.id,
          updateId,
          chatId: chat,
          messageId: message,
          replyToMessageId: replyMessage,
          userId: user,
          answerFingerprint: fingerprint,
        });
        const inserted = await database.query(
          `INSERT INTO escalation_ticket_answers (
             id, ticket_id, conversation_id, notification_id, source, provider,
             external_update_id, external_chat_id, external_message_id,
             external_reply_to_message_id, external_user_id, answer_text,
             answer_fingerprint, schema_version, created_at
           ) VALUES ($1, $2, $3, $4, 'telegram_admin', 'telegram', $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING ${ANSWER_COLUMNS}`,
          [answerId, ticket.ticketId, ticket.conversationId, notification.id, updateId, chat, message, replyMessage, user, text, fingerprint, TELEGRAM_ADMIN_ANSWER_VERSION, at],
        );

        const updated = await database.query(
          `UPDATE escalation_tickets SET
             status = 'answered',
             state_version = state_version + 1,
             updated_at = $3,
             answered_at = COALESCE(answered_at, $3)
           WHERE id = $1 AND conversation_id = $2 AND status = 'notified' AND state_version = $4
           RETURNING ${TICKET_COLUMNS}`,
          [ticket.ticketId, ticket.conversationId, at, ticket.stateVersion],
        );
        if (!updated.rows[0]) throw repositoryConflict("The escalation ticket changed before the admin answer could be accepted.", { details: { reason: "version_conflict" } });
        const next = ticketRowToDomain(updated.rows[0]);
        const event = {
          eventId: randomUUID(),
          ticketId: next.ticketId,
          conversationId: next.conversationId,
          operationId,
          eventType: "transitioned",
          action: "accept_answer",
          previousStatus: ticket.status,
          currentStatus: next.status,
          stateVersion: next.stateVersion,
          occurredAt: at,
        };
        await database.query(
          `INSERT INTO escalation_ticket_events (
             id, ticket_id, conversation_id, operation_id, operation_fingerprint,
             event_type, action, previous_status, current_status, state_version, occurred_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          eventValues({
            ticket: next,
            eventId: event.eventId,
            operationId,
            operationFingerprint,
            eventType: event.eventType,
            action: event.action,
            previousStatus: event.previousStatus,
            currentStatus: event.currentStatus,
            stateVersion: event.stateVersion,
            occurredAt: event.occurredAt,
          }),
        );
        return { outcome: "accepted", answer: answerRowToDomain(inserted.rows[0]), ticket: next };
      });
    },

    async transitionTicket(input = {}) {
      const command = parseTransition(input.command || input);
      const operationFingerprint = requiredFingerprint(input.operationFingerprint, "transition operation fingerprint");
      return atomic("escalation ticket transition", async (database) => {
        const previousEvent = await findOperation(database, command.operationId, { forUpdate: true });
        if (previousEvent) {
          if (previousEvent.event_type !== "transitioned"
            || previousEvent.ticket_id !== command.ticketId
            || previousEvent.operation_fingerprint !== operationFingerprint) {
            throw repositoryConflict("The escalation operation ID was already used for another operation.", { details: { reason: "duplicate_operation" } });
          }
          const currentRow = await findTicket(database, command.ticketId, command.conversationId);
          if (!currentRow) await assertTicketOwnership(database, command.ticketId, command.conversationId);
          return {
            outcome: "duplicate",
            ticket: ticketRowToDomain(currentRow),
            event: eventRowToDomain(previousEvent),
          };
        }

        const currentRow = await findTicket(database, command.ticketId, command.conversationId, { forUpdate: true });
        if (!currentRow) {
          await assertTicketOwnership(database, command.ticketId, command.conversationId);
          throw repositoryNotFound("Escalation ticket");
        }
        const current = ticketRowToDomain(currentRow);
        if (current.stateVersion !== command.expectedStateVersion) {
          throw repositoryConflict("The escalation ticket state version is stale.", { details: { reason: "version_conflict" } });
        }
        if (new Date(command.requestedAt) < new Date(current.updatedAt)) {
          throw repositoryValidationError("The escalation transition timestamp is older than the ticket state.");
        }
        const nextStatus = escalationTransitionTarget(current.status, command.action);
        if (!nextStatus) {
          throw repositoryConflict("The escalation ticket transition is not allowed.", { details: { reason: "transition" } });
        }
        const updated = await database.query(
          `UPDATE escalation_tickets SET
             status = $3,
             state_version = state_version + 1,
             updated_at = $4,
             notified_at = CASE WHEN $3 = 'notified' AND notified_at IS NULL THEN $4 ELSE notified_at END,
             answered_at = CASE WHEN $3 = 'answered' AND answered_at IS NULL THEN $4 ELSE answered_at END,
             completed_at = CASE WHEN $3 = 'completed' AND completed_at IS NULL THEN $4 ELSE completed_at END,
             cancelled_at = CASE WHEN $3 = 'cancelled' AND cancelled_at IS NULL THEN $4 ELSE cancelled_at END,
             expired_at = CASE WHEN $3 = 'expired' AND expired_at IS NULL THEN $4 ELSE expired_at END,
             failed_at = CASE WHEN $3 = 'failed' AND failed_at IS NULL THEN $4 ELSE failed_at END
           WHERE id = $1 AND conversation_id = $2 AND state_version = $5
           RETURNING ${TICKET_COLUMNS}`,
          [command.ticketId, command.conversationId, nextStatus, command.requestedAt, command.expectedStateVersion],
        );
        if (!updated.rows[0]) throw repositoryConflict("The escalation ticket state version is stale.", { details: { reason: "version_conflict" } });
        const next = ticketRowToDomain(updated.rows[0]);
        const event = {
          eventId: randomUUID(),
          ticketId: next.ticketId,
          conversationId: next.conversationId,
          operationId: command.operationId,
          eventType: "transitioned",
          action: command.action,
          previousStatus: current.status,
          currentStatus: next.status,
          stateVersion: next.stateVersion,
          occurredAt: command.requestedAt,
        };
        await database.query(
          `INSERT INTO escalation_ticket_events (
             id, ticket_id, conversation_id, operation_id, operation_fingerprint,
             event_type, action, previous_status, current_status, state_version, occurred_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          eventValues({
            ticket: next,
            eventId: event.eventId,
            operationId: event.operationId,
            operationFingerprint,
            eventType: event.eventType,
            action: event.action,
            previousStatus: event.previousStatus,
            currentStatus: event.currentStatus,
            stateVersion: event.stateVersion,
            occurredAt: event.occurredAt,
          }),
        );
        return { outcome: "changed", ticket: next, event: escalationTicketEventSchema.parse(event) };
      });
    },
  });
}
