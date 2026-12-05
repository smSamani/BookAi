import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { canonicalTelegramId } from "../../config/telegram.js";
import {
  repositoryConflict,
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";
import { validateTelegramEscalationNotification } from "../../../shared/contracts/telegramEscalationNotification.js";

const NOTIFICATION_COLUMNS = [
  "id", "ticket_id", "conversation_id", "provider", "kind", "reminder_ordinal", "destination_chat_id", "status", "attempt_count",
  "next_attempt_at", "lease_token", "lease_owner", "lease_acquired_at", "lease_expires_at",
  "external_chat_id", "external_message_id", "sent_at", "last_error_code", "last_error_category",
  "created_at", "updated_at",
].join(", ");
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OWNER_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function uuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

function owner(value) {
  const normalized = String(value || "").trim();
  if (!OWNER_PATTERN.test(normalized)) throw repositoryValidationError("The notification worker owner is invalid.");
  return normalized;
}

function iso(value, field) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`${field} must be a valid timestamp.`);
  return date.toISOString();
}

function nullableIso(value) {
  return value ? new Date(value).toISOString() : null;
}

function chatId(value, field) {
  try {
    return canonicalTelegramId(value, field, { allowNumber: false });
  } catch {
    throw repositoryValidationError(`${field} must be an exact Telegram identifier.`);
  }
}

function messageId(value) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value.trim()) || value.trim().length > 40) {
    throw repositoryValidationError("The Telegram message identifier is invalid.");
  }
  return BigInt(value.trim()).toString(10);
}

function notificationRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored Telegram notification is invalid.");
  return validateTelegramEscalationNotification({
    notificationId: row.id,
    ticketId: row.ticket_id,
    conversationId: row.conversation_id,
    provider: row.provider,
    kind: row.kind || "initial",
    reminderOrdinal: Number(row.reminder_ordinal || 0),
    destinationChatId: row.destination_chat_id,
    status: row.status,
    attemptCount: Number(row.attempt_count),
    nextAttemptAt: nullableIso(row.next_attempt_at),
    leaseToken: row.lease_token || null,
    leaseOwner: row.lease_owner || null,
    leaseAcquiredAt: nullableIso(row.lease_acquired_at),
    leaseExpiresAt: nullableIso(row.lease_expires_at),
    externalChatId: row.external_chat_id || null,
    externalMessageId: row.external_message_id || null,
    sentAt: nullableIso(row.sent_at),
    lastErrorCode: row.last_error_code || null,
    lastErrorCategory: row.last_error_category || null,
    createdAt: iso(row.created_at, "notification.created_at"),
    updatedAt: iso(row.updated_at, "notification.updated_at"),
  });
}

async function findTicket(database, ticketId, conversationId, { forUpdate = false } = {}) {
  const result = await database.query(
    `SELECT id, conversation_id, status
     FROM escalation_tickets
     WHERE id = $1 AND conversation_id = $2${forUpdate ? " FOR UPDATE" : ""}`,
    [ticketId, conversationId],
  );
  return result.rows[0] || null;
}

async function assertTicketOwnership(database, ticketId, conversationId) {
  const result = await database.query("SELECT conversation_id FROM escalation_tickets WHERE id = $1", [ticketId]);
  if (!result.rows[0]) throw repositoryNotFound("Escalation ticket");
  if (result.rows[0].conversation_id !== conversationId) {
    throw repositoryConflict("The escalation ticket does not belong to this conversation.", { details: { reason: "ownership" } });
  }
}

export function createPostgresEscalationTicketNotificationRepository({ executor, pool, client } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for Telegram notification writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : withTransaction(pool, callback)));

  return Object.freeze({
    async createOrGetNotification({ ticketId, conversationId, destinationChatId, createdAt = new Date() } = {}) {
      const ticket = uuid(ticketId, "ticketId");
      const conversation = uuid(conversationId, "conversationId");
      const destination = chatId(destinationChatId, "destinationChatId");
      const at = iso(createdAt, "notification creation time");
      return atomic("Telegram escalation notification creation", async (database) => {
        const ticketRow = await findTicket(database, ticket, conversation, { forUpdate: true });
        if (!ticketRow) {
          await assertTicketOwnership(database, ticket, conversation);
          throw repositoryNotFound("Escalation ticket");
        }
        const existing = await database.query(
           `SELECT ${NOTIFICATION_COLUMNS}
           FROM escalation_ticket_notifications
           WHERE ticket_id = $1 AND provider = 'telegram' AND kind = 'initial'
           FOR UPDATE`,
          [ticket],
        );
        if (existing.rows[0]) {
          return { outcome: "existing", notification: notificationRowToDomain(existing.rows[0]), ticketStatus: ticketRow.status };
        }
        if (ticketRow.status !== "pending") {
          return { outcome: "ineligible", notification: null, ticketStatus: ticketRow.status };
        }
        const inserted = await database.query(
          `INSERT INTO escalation_ticket_notifications (
             id, ticket_id, conversation_id, provider, destination_chat_id, status,
             attempt_count, created_at, updated_at
           ) VALUES ($1, $2, $3, 'telegram', $4, 'pending', 0, $5, $5)
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [randomUUID(), ticket, conversation, destination, at],
        );
        return { outcome: "created", notification: notificationRowToDomain(inserted.rows[0]), ticketStatus: ticketRow.status };
      });
    },

    async createOrGetReminder({ ticketId, conversationId, destinationChatId, reminderOrdinal, createdAt = new Date() } = {}) {
      const ticket = uuid(ticketId, "ticketId");
      const conversation = uuid(conversationId, "conversationId");
      const destination = chatId(destinationChatId, "destinationChatId");
      const ordinal = Number(reminderOrdinal);
      const at = iso(createdAt, "reminder creation time");
      if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10) throw repositoryValidationError("The reminder ordinal is invalid.");
      return atomic("Telegram escalation reminder creation", async (database) => {
        const ticketRow = await findTicket(database, ticket, conversation, { forUpdate: true });
        if (!ticketRow) {
          await assertTicketOwnership(database, ticket, conversation);
          throw repositoryNotFound("Escalation ticket");
        }
        const existing = await database.query(
          `SELECT ${NOTIFICATION_COLUMNS}
           FROM escalation_ticket_notifications
           WHERE ticket_id = $1 AND provider = 'telegram' AND kind = 'reminder' AND reminder_ordinal = $2
           FOR UPDATE`,
          [ticket, ordinal],
        );
        if (existing.rows[0]) {
          return { outcome: "existing", notification: notificationRowToDomain(existing.rows[0]), ticketStatus: ticketRow.status };
        }
        if (ticketRow.status !== "notified") {
          return { outcome: "ineligible", notification: null, ticketStatus: ticketRow.status };
        }
        const inserted = await database.query(
          `INSERT INTO escalation_ticket_notifications (
             id, ticket_id, conversation_id, provider, kind, reminder_ordinal,
             destination_chat_id, status, attempt_count, created_at, updated_at
           ) VALUES ($1, $2, $3, 'telegram', 'reminder', $4, $5, 'pending', 0, $6, $6)
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [randomUUID(), ticket, conversation, ordinal, destination, at],
        );
        return { outcome: "created", notification: notificationRowToDomain(inserted.rows[0]), ticketStatus: ticketRow.status };
      });
    },

    async listForTicket({ ticketId, conversationId } = {}) {
      const ticket = uuid(ticketId, "ticketId");
      const conversation = uuid(conversationId, "conversationId");
      return run("Telegram escalation notification listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${NOTIFICATION_COLUMNS}
           FROM escalation_ticket_notifications
           WHERE ticket_id = $1 AND conversation_id = $2 AND provider = 'telegram'
           ORDER BY kind ASC, reminder_ordinal ASC, created_at ASC, id ASC`,
          [ticket, conversation],
        );
        return result.rows.map(notificationRowToDomain);
      });
    },

    async findById(notificationId) {
      const id = uuid(notificationId, "notificationId");
      return run("Telegram escalation notification lookup", async () => {
        const result = await queryExecutor.query(
          `SELECT ${NOTIFICATION_COLUMNS} FROM escalation_ticket_notifications WHERE id = $1`,
          [id],
        );
        return result.rows[0] ? notificationRowToDomain(result.rows[0]) : undefined;
      });
    },

    async claimNotification({ notificationId, workerOwner, now = new Date(), leaseDurationMs = 45_000, maxAttempts = 3 } = {}) {
      const id = uuid(notificationId, "notificationId");
      const worker = owner(workerOwner);
      const at = iso(now, "notification claim time");
      if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 30_000 || leaseDurationMs > 120_000) throw repositoryValidationError("Notification lease duration is invalid.");
      if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw repositoryValidationError("Notification attempt limit is invalid.");
      const leaseExpires = new Date(new Date(at).getTime() + leaseDurationMs).toISOString();
      return atomic("Telegram escalation notification claim", async (database) => {
        const result = await database.query(
          `SELECT ${NOTIFICATION_COLUMNS} FROM escalation_ticket_notifications WHERE id = $1 FOR UPDATE`,
          [id],
        );
        if (!result.rows[0]) throw repositoryNotFound("Telegram escalation notification");
        let current = notificationRowToDomain(result.rows[0]);
        if (current.status === "sent") return { outcome: "already_sent", notification: current };
        if (current.status === "failed") return { outcome: "failed", notification: current };
        if (current.status === "sending" && current.leaseExpiresAt && new Date(current.leaseExpiresAt) > new Date(at)) {
          return { outcome: "busy", notification: current };
        }
        const ticketRow = await database.query(
          "SELECT status FROM escalation_tickets WHERE id = $1 AND conversation_id = $2 FOR UPDATE",
          [current.ticketId, current.conversationId],
        );
        if (!ticketRow.rows[0]) throw repositoryNotFound("Escalation ticket");
        const expectedTicketStatus = current.kind === "reminder" ? "notified" : "pending";
        if (ticketRow.rows[0].status !== expectedTicketStatus) return { outcome: "ineligible", notification: current, ticketStatus: ticketRow.rows[0].status };
        if (current.nextAttemptAt && new Date(current.nextAttemptAt) > new Date(at)) return { outcome: "not_due", notification: current };
        if (current.attemptCount >= maxAttempts) {
          const exhausted = await database.query(
            `UPDATE escalation_ticket_notifications
             SET status = 'failed', lease_token = NULL, lease_owner = NULL,
                 lease_acquired_at = NULL, lease_expires_at = NULL, updated_at = $2,
                 last_error_code = 'notification_attempts_exhausted', last_error_category = 'permanent'
             WHERE id = $1
             RETURNING ${NOTIFICATION_COLUMNS}`,
            [id, at],
          );
          current = notificationRowToDomain(exhausted.rows[0]);
          return { outcome: "exhausted", notification: current };
        }
        const claimed = await database.query(
          `UPDATE escalation_ticket_notifications
           SET status = 'sending', attempt_count = attempt_count + 1,
               next_attempt_at = NULL, lease_token = $2, lease_owner = $3,
               lease_acquired_at = $4, lease_expires_at = $5, updated_at = $4,
               last_error_code = NULL, last_error_category = NULL
           WHERE id = $1
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [id, randomUUID(), worker, at, leaseExpires],
        );
        current = notificationRowToDomain(claimed.rows[0]);
        return { outcome: "claimed", notification: current };
      });
    },

    async markSent({ notificationId, leaseToken, externalChatId, externalMessageId, sentAt = new Date() } = {}) {
      const id = uuid(notificationId, "notificationId");
      const token = uuid(leaseToken, "leaseToken");
      const chat = chatId(externalChatId, "externalChatId");
      const message = messageId(externalMessageId);
      const at = iso(sentAt, "notification sent time");
      return atomic("Telegram escalation notification completion", async (database) => {
        const updated = await database.query(
          `UPDATE escalation_ticket_notifications
           SET status = 'sent', external_chat_id = $2, external_message_id = $3,
               sent_at = $4, next_attempt_at = NULL, lease_token = NULL,
               lease_owner = NULL, lease_acquired_at = NULL, lease_expires_at = NULL,
               last_error_code = NULL, last_error_category = NULL, updated_at = $4
           WHERE id = $1 AND status = 'sending' AND lease_token = $5
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [id, chat, message, at, token],
        );
        if (updated.rows[0]) return { outcome: "sent", notification: notificationRowToDomain(updated.rows[0]) };
        const current = await database.query(`SELECT ${NOTIFICATION_COLUMNS} FROM escalation_ticket_notifications WHERE id = $1`, [id]);
        if (!current.rows[0]) throw repositoryNotFound("Telegram escalation notification");
        const notification = notificationRowToDomain(current.rows[0]);
        if (notification.status === "sent") return { outcome: "already_sent", notification };
        throw repositoryConflict("The Telegram notification lease is no longer owned by this worker.", { details: { reason: "lease_conflict" } });
      });
    },

    async releaseForRetry({ notificationId, leaseToken, nextAttemptAt, errorCode, errorCategory = "transient", exhausted = false, now = new Date() } = {}) {
      const id = uuid(notificationId, "notificationId");
      const token = uuid(leaseToken, "leaseToken");
      const at = iso(now, "notification retry time");
      const next = exhausted ? null : iso(nextAttemptAt, "notification next attempt time");
      const code = String(errorCode || "notification_failed").trim().toLowerCase();
      if (!/^[a-z][a-z0-9_.-]{0,99}$/.test(code)) throw repositoryValidationError("Notification error code is invalid.");
      const category = String(errorCategory || "transient").trim().toLowerCase();
      if (!/^[a-z][a-z0-9_.-]{0,49}$/.test(category)) throw repositoryValidationError("Notification error category is invalid.");
      return atomic("Telegram escalation notification retry release", async (database) => {
        const updated = await database.query(
          `UPDATE escalation_ticket_notifications
           SET status = $2, next_attempt_at = $3, lease_token = NULL, lease_owner = NULL,
               lease_acquired_at = NULL, lease_expires_at = NULL, last_error_code = $4,
               last_error_category = $5, updated_at = $6
           WHERE id = $1 AND status = 'sending' AND lease_token = $7
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [id, exhausted ? "failed" : "pending", next, code, category, at, token],
        );
        if (updated.rows[0]) return { outcome: exhausted ? "failed" : "released", notification: notificationRowToDomain(updated.rows[0]) };
        const current = await database.query(`SELECT ${NOTIFICATION_COLUMNS} FROM escalation_ticket_notifications WHERE id = $1`, [id]);
        if (!current.rows[0]) throw repositoryNotFound("Telegram escalation notification");
        const notification = notificationRowToDomain(current.rows[0]);
        if (notification.status === "sent" || notification.status === "failed") return { outcome: notification.status, notification };
        throw repositoryConflict("The Telegram notification lease is no longer owned by this worker.", { details: { reason: "lease_conflict" } });
      });
    },

    async markFailed({ notificationId, leaseToken, errorCode, errorCategory = "permanent", now = new Date() } = {}) {
      const id = uuid(notificationId, "notificationId");
      const token = uuid(leaseToken, "leaseToken");
      const at = iso(now, "notification failure time");
      const code = String(errorCode || "notification_failed").trim().toLowerCase();
      if (!/^[a-z][a-z0-9_.-]{0,99}$/.test(code)) throw repositoryValidationError("Notification error code is invalid.");
      const category = String(errorCategory || "permanent").trim().toLowerCase();
      if (!/^[a-z][a-z0-9_.-]{0,49}$/.test(category)) throw repositoryValidationError("Notification error category is invalid.");
      return atomic("Telegram escalation notification failure", async (database) => {
        const updated = await database.query(
          `UPDATE escalation_ticket_notifications
           SET status = 'failed', next_attempt_at = NULL, lease_token = NULL, lease_owner = NULL,
               lease_acquired_at = NULL, lease_expires_at = NULL, last_error_code = $2,
               last_error_category = $3, updated_at = $4
           WHERE id = $1 AND status = 'sending' AND lease_token = $5
           RETURNING ${NOTIFICATION_COLUMNS}`,
          [id, code, category, at, token],
        );
        if (updated.rows[0]) return { outcome: "failed", notification: notificationRowToDomain(updated.rows[0]) };
        const current = await database.query(`SELECT ${NOTIFICATION_COLUMNS} FROM escalation_ticket_notifications WHERE id = $1`, [id]);
        if (!current.rows[0]) throw repositoryNotFound("Telegram escalation notification");
        const notification = notificationRowToDomain(current.rows[0]);
        if (notification.status === "failed" || notification.status === "sent") return { outcome: notification.status, notification };
        throw repositoryConflict("The Telegram notification lease is no longer owned by this worker.", { details: { reason: "lease_conflict" } });
      });
    },
  });
}

export { notificationRowToDomain };
