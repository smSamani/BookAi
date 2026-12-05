import { repositoryValidationError } from "../../repositoryErrors.js";

function timestampToIso(value, field) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`Stored message ${field} is not a valid timestamp.`);
  return date.toISOString();
}

function nullableString(value) {
  return value === null || value === undefined ? null : String(value);
}

export function messageRowToDomain(row) {
  if (!row || typeof row !== "object") throw repositoryValidationError("Stored message row is invalid.");
  if (typeof row.id !== "string" || !row.id) throw repositoryValidationError("Stored message id is invalid.");
  if (typeof row.body !== "string") throw repositoryValidationError("Stored message body is invalid.");
  const safeBody = row.sanitized_text ?? row.body;
  return {
    id: row.id,
    bookingId: nullableString(row.booking_id),
    conversationId: nullableString(row.conversation_id),
    channel: row.channel,
    direction: row.direction,
    messageType: row.message_type,
    contentType: row.content_type || row.message_type,
    senderRole: nullableString(row.sender_role),
    senderType: nullableString(row.sender_type),
    senderIdentityRef: nullableString(row.sender_identity_ref),
    recipientIdentityRef: nullableString(row.recipient_identity_ref),
    senderChannelIdentityId: nullableString(row.sender_channel_identity_id),
    recipientChannelIdentityId: nullableString(row.recipient_channel_identity_id),
    senderLabel: nullableString(row.sender_label),
    body: safeBody,
    hasProtectedText: Boolean(row.text_protected),
    externalMessageId: nullableString(row.external_message_id),
    status: row.status,
    failureCode: nullableString(row.failure_code),
    metadata: row.metadata_json || {},
    mediaId: nullableString(row.media_id),
    dedupeKey: nullableString(row.dedupe_key),
    replyToMessageId: nullableString(row.reply_to_message_id),
    sentAt: row.sent_at ? timestampToIso(row.sent_at, "sent_at") : null,
    deliveredAt: row.delivered_at ? timestampToIso(row.delivered_at, "delivered_at") : null,
    createdAt: timestampToIso(row.created_at, "created_at"),
    updatedAt: timestampToIso(row.updated_at, "updated_at"),
  };
}

export function messageRowToLegacyRepairMessage(row) {
  const message = messageRowToDomain(row);
  return {
    id: message.id,
    role: message.senderRole === "customer" ? "customer" : message.senderRole === "admin" ? "admin" : "technician",
    author: message.senderLabel || message.senderRole || "System",
    body: message.body,
    at: message.createdAt,
  };
}
