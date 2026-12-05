import { randomUUID } from "node:crypto";
import { repositoryConflict, repositoryNotFound, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { withTransaction } from "../../db/transaction.js";
import { TELEGRAM_CONSENT_NOTICE_VERSION } from "./postgresTelegramConsentRepository.js";
import { outboxRowToDomain } from "./mappers/messagingMapper.js";
import {
  CHANNELS,
  OUTBOX_STATUSES,
  jsonObject,
  nullableString,
  requiredChoice,
  requiredString,
  requiredUuid,
  sanitizeFailure,
  timestamp,
} from "./messagingValidation.js";

const MAX_LEASE_DURATION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LEASE_DURATION_MS = 30 * 1000;
const DEFAULT_MAX_ATTEMPTS = 100;
const DEFAULT_LEASE_OWNER = "outbox-repository";
const RECIPIENT_TARGET_KEY_PATTERN = /^(?:recipient(?:external|target)|external(?:user|chat)|chatId|phoneNumber)$/i;

const COLUMNS = [
  "id",
  "message_id",
  "conversation_id",
  "channel",
  "recipient_identity_id",
  "content_json",
  "idempotency_key",
  "status",
  "attempt_count",
  "available_at",
  "external_message_id",
  "last_error",
  "created_at",
  "updated_at",
  "sent_at",
  "delivered_at",
  "lease_token",
  "lease_owner",
  "lease_acquired_at",
  "lease_expires_at",
  "processing_started_at",
  "send_phase",
  "provider_message_sequence",
].join(", ");
const QUALIFIED_COLUMNS = COLUMNS.split(", ").map((column) => `outbox.${column}`).join(", ");

const TRANSITIONS = Object.freeze({
  pending: new Set(["failed", "dead_letter"]),
  processing: new Set(["sent", "failed", "dead_letter"]),
  failed: new Set(["pending", "dead_letter"]),
  sent: new Set(["delivered", "read"]),
  delivered: new Set(["read"]),
  read: new Set(),
  dead_letter: new Set(),
});

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function boundedLimit(value, defaultValue = 100) {
  const limit = value === undefined || value === null ? defaultValue : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Outbox list limit must be between 1 and 500.");
  return limit;
}

function maxAttempts(value = DEFAULT_MAX_ATTEMPTS) {
  const attempts = Number(value);
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 100) throw repositoryValidationError("Outbox maxAttempts must be between 1 and 100.");
  return attempts;
}

function leaseDurationMs(value = DEFAULT_LEASE_DURATION_MS) {
  const duration = Number(value);
  if (!Number.isInteger(duration) || duration < 1_000 || duration > MAX_LEASE_DURATION_MS) {
    throw repositoryValidationError("Outbox lease duration must be between 1000 and 86400000 milliseconds.");
  }
  return duration;
}

function leaseOwner(value = DEFAULT_LEASE_OWNER) {
  return requiredString(value, "leaseOwner", 128);
}

function leaseToken(value) {
  return requiredUuid(value, "leaseToken");
}

function idempotencyKey(value) {
  const key = requiredString(value, "idempotencyKey", 256);
  if (!/^[A-Za-z0-9][A-Za-z0-9:._~-]{0,255}$/.test(key)) throw repositoryValidationError("idempotencyKey has an invalid format.");
  return key;
}

function assertNoRecipientTarget(value, path = "content") {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertNoRecipientTarget(entry, `${path}[${index}]`));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (RECIPIENT_TARGET_KEY_PATTERN.test(key)) {
      throw repositoryValidationError(`${path}.` + key + " must not contain a provider recipient target.");
    }
    assertNoRecipientTarget(child, `${path}.` + key);
  }
}

function outboxValues(input = {}) {
  const status = requiredChoice(input.status || "pending", OUTBOX_STATUSES, "outbox status");
  if (status !== "pending") throw repositoryValidationError("New outbox messages must start in pending status.");
  const createdAt = timestamp(input.createdAt, "createdAt");
  const content = jsonObject(input.content, "content", 32_000);
  assertNoRecipientTarget(content);
  return {
    id: requiredUuid(input.id || randomUUID(), "outbox id"),
    messageId: requiredUuid(input.messageId, "messageId"),
    conversationId: requiredUuid(input.conversationId, "conversationId"),
    channel: requiredChoice(input.channel, CHANNELS, "channel"),
    recipientIdentityId: requiredUuid(input.recipientIdentityId, "recipientIdentityId"),
    content,
    idempotencyKey: idempotencyKey(input.idempotencyKey),
    availableAt: timestamp(input.availableAt, "availableAt", new Date(createdAt)),
    createdAt,
    updatedAt: timestamp(input.updatedAt, "updatedAt", new Date(createdAt)),
  };
}

function assertTransition(current, next) {
  if (!OUTBOX_STATUSES.has(next)) throw repositoryValidationError("Outbox status is unsupported.");
  if (!TRANSITIONS[current]?.has(next)) throw repositoryConflict(`Outbox message cannot transition from ${current} to ${next}.`);
}

function leaseExpiry(now, duration) {
  return new Date(new Date(now).getTime() + duration).toISOString();
}

function sameUuid(left, right) {
  return String(left || "").toLowerCase() === String(right || "").toLowerCase();
}

function assertActiveLease(current, token, now) {
  if (current.status !== "processing" || !current.lease_token) {
    throw repositoryConflict("The Outbox message is not owned by an active processing lease.");
  }
  if (!sameUuid(current.lease_token, token)) {
    throw repositoryConflict("The Outbox lease token does not match its owner.");
  }
  if (current.lease_expires_at && new Date(current.lease_expires_at).getTime() <= new Date(now).getTime()) {
    throw repositoryConflict("The Outbox processing lease has expired.");
  }
}

function finalPhase(current, nextStatus) {
  if (["sent", "delivered", "read"].includes(nextStatus)) return "provider_accepted";
  if (nextStatus === "pending") return "not_started";
  if (["failed", "dead_letter"].includes(nextStatus)) {
    return current.send_phase === "outcome_unknown" ? "outcome_unknown" : "not_started";
  }
  return current.send_phase || "not_started";
}

export function createPostgresOutboxRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : withTransaction(pool, callback)));

  async function selectById(id, { forUpdate = false } = {}, queryExecutor = executor) {
    const result = await queryExecutor.query(
      `SELECT ${COLUMNS} FROM outbox_messages WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
      [id],
    );
    return result.rows[0] ? outboxRowToDomain(result.rows[0]) : undefined;
  }

  async function selectByKey(key, queryExecutor = executor) {
    const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM outbox_messages WHERE idempotency_key = $1`, [key]);
    return result.rows[0] ? outboxRowToDomain(result.rows[0]) : undefined;
  }

  async function selectCurrent(id, queryExecutor) {
    const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM outbox_messages WHERE id = $1 FOR UPDATE`, [id]);
    if (!result.rows[0]) throw repositoryNotFound("Outbox message");
    return result.rows[0];
  }

  async function assertCanonicalMessage(values, queryExecutor = executor) {
    const result = await queryExecutor.query(
      `SELECT id, direction, channel, conversation_id, recipient_channel_identity_id
       FROM messages WHERE id = $1`,
      [values.messageId],
    );
    const message = result.rows[0];
    if (!message) throw repositoryNotFound("Canonical outbound message");
    if (message.direction !== "outbound"
      || message.channel !== values.channel
      || message.conversation_id !== values.conversationId
      || !sameUuid(message.recipient_channel_identity_id, values.recipientIdentityId)) {
      throw repositoryConflict("The Outbox row must reference its canonical outbound message and recipient.");
    }
  }

  async function updateCanonicalMessageAccepted(current, externalId, acceptedAt, queryExecutor) {
    const result = await queryExecutor.query(
      `SELECT id, direction, channel, conversation_id, recipient_channel_identity_id,
              status, external_message_id
       FROM messages WHERE id = $1 FOR UPDATE`,
      [current.message_id],
    );
    const message = result.rows[0];
    if (!message) throw repositoryNotFound("Canonical outbound message");
    if (message.direction !== "outbound"
      || message.channel !== current.channel
      || message.conversation_id !== current.conversation_id
      || !sameUuid(message.recipient_channel_identity_id, current.recipient_identity_id)) {
      throw repositoryConflict("The Outbox canonical message relationship is invalid.");
    }
    if (["sent", "delivered", "read", "dead_letter"].includes(message.status)) {
      throw repositoryConflict("The canonical outbound message is already finalized.");
    }
    if (message.external_message_id !== null && message.external_message_id !== externalId) {
      throw repositoryConflict("The canonical outbound external message ID is immutable once recorded.");
    }
    await queryExecutor.query(
      `UPDATE messages
       SET status = 'sent', external_message_id = COALESCE(external_message_id, $2),
           failure_code = NULL, sent_at = COALESCE(sent_at, $3), updated_at = $3
       WHERE id = $1`,
      [current.message_id, externalId, acceptedAt],
    );
  }

  async function markCanonicalMessageFailure(messageId, failureCode, updatedAt, queryExecutor) {
    const safeFailure = String(failureCode || "delivery_failed").slice(0, 200);
    await queryExecutor.query(
      `UPDATE messages
       SET status = 'failed', failure_code = $2, updated_at = $3
       WHERE id = $1 AND direction = 'outbound'`,
      [messageId, safeFailure, updatedAt],
    );
  }

  async function assertRecipientBelongsToConversation(values, queryExecutor = executor) {
    const result = await queryExecutor.query(
      `SELECT c.customer_id AS conversation_customer_id, ci.customer_id AS identity_customer_id, ci.channel
       FROM conversations c JOIN channel_identities ci ON ci.id = $2
       WHERE c.id = $1`,
      [values.conversationId, values.recipientIdentityId],
    );
    const row = result.rows[0];
    if (!row) throw repositoryNotFound("Conversation or recipient identity");
    if (row.conversation_customer_id !== row.identity_customer_id
      && !(row.conversation_customer_id === null && row.identity_customer_id === null)) {
      throw repositoryConflict("The Outbox recipient does not belong to the conversation and channel.");
    }
    if (row.channel !== values.channel) throw repositoryConflict("The Outbox recipient does not belong to the conversation and channel.");
  }

  async function claimLockedRow(id, { now, owner, duration, attempts }, queryExecutor) {
    const currentResult = await queryExecutor.query(`SELECT ${COLUMNS} FROM outbox_messages WHERE id = $1 FOR UPDATE`, [id]);
    const current = currentResult.rows[0];
    if (!current) return undefined;
    if (!(["pending", "failed"].includes(current.status)
      && current.send_phase === "not_started"
      && current.external_message_id === null
      && new Date(current.available_at).getTime() <= new Date(now).getTime()
      && Number(current.attempt_count) < attempts)) return undefined;

    const token = randomUUID();
    const result = await queryExecutor.query(
      `UPDATE outbox_messages
       SET status = 'processing',
           attempt_count = attempt_count + 1,
           lease_token = $2,
           lease_owner = $3,
           lease_acquired_at = $1,
           lease_expires_at = $4,
           processing_started_at = COALESCE(processing_started_at, $1),
           send_phase = 'claimed',
           updated_at = $1
       WHERE id = $5
       RETURNING ${COLUMNS}`,
      [now, token, owner, leaseExpiry(now, duration), id],
    );
    return result.rows[0] ? { outbox: outboxRowToDomain(result.rows[0], { includeLeaseToken: true }), leaseToken: token } : undefined;
  }

  async function updateOutboxStatus(id, status, {
    externalMessageId,
    failureCode,
    availableAt,
    sentAt,
    deliveredAt,
    leaseToken: suppliedLeaseToken,
    updatedAt = new Date(),
  } = {}) {
    const outboxId = requiredUuid(id, "outbox id");
    const nextStatus = requiredChoice(status, OUTBOX_STATUSES, "outbox status");
    if (nextStatus === "processing") throw repositoryConflict("Processing status requires an Outbox claim with a lease token.");
    const now = timestamp(updatedAt, "updatedAt");
    return atomic("outbox status update", async (queryExecutor) => {
      const current = await selectCurrent(outboxId, queryExecutor);
      assertTransition(current.status, nextStatus);
      if (current.status === "processing") assertActiveLease(current, leaseToken(suppliedLeaseToken), now);
      const nextExternalId = externalMessageId === undefined
        ? current.external_message_id
        : nullableString(externalMessageId, "externalMessageId", 512);
      if (current.external_message_id !== null && nextExternalId !== current.external_message_id) {
        throw repositoryConflict("The Outbox external message ID is immutable once recorded.");
      }
      if (["sent", "delivered", "read"].includes(nextStatus) && !nextExternalId) {
        throw repositoryConflict("A provider-accepted Outbox message must have an external message ID.");
      }
      const nextFailure = nextStatus === "failed" || nextStatus === "dead_letter"
        ? sanitizeFailure(failureCode) || current.last_error || "delivery_failed"
        : null;
      const nextAvailable = availableAt === undefined ? current.available_at : timestamp(availableAt, "availableAt");
      const nextSentAt = ["sent", "delivered", "read"].includes(nextStatus)
        ? timestamp(sentAt, "sentAt", current.sent_at || new Date(now))
        : current.sent_at;
      const nextDeliveredAt = ["delivered", "read"].includes(nextStatus)
        ? timestamp(deliveredAt, "deliveredAt", current.delivered_at || new Date(now))
        : current.delivered_at;
      const phase = finalPhase(current, nextStatus);
      const result = await queryExecutor.query(
        `UPDATE outbox_messages
         SET status = $2,
             external_message_id = $3,
             last_error = $4,
             available_at = $5,
             sent_at = $6,
             delivered_at = $7,
             send_phase = $8,
             lease_token = NULL,
             lease_owner = NULL,
             lease_acquired_at = NULL,
             lease_expires_at = NULL,
             updated_at = $9
         WHERE id = $1
         RETURNING ${COLUMNS}`,
        [outboxId, nextStatus, nextExternalId, nextFailure, nextAvailable, nextSentAt, nextDeliveredAt, phase, now],
      );
      if (nextStatus === "dead_letter") {
        await markCanonicalMessageFailure(current.message_id, nextFailure, now, queryExecutor);
      }
      return outboxRowToDomain(result.rows[0]);
    });
  }

  const repository = Object.freeze({
    async createOutboxMessage(input) {
      const values = outboxValues(input);
      return run("outbox message creation", async () => {
        await assertCanonicalMessage(values);
        await assertRecipientBelongsToConversation(values);
        // Concurrent identical requests can first collide on the active-message
        // index; resolve the durable idempotency row below after any unique conflict.
        const inserted = await executor.query(
          `INSERT INTO outbox_messages (
             id, message_id, conversation_id, channel, recipient_identity_id, content_json,
             idempotency_key, status, available_at, created_at, updated_at, send_phase
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10, 'not_started')
           ON CONFLICT DO NOTHING
           RETURNING ${COLUMNS}`,
          [values.id, values.messageId, values.conversationId, values.channel, values.recipientIdentityId, values.content,
            values.idempotencyKey, values.availableAt, values.createdAt, values.updatedAt],
        );
        if (inserted.rows[0]) return { created: true, outbox: outboxRowToDomain(inserted.rows[0]) };
        const existing = await selectByKey(values.idempotencyKey);
        if (!existing) throw repositoryConflict("The Outbox message could not be resolved after a concurrent insert.");
        if (existing.messageId !== values.messageId
          || existing.conversationId !== values.conversationId
          || existing.recipientIdentityId !== values.recipientIdentityId) {
          throw repositoryConflict("The Outbox idempotency key is bound to different delivery data.", {
            details: { retryableReplay: true },
          });
        }
        return { created: false, outbox: existing };
      });
    },

    async findOutboxMessageById(id) {
      const outboxId = requiredUuid(id, "outbox id");
      return run("outbox lookup", async () => selectById(outboxId));
    },

    async findOutboxMessageByIdempotencyKey(key) {
      const normalizedKey = idempotencyKey(key);
      return run("outbox idempotency lookup", async () => selectByKey(normalizedKey));
    },

    async findOutboxDeliveryContext(id) {
      const outboxId = requiredUuid(id, "outbox id");
      return run("outbox delivery context lookup", async () => {
        const result = await executor.query(
          `SELECT ${QUALIFIED_COLUMNS},
                  message.id AS canonical_message_id,
                  message.conversation_id AS canonical_message_conversation_id,
                  message.channel AS canonical_message_channel,
                  message.direction AS canonical_message_direction,
                  message.content_type AS canonical_message_content_type,
                  message.recipient_channel_identity_id AS canonical_message_recipient_identity_id,
                  message.status AS canonical_message_status,
                  message.body AS canonical_message_body,
                  message.sanitized_text AS canonical_message_sanitized_text,
                  message.metadata_json AS canonical_message_metadata,
                  identity.recipient_target_ciphertext,
                  identity.recipient_target_key_version,
                  identity.recipient_target_algorithm,
                  identity.recipient_target_updated_at,
                  identity.channel_metadata_json->>'sessionName' AS recipient_session_name,
                  identity.channel_metadata_json->>'botScope' AS recipient_bot_scope
           FROM outbox_messages outbox
           JOIN messages message ON message.id = outbox.message_id
           JOIN channel_identities identity ON identity.id = outbox.recipient_identity_id
           WHERE outbox.id = $1`,
          [outboxId],
        );
        const row = result.rows[0];
        if (!row) return undefined;
        return {
          outbox: outboxRowToDomain(row),
          message: {
            id: row.canonical_message_id,
            conversationId: row.canonical_message_conversation_id,
            channel: row.canonical_message_channel,
            direction: row.canonical_message_direction,
            contentType: row.canonical_message_content_type,
            recipientChannelIdentityId: row.canonical_message_recipient_identity_id,
            status: row.canonical_message_status,
            text: row.canonical_message_sanitized_text ?? row.canonical_message_body,
            metadata: row.canonical_message_metadata || {},
          },
          recipientTarget: row.recipient_target_ciphertext && row.recipient_target_key_version && row.recipient_target_algorithm
            ? {
              identityId: row.recipient_identity_id,
              channel: row.channel,
              ciphertext: row.recipient_target_ciphertext,
              keyVersion: row.recipient_target_key_version,
              algorithm: row.recipient_target_algorithm,
              updatedAt: timestamp(row.recipient_target_updated_at, "recipientTarget.updatedAt"),
              ...(row.recipient_bot_scope ? { botScope: row.recipient_bot_scope } : {}),
              ...(typeof row.recipient_session_name === "string" && row.recipient_session_name.trim()
                ? { sessionName: row.recipient_session_name.trim() }
                : {}),
            }
            : null,
        };
      });
    },

    async listAvailableOutbox({ limit, availableAt = new Date(), maxAttemptCount = DEFAULT_MAX_ATTEMPTS } = {}) {
      const bounded = boundedLimit(limit);
      const available = timestamp(availableAt, "availableAt");
      const attempts = maxAttempts(maxAttemptCount);
      return run("available Outbox listing", async () => {
        const result = await executor.query(
          `SELECT ${COLUMNS} FROM outbox_messages
           WHERE status IN ('pending', 'failed')
             AND send_phase = 'not_started'
             AND external_message_id IS NULL
             AND attempt_count < $1
             AND available_at <= $2
           ORDER BY available_at ASC, created_at ASC, id ASC LIMIT $3`,
          [attempts, available, bounded],
        );
        return result.rows.map(outboxRowToDomain);
      });
    },

    async getOutboxDeliveryMetrics({ maxAttemptCount = DEFAULT_MAX_ATTEMPTS } = {}) {
      const attempts = maxAttempts(maxAttemptCount);
      return run("Outbox delivery metrics lookup", async () => {
        const result = await executor.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'pending')::integer AS pending_count,
             COUNT(*) FILTER (
               WHERE status IN ('pending', 'failed')
                 AND send_phase = 'not_started'
                 AND external_message_id IS NULL
                 AND attempt_count < $1
                 AND available_at <= CURRENT_TIMESTAMP
             )::integer AS eligible_count,
             COUNT(*) FILTER (WHERE status = 'processing')::integer AS processing_count,
             COUNT(*) FILTER (WHERE status = 'processing' AND send_phase = 'claimed' AND lease_expires_at <= CURRENT_TIMESTAMP)::integer AS stale_pre_send_count,
             COUNT(*) FILTER (WHERE send_phase = 'outcome_unknown')::integer AS outcome_unknown_count,
             COUNT(*) FILTER (WHERE status = 'dead_letter')::integer AS dead_letter_count
           FROM outbox_messages`,
          [attempts],
        );
        const row = result.rows[0] || {};
        return {
          pending: Number(row.pending_count || 0),
          eligible: Number(row.eligible_count || 0),
          processing: Number(row.processing_count || 0),
          stalePreSend: Number(row.stale_pre_send_count || 0),
          outcomeUnknown: Number(row.outcome_unknown_count || 0),
          deadLetter: Number(row.dead_letter_count || 0),
        };
      });
    },

    async claimAvailableOutbox({ limit, now = new Date(), leaseOwner: ownerInput, leaseDurationMs: durationInput, maxAttemptCount } = {}) {
      const bounded = boundedLimit(limit);
      const claimedAt = timestamp(now, "now");
      const owner = leaseOwner(ownerInput);
      const duration = leaseDurationMs(durationInput);
      const attempts = maxAttempts(maxAttemptCount);
      return atomic("Outbox claim", async (queryExecutor) => {
        const result = await queryExecutor.query(
          `SELECT id FROM outbox_messages
           WHERE status IN ('pending', 'failed')
             AND send_phase = 'not_started'
             AND external_message_id IS NULL
             AND attempt_count < $1
             AND available_at <= $2
           ORDER BY available_at ASC, created_at ASC, id ASC
           FOR UPDATE SKIP LOCKED LIMIT $3`,
          [attempts, claimedAt, bounded],
        );
        const claimed = [];
        for (const row of result.rows) {
          const value = await claimLockedRow(row.id, { now: claimedAt, owner, duration, attempts }, queryExecutor);
          if (value) claimed.push(value.outbox);
        }
        return claimed;
      });
    },

    async claimOutboxMessage(id, { now = new Date(), leaseOwner: ownerInput, leaseDurationMs: durationInput, maxAttemptCount } = {}) {
      const outboxId = requiredUuid(id, "outbox id");
      const claimedAt = timestamp(now, "now");
      const owner = leaseOwner(ownerInput);
      const duration = leaseDurationMs(durationInput);
      const attempts = maxAttempts(maxAttemptCount);
      return atomic("Outbox message claim", async (queryExecutor) => {
        const value = await claimLockedRow(outboxId, { now: claimedAt, owner, duration, attempts }, queryExecutor);
        return value?.outbox;
      });
    },

    async markOutboxSubmissionStarted(id, suppliedLeaseToken, { startedAt = new Date() } = {}) {
      const outboxId = requiredUuid(id, "outbox id");
      const token = leaseToken(suppliedLeaseToken);
      const started = timestamp(startedAt, "startedAt");
      return atomic("Outbox submission phase update", async (queryExecutor) => {
        const current = await selectCurrent(outboxId, queryExecutor);
        assertActiveLease(current, token, started);
        if (current.send_phase !== "claimed") throw repositoryConflict("Outbox submission can start only from the claimed phase.");
        if (current.channel === "telegram") {
          await queryExecutor.query("SET LOCAL lock_timeout='12s'");
          const eligibility = await queryExecutor.query(
            `SELECT consent.status AS consent_status, consent.notice_version, consent.notice_outbox_id, consent.last_command_sequence,
                    conversation.status AS conversation_status, conversation.automation_generation::text AS automation_generation, message.sender_type, message.metadata_json,
                    EXISTS(SELECT 1 FROM bookai_human_replies reply WHERE reply.outbox_id=$4 AND reply.conversation_id=conversation.id
                      AND reply.message_id=message.id AND reply.consent_epoch=consent.last_command_sequence::text AND reply.automation_generation=conversation.automation_generation::text) AS manual_reply
              FROM telegram_customer_consents consent
              JOIN conversations conversation ON conversation.channel_identity_id = consent.identity_id
              JOIN messages message ON message.conversation_id = conversation.id AND message.id = $3
              WHERE consent.identity_id = $1 AND conversation.id = $2
              FOR UPDATE OF consent, conversation`, [current.recipient_identity_id, current.conversation_id, current.message_id,current.id],
          );
          const row = eligibility.rows[0];
          const notice = row?.sender_type === "system" && row?.metadata_json?.control === "consent_notice";
          const humanControl=row?.metadata_json?.control==="human_reply";
          const manual = row?.sender_type==="staff"&&humanControl&&row.manual_reply;
          const allowedStatus=humanControl?manual&&row.conversation_status==="paused_for_human":row?.conversation_status==="active";
          const authorized = allowedStatus && row?.notice_version === TELEGRAM_CONSENT_NOTICE_VERSION
            && (notice ? row.consent_status === "pending" && row.notice_outbox_id === current.id : row.consent_status === "granted" && row.metadata_json?.consentEpoch === String(row.last_command_sequence)
              && (row.metadata_json?.automationGeneration ?? "0") === row.automation_generation);
          if (!authorized) throw repositoryConflict("Telegram customer delivery is not authorized.", {
            details: { reason: "telegram_delivery_not_authorized" },
          });
        }
        const result = await queryExecutor.query(
          `UPDATE outbox_messages
           SET send_phase = 'submission_started', processing_started_at = $2, updated_at = $2
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [outboxId, started],
        );
        return outboxRowToDomain(result.rows[0]);
      });
    },

    async completeOutboxAccepted(id, suppliedLeaseToken, externalMessageId, { acceptedAt = new Date(), providerMessageSequence } = {}) {
      const outboxId = requiredUuid(id, "outbox id");
      const token = leaseToken(suppliedLeaseToken);
      const externalId = requiredString(externalMessageId, "externalMessageId", 512);
      const accepted = timestamp(acceptedAt, "acceptedAt");
      return atomic("Outbox provider acceptance", async (queryExecutor) => {
        const current = await selectCurrent(outboxId, queryExecutor);
        assertActiveLease(current, token, accepted);
        if (current.send_phase !== "submission_started") throw repositoryConflict("Provider acceptance requires the submission-started phase.");
        if (current.channel === "telegram" && (!Number.isSafeInteger(providerMessageSequence) || providerMessageSequence < 1)) {
          throw repositoryValidationError("Telegram acceptance requires an exact provider message sequence.");
        }
        if (current.channel !== "telegram" && providerMessageSequence !== undefined) throw repositoryValidationError("Provider sequence is not valid for this channel.");

        if (current.external_message_id !== null && current.external_message_id !== externalId) {
          throw repositoryConflict("The Outbox external message ID is immutable once recorded.");
        }
        await updateCanonicalMessageAccepted(current, externalId, accepted, queryExecutor);
        const result = await queryExecutor.query(
          `UPDATE outbox_messages
           SET status = 'sent',
               send_phase = 'provider_accepted',
               external_message_id = COALESCE(external_message_id, $2),
               provider_message_sequence = $4,
               last_error = NULL,
               sent_at = COALESCE(sent_at, $3),
               lease_token = NULL,
               lease_owner = NULL,
               lease_acquired_at = NULL,
               lease_expires_at = NULL,
               updated_at = $3
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [outboxId, externalId, accepted, providerMessageSequence ?? null],
        );
        return outboxRowToDomain(result.rows[0]);
      });
    },

    async rescheduleOutboxTransient(id, suppliedLeaseToken, failureCode, { retryAt = new Date(), updatedAt = new Date() } = {}) {
      const outboxId = requiredUuid(id, "outbox id");
      const token = leaseToken(suppliedLeaseToken);
      const available = timestamp(retryAt, "retryAt");
      const updated = timestamp(updatedAt, "updatedAt");
      const failure = sanitizeFailure(failureCode) || "delivery_transient_failure";
      return atomic("Outbox transient failure reschedule", async (queryExecutor) => {
        const current = await selectCurrent(outboxId, queryExecutor);
        assertActiveLease(current, token, updated);
        if (!["claimed", "submission_started"].includes(current.send_phase)) {
          throw repositoryConflict("Only a pre-acceptance Outbox attempt can be rescheduled.");
        }
        const result = await queryExecutor.query(
          `UPDATE outbox_messages
           SET status = 'failed', send_phase = 'not_started', last_error = $2, available_at = $3,
               lease_token = NULL, lease_owner = NULL, lease_acquired_at = NULL, lease_expires_at = NULL,
               updated_at = $4
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [outboxId, failure, available, updated],
        );
        await markCanonicalMessageFailure(current.message_id, failure, updated, queryExecutor);
        return outboxRowToDomain(result.rows[0]);
      });
    },

    async markOutboxOutcomeUnknown(id, suppliedLeaseToken, { failureCode = "provider_outcome_unknown", updatedAt = new Date() } = {}) {
      const outboxId = requiredUuid(id, "outbox id");
      const token = leaseToken(suppliedLeaseToken);
      const updated = timestamp(updatedAt, "updatedAt");
      const failure = sanitizeFailure(failureCode) || "provider_outcome_unknown";
      return atomic("Outbox unknown provider outcome", async (queryExecutor) => {
        const current = await selectCurrent(outboxId, queryExecutor);
        assertActiveLease(current, token, updated);
        if (current.send_phase !== "submission_started") {
          throw repositoryConflict("An unknown provider outcome requires the submission-started phase.");
        }
        const result = await queryExecutor.query(
          `UPDATE outbox_messages
           SET status = 'failed', send_phase = 'outcome_unknown', last_error = $2, available_at = $3,
               lease_token = NULL, lease_owner = NULL, lease_acquired_at = NULL, lease_expires_at = NULL,
               updated_at = $3
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [outboxId, failure, updated],
        );
        await markCanonicalMessageFailure(current.message_id, failure, updated, queryExecutor);
        return outboxRowToDomain(result.rows[0]);
      });
    },

    async recoverExpiredOutboxLeases({ limit, now = new Date() } = {}) {
      const bounded = boundedLimit(limit);
      const recoveredAt = timestamp(now, "now");
      return atomic("expired Outbox lease recovery", async (queryExecutor) => {
        const result = await queryExecutor.query(
          `SELECT ${COLUMNS} FROM outbox_messages
           WHERE status = 'processing' AND lease_expires_at <= $1
           ORDER BY lease_expires_at ASC, id ASC
           FOR UPDATE SKIP LOCKED LIMIT $2`,
          [recoveredAt, bounded],
        );
        const recovered = [];
        for (const current of result.rows) {
          const beforeSubmission = current.send_phase === "claimed";
          const nextStatus = beforeSubmission ? "pending" : "failed";
          const nextPhase = beforeSubmission ? "not_started" : "outcome_unknown";
          const failure = beforeSubmission ? "lease_expired_before_submission" : "provider_outcome_unknown";
          const updated = await queryExecutor.query(
            `UPDATE outbox_messages
             SET status = $2, send_phase = $3, last_error = $4, available_at = $5,
                 lease_token = NULL, lease_owner = NULL, lease_acquired_at = NULL, lease_expires_at = NULL,
                 updated_at = $5
             WHERE id = $1 RETURNING ${COLUMNS}`,
            [current.id, nextStatus, nextPhase, failure, recoveredAt],
          );
          if (!beforeSubmission) await markCanonicalMessageFailure(current.message_id, failure, recoveredAt, queryExecutor);
          recovered.push({
            ...outboxRowToDomain(updated.rows[0]),
            recovery: beforeSubmission ? "requeued_before_submission" : "held_for_outcome_reconciliation",
          });
        }
        return recovered;
      });
    },

    async updateOutboxStatus(id, status, options = {}) {
      return updateOutboxStatus(id, status, options);
    },

    async markOutboxSent(id, externalMessageId, { leaseToken: suppliedLeaseToken, acceptedAt } = {}) {
      return repository.completeOutboxAccepted(id, suppliedLeaseToken, externalMessageId, { acceptedAt });
    },

    async markOutboxDelivered(id, options = {}) {
      return updateOutboxStatus(id, "delivered", options);
    },

    async markOutboxFailed(id, failureCode, { retryAt, deadLetter = false, leaseToken: suppliedLeaseToken, ...options } = {}) {
      if (!deadLetter && suppliedLeaseToken) {
        return repository.rescheduleOutboxTransient(id, suppliedLeaseToken, failureCode, { ...options, retryAt });
      }
      return updateOutboxStatus(id, deadLetter ? "dead_letter" : "failed", {
        ...options,
        leaseToken: suppliedLeaseToken,
        failureCode,
        availableAt: retryAt,
      });
    },

    async markOutboxDeadLetter(id, failureCode, { leaseToken: suppliedLeaseToken, ...options } = {}) {
      return updateOutboxStatus(id, "dead_letter", { ...options, leaseToken: suppliedLeaseToken, failureCode });
    },
  });
  return repository;
}
