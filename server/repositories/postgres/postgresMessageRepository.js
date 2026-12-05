import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { repositoryConflict, repositoryNotFound, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { messageRowToDomain } from "./mappers/messageMapper.js";
import {
  MESSAGE_CHANNELS,
  MESSAGE_CONTENT_TYPES,
  MESSAGE_DIRECTIONS,
  MESSAGE_SENDER_TYPES,
  MESSAGE_STATUSES,
  jsonObject,
  optionalUuid,
  requiredChoice,
  sanitizeFailure,
  timestamp,
} from "./messagingValidation.js";

const LEGACY_SENDER_ROLES = new Set(["customer", "technician", "admin", "system"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MESSAGE_COLUMNS = [
  "id",
  "booking_id",
  "conversation_id",
  "channel",
  "direction",
  "message_type",
  "content_type",
  "sender_role",
  "sender_type",
  "sender_identity_ref",
  "recipient_identity_ref",
  "sender_channel_identity_id",
  "recipient_channel_identity_id",
  "sender_label",
  "body",
  "text_protected",
  "sanitized_text",
  "media_id",
  "metadata_json",
  "failure_code",
  "external_message_id",
  "status",
  "dedupe_key",
  "reply_to_message_id",
  "sent_at",
  "delivered_at",
  "created_at",
  "updated_at",
].join(", ");

const INSERT_FIELDS = `
  INSERT INTO messages (
    id, booking_id, conversation_id, channel, direction, message_type, content_type,
    sender_role, sender_type, sender_identity_ref, recipient_identity_ref,
    sender_channel_identity_id, recipient_channel_identity_id, sender_label, body,
    text_protected, sanitized_text, media_id, metadata_json, failure_code,
    external_message_id, status, dedupe_key, reply_to_message_id, sent_at, delivered_at, created_at, updated_at
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)
`;
const SELECT_MESSAGE = `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE id = $1`;
const UPDATE_MESSAGE_STATUS = `
  UPDATE messages
  SET status = $2,
      sent_at = CASE WHEN $2 IN ('sent', 'delivered', 'read') THEN COALESCE(sent_at, $3) ELSE sent_at END,
      delivered_at = CASE WHEN $2 IN ('delivered', 'read') THEN COALESCE(delivered_at, $3) ELSE delivered_at END,
      updated_at = $3
  WHERE id = $1
  RETURNING ${MESSAGE_COLUMNS}
`;

const MESSAGE_TRANSITIONS = Object.freeze({
  received: new Set(["pending", "processing", "queued", "failed", "dead_letter", "read"]),
  pending: new Set(["processing", "queued", "failed", "dead_letter"]),
  processing: new Set(["queued", "sent", "failed", "dead_letter"]),
  queued: new Set(["processing", "sent", "failed", "dead_letter"]),
  sent: new Set(["delivered", "read", "failed"]),
  delivered: new Set(["read"]),
  read: new Set(),
  failed: new Set(["pending", "processing", "dead_letter"]),
  dead_letter: new Set(),
});

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function uuidOrNull(value, field) {
  if (value === undefined || value === null || value === "") return null;
  if (!UUID_PATTERN.test(String(value))) throw repositoryValidationError(`${field} must be a UUID.`);
  return String(value);
}

function textOrNull(value, field, maxLength = 512) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw repositoryValidationError(`${field} must be a string.`);
  if (value.length > maxLength) throw repositoryValidationError(`${field} is too long.`);
  return value;
}

function boundedLimit(value, defaultValue = 100) {
  const limit = value === undefined || value === null || value === "" ? defaultValue : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Message list limit must be between 1 and 500.");
  return limit;
}

function legacyMessageType(contentType) {
  if (contentType === "voice" || contentType === "system" || contentType === "text") return contentType;
  return "media";
}

function senderTypeFor(input) {
  if (input.senderType !== undefined && input.senderType !== null && input.senderType !== "") return String(input.senderType);
  const explicit = input.senderType || input.senderRole || input.role;
  if (explicit === "technician" || explicit === "admin") return "staff";
  if (explicit === "customer" || explicit === "staff" || explicit === "agent" || explicit === "system" || explicit === "channel") return explicit;
  return "system";
}

function senderRoleFor(input, senderType) {
  const role = input.senderRole || input.role;
  if (role === undefined || role === null || role === "") return senderType === "staff" ? "admin" : senderType === "customer" ? "customer" : senderType === "system" ? "system" : null;
  if (!LEGACY_SENDER_ROLES.has(String(role))) throw repositoryValidationError("Message sender role is unsupported.");
  return String(role);
}

function messageInputToValues(input = {}) {
  const id = uuidOrNull(input.id || randomUUID(), "message id");
  const bookingId = uuidOrNull(input.bookingId, "bookingId");
  const conversationId = uuidOrNull(input.conversationId, "conversationId");
  const channel = requiredChoice(input.channel || "website", MESSAGE_CHANNELS, "message channel");
  const direction = requiredChoice(input.direction || "inbound", MESSAGE_DIRECTIONS, "message direction");
  const contentType = requiredChoice(input.contentType || input.messageType || input.type || "text", MESSAGE_CONTENT_TYPES, "message content type");
  const senderType = requiredChoice(senderTypeFor(input), MESSAGE_SENDER_TYPES, "message sender type");
  const senderRole = senderRoleFor(input, senderType);
  const textProtected = textOrNull(input.textProtected, "textProtected", 10_000);
  if (textProtected && input.sanitizedText === undefined) {
    throw repositoryValidationError("sanitizedText is required when textProtected is supplied.");
  }
  const body = input.sanitizedText ?? input.body ?? "";
  if (typeof body !== "string" || body.length > 10_000 || (contentType === "text" && body.length < 1)) {
    throw repositoryValidationError(contentType === "text" ? "Message body must be between 1 and 10000 characters." : "Message body must be a string of at most 10000 characters.");
  }
  const status = requiredChoice(input.status || "received", MESSAGE_STATUSES, "message status");
  const externalMessageId = textOrNull(input.externalMessageId, "externalMessageId", 512);
  const dedupeKey = textOrNull(input.dedupeKey || input.deduplicationKey, "dedupeKey", 512);
  const createdAt = timestamp(input.createdAt, "createdAt");
  const sentAt = input.sentAt ? timestamp(input.sentAt, "sentAt") : ["sent", "delivered", "read"].includes(status) ? createdAt : null;
  const deliveredAt = input.deliveredAt ? timestamp(input.deliveredAt, "deliveredAt") : ["delivered", "read"].includes(status) ? sentAt : null;
  if (sentAt && new Date(sentAt) < new Date(createdAt)) throw repositoryValidationError("sentAt cannot precede createdAt.");
  if (deliveredAt && sentAt && new Date(deliveredAt) < new Date(sentAt)) throw repositoryValidationError("deliveredAt cannot precede sentAt.");
  return {
    id,
    bookingId,
    conversationId,
    channel,
    direction,
    messageType: legacyMessageType(contentType),
    contentType,
    senderRole,
    senderType,
    senderIdentityRef: textOrNull(input.senderIdentityRef, "senderIdentityRef"),
    recipientIdentityRef: textOrNull(input.recipientIdentityRef, "recipientIdentityRef"),
    senderChannelIdentityId: optionalUuid(input.senderChannelIdentityId, "senderChannelIdentityId"),
    recipientChannelIdentityId: optionalUuid(input.recipientChannelIdentityId, "recipientChannelIdentityId"),
    senderLabel: textOrNull(input.senderLabel || input.author, "senderLabel"),
    body,
    textProtected,
    sanitizedText: textOrNull(input.sanitizedText === undefined ? body : input.sanitizedText, "sanitizedText", 10_000),
    mediaId: textOrNull(input.mediaId, "mediaId", 512),
    metadata: jsonObject(input.metadata, "metadata", 32_000),
    failureCode: textOrNull(sanitizeFailure(input.failureCode), "failureCode", 200),
    externalMessageId,
    status,
    dedupeKey,
    replyToMessageId: optionalUuid(input.replyToMessageId, "replyToMessageId"),
    sentAt,
    deliveredAt,
    createdAt,
    updatedAt: timestamp(input.updatedAt, "updatedAt", new Date(createdAt)),
  };
}

function valuesForInsert(values) {
  return [
    values.id,
    values.bookingId,
    values.conversationId,
    values.channel,
    values.direction,
    values.messageType,
    values.contentType,
    values.senderRole,
    values.senderType,
    values.senderIdentityRef,
    values.recipientIdentityRef,
    values.senderChannelIdentityId,
    values.recipientChannelIdentityId,
    values.senderLabel,
    values.body,
    values.textProtected,
    values.sanitizedText,
    values.mediaId,
    values.metadata,
    values.failureCode,
    values.externalMessageId,
    values.status,
    values.dedupeKey,
    values.replyToMessageId,
    values.sentAt,
    values.deliveredAt,
    values.createdAt,
    values.updatedAt,
  ];
}

export function createPostgresMessageRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor)));

  async function selectById(id, queryExecutor = executor, { forUpdate = false } = {}) {
    const result = await queryExecutor.query(`${SELECT_MESSAGE}${forUpdate ? " FOR UPDATE" : ""}`, [id]);
    return result.rows[0] ? messageRowToDomain(result.rows[0]) : undefined;
  }

  async function selectExisting(values, queryExecutor = executor) {
    if (values.externalMessageId) {
      const external = await queryExecutor.query(
        `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE channel = $1 AND external_message_id = $2`,
        [values.channel, values.externalMessageId],
      );
      if (external.rows[0]) return messageRowToDomain(external.rows[0]);
    }
    if (values.dedupeKey) {
      const dedupe = await queryExecutor.query(
        `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE channel = $1 AND dedupe_key = $2`,
        [values.channel, values.dedupeKey],
      );
      if (dedupe.rows[0]) return messageRowToDomain(dedupe.rows[0]);
    }
    return selectById(values.id, queryExecutor);
  }

  async function updateDelivery(id, status, options = {}, queryExecutor = executor) {
    const currentResult = await queryExecutor.query(`SELECT ${MESSAGE_COLUMNS} FROM messages WHERE id = $1 FOR UPDATE`, [id]);
    if (!currentResult.rows[0]) throw repositoryNotFound("Message");
    const current = currentResult.rows[0];
    if (!MESSAGE_TRANSITIONS[current.status]?.has(status)) throw repositoryConflict("Message cannot transition from " + current.status + " to " + status + ".");
    const externalMessageId = options.externalMessageId === undefined ? current.external_message_id : textOrNull(options.externalMessageId, "externalMessageId", 512);
    const failureCode = status === "failed" || status === "dead_letter" ? sanitizeFailure(options.failureCode) || current.failure_code || "delivery_failed" : null;
    const updatedAt = timestamp(options.updatedAt, "updatedAt");
    const sentAt = status === "sent" || status === "delivered" || status === "read"
      ? timestamp(options.sentAt, "sentAt", current.sent_at || new Date(updatedAt))
      : current.sent_at;
    const deliveredAt = status === "delivered" || status === "read"
      ? timestamp(options.deliveredAt, "deliveredAt", current.delivered_at || new Date(updatedAt))
      : current.delivered_at;
    const result = await queryExecutor.query(
      `UPDATE messages SET status = $2, external_message_id = $3, failure_code = $4,
          sent_at = $5, delivered_at = $6, updated_at = $7
       WHERE id = $1 RETURNING ${MESSAGE_COLUMNS}`,
      [id, status, externalMessageId, failureCode, sentAt, deliveredAt, updatedAt],
    );
    return messageRowToDomain(result.rows[0]);
  }

  return Object.freeze({
    async createMessage(input) {
      const values = messageInputToValues(input);
      return run("message creation", async () => {
        const result = await executor.query(`${INSERT_FIELDS} RETURNING ${MESSAGE_COLUMNS}`, valuesForInsert(values));
        return messageRowToDomain(result.rows[0]);
      });
    },

    async createInboundMessageIdempotent(input) {
      const values = messageInputToValues({ ...input, direction: "inbound" });
      if (!values.externalMessageId && !values.dedupeKey) throw repositoryValidationError("An externalMessageId or dedupeKey is required for idempotent inbound messages.");
      return run("idempotent inbound message creation", async () => {
        const existingBeforeInsert = await selectExisting(values);
        if (existingBeforeInsert) return { created: false, message: existingBeforeInsert };
        const result = await executor.query(
          `${INSERT_FIELDS} ON CONFLICT DO NOTHING RETURNING ${MESSAGE_COLUMNS}`,
          valuesForInsert(values),
        );
        if (result.rows[0]) return { created: true, message: messageRowToDomain(result.rows[0]) };
        const existing = await selectExisting(values);
        if (!existing) throw repositoryConflict("The inbound message could not be resolved after a concurrent insert.");
        return { created: false, message: existing };
      });
    },

    async findMessageById(id) {
      const messageId = uuidOrNull(id, "message id");
      if (!messageId) throw repositoryValidationError("message id is required.");
      return run("message lookup", async () => selectById(messageId));
    },

    async listMessagesForBooking(bookingId, { limit } = {}) {
      const id = uuidOrNull(bookingId, "bookingId");
      if (!id) throw repositoryValidationError("bookingId is required.");
      const bounded = boundedLimit(limit);
      return run("booking message listing", async () => {
        const result = await executor.query(
          `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE booking_id = $1 ORDER BY created_at ASC, id ASC LIMIT $2`,
          [id, bounded],
        );
        return result.rows.map(messageRowToDomain);
      });
    },

    async listMessagesForConversation(conversationId, { limit } = {}) {
      const id = uuidOrNull(conversationId, "conversationId");
      if (!id) throw repositoryValidationError("conversationId is required.");
      const bounded = boundedLimit(limit);
      return run("conversation message listing", async () => {
        const result = await executor.query(
          `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC LIMIT $2`,
          [id, bounded],
        );
        return result.rows.map(messageRowToDomain);
      });
    },

    async findByExternalMessageId(channel, externalMessageId) {
      const normalizedChannel = requiredChoice(channel, MESSAGE_CHANNELS, "message channel");
      const externalId = textOrNull(externalMessageId, "externalMessageId", 512);
      if (!externalId) throw repositoryValidationError("externalMessageId is required.");
      return run("external message lookup", async () => {
        const result = await executor.query(`SELECT ${MESSAGE_COLUMNS} FROM messages WHERE channel = $1 AND external_message_id = $2`, [normalizedChannel, externalId]);
        return result.rows[0] ? messageRowToDomain(result.rows[0]) : undefined;
      });
    },

    async findByDeduplicationKey(channel, dedupeKey) {
      const normalizedChannel = requiredChoice(channel, MESSAGE_CHANNELS, "message channel");
      const key = textOrNull(dedupeKey, "dedupeKey", 512);
      if (!key) throw repositoryValidationError("dedupeKey is required.");
      return run("message deduplication lookup", async () => {
        const result = await executor.query(`SELECT ${MESSAGE_COLUMNS} FROM messages WHERE channel = $1 AND dedupe_key = $2`, [normalizedChannel, key]);
        return result.rows[0] ? messageRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateMessageStatus(id, status) {
      const messageId = uuidOrNull(id, "message id");
      if (!messageId) throw repositoryValidationError("message id is required.");
      const nextStatus = requiredChoice(status, MESSAGE_STATUSES, "message status");
      return run("message status update", async () => {
        const result = await executor.query(UPDATE_MESSAGE_STATUS, [messageId, nextStatus, new Date().toISOString()]);
        return result.rows[0] ? messageRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateMessageDeliveryStatus(id, status, options = {}) {
      const messageId = uuidOrNull(id, "message id");
      if (!messageId) throw repositoryValidationError("message id is required.");
      const nextStatus = requiredChoice(status, MESSAGE_STATUSES, "message status");
      return atomic("message delivery status update", (queryExecutor) => updateDelivery(messageId, nextStatus, options, queryExecutor));
    },
  });
}
