import { repositoryValidationError } from "../../repositoryErrors.js";

function timestamp(value, field) {
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw repositoryValidationError(`Stored messaging ${field} is not a valid timestamp.`);
  return parsed.toISOString();
}

function nullable(value) {
  return value === undefined || value === null ? null : String(value);
}

export function channelIdentityRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored channel identity row is invalid.");
  return {
    id: row.id,
    customerId: row.customer_id,
    channel: row.channel,
    externalUserIdHash: row.external_user_id_hash,
    hasProtectedExternalUserId: Boolean(row.external_user_id_protected),
    hasProtectedRecipientTarget: Boolean(
      row.recipient_target_ciphertext
      && row.recipient_target_key_version
      && row.recipient_target_algorithm,
    ),
    channelMetadata: row.channel_metadata_json || {},
    verifiedAt: row.verified_at ? timestamp(row.verified_at, "channel_identity.verified_at") : null,
    createdAt: timestamp(row.created_at, "channel_identity.created_at"),
    lastSeenAt: timestamp(row.last_seen_at, "channel_identity.last_seen_at"),
  };
}

export function conversationRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored conversation row is invalid.");
  return {
    id: row.id,
    customerId: row.customer_id,
    channelIdentityId: row.channel_identity_id,
    status: row.status,
    language: nullable(row.language),
    activeIntent: nullable(row.active_intent),
    lastInboundAt: row.last_inbound_at ? timestamp(row.last_inbound_at, "conversation.last_inbound_at") : null,
    lastOutboundAt: row.last_outbound_at ? timestamp(row.last_outbound_at, "conversation.last_outbound_at") : null,
    createdAt: timestamp(row.created_at, "conversation.created_at"),
    updatedAt: timestamp(row.updated_at, "conversation.updated_at"),
    closedAt: row.closed_at ? timestamp(row.closed_at, "conversation.closed_at") : null,
  };
}

export function messageRowToMessagingDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored message row is invalid.");
  const safeText = row.sanitized_text ?? row.body ?? "";
  return {
    id: row.id,
    bookingId: nullable(row.booking_id),
    conversationId: nullable(row.conversation_id),
    channel: row.channel,
    direction: row.direction,
    contentType: row.content_type || row.message_type,
    senderType: row.sender_type,
    senderRole: nullable(row.sender_role),
    senderChannelIdentityId: nullable(row.sender_channel_identity_id),
    recipientChannelIdentityId: nullable(row.recipient_channel_identity_id),
    senderIdentityRef: nullable(row.sender_identity_ref),
    recipientIdentityRef: nullable(row.recipient_identity_ref),
    senderLabel: nullable(row.sender_label),
    body: safeText,
    hasProtectedText: Boolean(row.text_protected),
    externalMessageId: nullable(row.external_message_id),
    status: row.status,
    failureCode: nullable(row.failure_code),
    metadata: row.metadata_json || {},
    mediaId: nullable(row.media_id),
    dedupeKey: nullable(row.dedupe_key),
    replyToMessageId: nullable(row.reply_to_message_id),
    sentAt: row.sent_at ? timestamp(row.sent_at, "message.sent_at") : null,
    deliveredAt: row.delivered_at ? timestamp(row.delivered_at, "message.delivered_at") : null,
    createdAt: timestamp(row.created_at, "message.created_at"),
    updatedAt: timestamp(row.updated_at, "message.updated_at"),
  };
}

export function inboundEventRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored inbound event row is invalid.");
  return {
    id: row.id,
    channel: row.channel,
    externalEventId: nullable(row.external_event_id),
    payloadHash: row.payload_hash,
    hasProtectedPayload: Boolean(row.payload_protected),
    signatureValid: Boolean(row.signature_valid),
    processingStatus: row.processing_status,
    messageId: nullable(row.message_id),
    receivedAt: timestamp(row.received_at, "inbound_event.received_at"),
    processedAt: row.processed_at ? timestamp(row.processed_at, "inbound_event.processed_at") : null,
    failureCode: nullable(row.failure_code),
  };
}

export function outboxRowToDomain(row, { includeLeaseToken = false } = {}) {
  if (!row?.id) throw repositoryValidationError("Stored outbox row is invalid.");
  const domain = {
    id: row.id,
    messageId: nullable(row.message_id),
    conversationId: row.conversation_id,
    channel: row.channel,
    recipientIdentityId: row.recipient_identity_id,
    content: row.content_json || {},
    idempotencyKey: row.idempotency_key,
    status: row.status,
    attemptCount: Number(row.attempt_count),
    sendPhase: nullable(row.send_phase) || "not_started",
    leaseOwner: nullable(row.lease_owner),
    leaseAcquiredAt: row.lease_acquired_at ? timestamp(row.lease_acquired_at, "outbox.lease_acquired_at") : null,
    leaseExpiresAt: row.lease_expires_at ? timestamp(row.lease_expires_at, "outbox.lease_expires_at") : null,
    processingStartedAt: row.processing_started_at ? timestamp(row.processing_started_at, "outbox.processing_started_at") : null,
    availableAt: timestamp(row.available_at, "outbox.available_at"),
    externalMessageId: nullable(row.external_message_id),
    ...(row.provider_message_sequence != null ? { providerMessageSequence: Number(row.provider_message_sequence) } : {}),
    lastError: nullable(row.last_error),
    createdAt: timestamp(row.created_at, "outbox.created_at"),
    updatedAt: timestamp(row.updated_at, "outbox.updated_at"),
    sentAt: row.sent_at ? timestamp(row.sent_at, "outbox.sent_at") : null,
    deliveredAt: row.delivered_at ? timestamp(row.delivered_at, "outbox.delivered_at") : null,
  };
  if (includeLeaseToken) domain.leaseToken = nullable(row.lease_token);
  return domain;
}
