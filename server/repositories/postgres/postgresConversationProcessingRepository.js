import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { repositoryConflict, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { requiredUuid, timestamp } from "./messagingValidation.js";

const BATCH_COLUMNS = [
  "id",
  "conversation_id",
  "status",
  "processor_version",
  "first_message_id",
  "last_message_id",
  "message_count",
  "first_received_at",
  "last_received_at",
  "batch_cutoff_at",
  "attempt_count",
  "available_at",
  "claim_owner",
  "claimed_at",
  "lease_expires_at",
  "failure_code",
  "created_at",
  "updated_at",
  "completed_at",
].join(", ");

const MESSAGE_COLUMNS = ["id", "conversation_id", "created_at", "content_type", "sender_type"].join(", ");
function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function boundedLimit(value, defaultValue = 50) {
  const limit = value === undefined || value === null ? defaultValue : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Conversation processing limit must be between 1 and 500.");
  return limit;
}

function ownerValue(value) {
  if (typeof value !== "string" || value.length < 16 || value.length > 256) {
    throw repositoryValidationError("Conversation processing claim owner is invalid.");
  }
  return value;
}

function failureCode(value) {
  if (value === undefined || value === null || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  if (!/^[a-z][a-z0-9_.-]{0,199}$/.test(normalized)) return "processing_failed";
  return normalized;
}

function batchRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored conversation processing batch row is invalid.");
  return {
    id: row.id,
    conversationId: row.conversation_id,
    status: row.status,
    processorVersion: row.processor_version,
    firstMessageId: row.first_message_id,
    lastMessageId: row.last_message_id,
    messageCount: Number(row.message_count),
    firstReceivedAt: timestamp(row.first_received_at, "batch.first_received_at"),
    lastReceivedAt: timestamp(row.last_received_at, "batch.last_received_at"),
    batchCutoffAt: timestamp(row.batch_cutoff_at, "batch.batch_cutoff_at"),
    attemptCount: Number(row.attempt_count),
    availableAt: timestamp(row.available_at, "batch.available_at"),
    claimedAt: row.claimed_at ? timestamp(row.claimed_at, "batch.claimed_at") : null,
    leaseExpiresAt: row.lease_expires_at ? timestamp(row.lease_expires_at, "batch.lease_expires_at") : null,
    failureCode: row.failure_code || null,
    createdAt: timestamp(row.created_at, "batch.created_at"),
    updatedAt: timestamp(row.updated_at, "batch.updated_at"),
    completedAt: row.completed_at ? timestamp(row.completed_at, "batch.completed_at") : null,
  };
}

function messageRowToDomain(row) {
  return {
    messageId: row.id,
    conversationId: row.conversation_id,
    receivedAt: timestamp(row.created_at, "message.created_at"),
    contentType: row.content_type,
    senderType: row.sender_type,
  };
}

function normalizeMessages(messages, { allowEmpty = false } = {}) {
  if (!Array.isArray(messages) || messages.length > 500 || (!allowEmpty && messages.length < 1)) {
    throw repositoryValidationError("A conversation processing batch must contain between 1 and 500 messages.");
  }
  const normalized = messages.map((message) => ({
    messageId: requiredUuid(message?.messageId || message?.id, "messageId"),
    receivedAt: timestamp(message?.receivedAt || message?.createdAt, "receivedAt"),
  }));
  const uniqueIds = new Set(normalized.map((message) => message.messageId));
  if (uniqueIds.size !== normalized.length) throw repositoryValidationError("A conversation processing batch cannot contain duplicate messages.");
  return normalized.sort((left, right) => left.receivedAt.localeCompare(right.receivedAt) || left.messageId.localeCompare(right.messageId));
}

export function createPostgresConversationProcessingRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor)));

  async function findBatchById(id, queryExecutor = executor) {
    const result = await queryExecutor.query(`SELECT ${BATCH_COLUMNS} FROM conversation_processing_batches WHERE id = $1`, [id]);
    return result.rows[0] ? batchRowToDomain(result.rows[0]) : undefined;
  }

  async function selectBatchMessages(batchId, queryExecutor = executor) {
    const result = await queryExecutor.query(
      `SELECT m.id, m.conversation_id, m.created_at, m.content_type, m.sender_type
       FROM conversation_processing_batch_messages bm
       JOIN messages m ON m.id = bm.message_id
       WHERE bm.batch_id = $1
       ORDER BY bm.message_position ASC`,
      [batchId],
    );
    return result.rows.map(messageRowToDomain);
  }

  async function selectUnbatchedMessages(conversationId, { before, limit = 500 } = {}, queryExecutor = executor) {
    const values = [conversationId];
    let cutoff = "";
    if (before !== undefined) {
      values.push(timestamp(before, "batch cutoff"));
      cutoff = ` AND m.created_at <= $${values.length}`;
    }
    values.push(boundedLimit(limit, 500));
    const result = await queryExecutor.query(
      `SELECT ${MESSAGE_COLUMNS}
       FROM messages m
       WHERE m.conversation_id = $1
         AND m.direction = 'inbound'
         AND m.status IN ('received', 'pending')
         AND NOT EXISTS (
           SELECT 1 FROM conversation_processing_batch_messages bm WHERE bm.message_id = m.id
         )
         ${cutoff}
       ORDER BY m.created_at ASC, m.id ASC
       LIMIT $${values.length}`,
      values,
    );
    return result.rows.map(messageRowToDomain);
  }

  return Object.freeze({
    async listEligibleConversationIds({ limit = 50, now = new Date() } = {}) {
      const bounded = boundedLimit(limit);
      const at = timestamp(now, "scan time");
      return run("conversation processing candidate listing", async () => {
        const result = await executor.query(
          `WITH candidates AS (
             SELECT m.conversation_id, MIN(m.created_at) AS eligible_at
             FROM messages m
             WHERE m.conversation_id IS NOT NULL
               AND m.direction = 'inbound'
               AND m.status IN ('received', 'pending')
               AND NOT EXISTS (
                 SELECT 1 FROM conversation_processing_batch_messages bm WHERE bm.message_id = m.id
               )
             GROUP BY m.conversation_id
             UNION ALL
             SELECT b.conversation_id, MIN(b.available_at) AS eligible_at
             FROM conversation_processing_batches b
             WHERE (b.status = 'failed' AND b.available_at <= $1::timestamptz)
                OR (b.status = 'processing' AND b.lease_expires_at IS NOT NULL AND b.lease_expires_at <= $1::timestamptz)
             GROUP BY b.conversation_id
           )
           SELECT conversation_id
           FROM candidates
           GROUP BY conversation_id
           ORDER BY MIN(eligible_at) ASC, conversation_id ASC
           LIMIT $2`,
          [at, bounded],
        );
        return result.rows.map((row) => row.conversation_id);
      });
    },

    async listUnbatchedMessages(conversationId, options = {}) {
      const id = requiredUuid(conversationId, "conversationId");
      return run("unbatched conversation message listing", async () => selectUnbatchedMessages(id, options));
    },

    async hasEligibleWork(conversationId, { now = new Date() } = {}) {
      const id = requiredUuid(conversationId, "conversationId");
      const at = timestamp(now, "work check time");
      return run("conversation processing work check", async () => {
        const result = await executor.query(
          `SELECT EXISTS (
             SELECT 1 FROM messages m
             WHERE m.conversation_id = $1
               AND m.direction = 'inbound'
               AND m.status IN ('received', 'pending')
               AND NOT EXISTS (
                 SELECT 1 FROM conversation_processing_batch_messages bm WHERE bm.message_id = m.id
               )
           ) OR EXISTS (
             SELECT 1 FROM conversation_processing_batches b
             WHERE b.conversation_id = $1
               AND ((b.status = 'failed' AND b.available_at <= $2::timestamptz)
                 OR (b.status = 'processing' AND b.lease_expires_at IS NOT NULL AND b.lease_expires_at <= $2::timestamptz))
           ) AS eligible`,
          [id, at],
        );
        return Boolean(result.rows[0]?.eligible);
      });
    },

    async recoverStaleBatches({ conversationId, limit = 50, now = new Date() } = {}) {
      const at = timestamp(now, "stale batch recovery time");
      const bounded = boundedLimit(limit);
      const id = conversationId === undefined ? null : requiredUuid(conversationId, "conversationId");
      return run("stale conversation batch recovery", async () => {
        const result = await executor.query(
          `WITH stale AS (
             SELECT id
             FROM conversation_processing_batches
             WHERE status = 'processing'
               AND lease_expires_at IS NOT NULL
               AND lease_expires_at <= $1::timestamptz
               AND ($2::uuid IS NULL OR conversation_id = $2::uuid)
             ORDER BY lease_expires_at ASC, id ASC
             LIMIT $3
             FOR UPDATE SKIP LOCKED
           )
           UPDATE conversation_processing_batches b
           SET status = 'failed',
               available_at = $1,
               claim_owner = NULL,
               claimed_at = NULL,
               lease_expires_at = NULL,
               failure_code = 'stale_claim_recovered',
               updated_at = $1
           FROM stale
           WHERE b.id = stale.id
           RETURNING b.id`,
          [at, id, bounded],
        );
        return result.rows.length;
      });
    },

    async findBatchById(id) {
      const batchId = requiredUuid(id, "batchId");
      return run("conversation processing batch lookup", async () => findBatchById(batchId));
    },

    async listBatchMessages(batchId) {
      const id = requiredUuid(batchId, "batchId");
      return run("conversation processing batch message listing", async () => selectBatchMessages(id));
    },

    async claimOrCreateBatch({ conversationId, messages, cutoffAt, owner, leaseDurationMs, now = new Date() } = {}) {
      const id = requiredUuid(conversationId, "conversationId");
      const normalizedMessages = normalizeMessages(messages || [], { allowEmpty: true });
      const cutoff = timestamp(cutoffAt, "batch cutoff");
      const claimedAt = timestamp(now, "batch claim time");
      const duration = Number(leaseDurationMs);
      if (!Number.isInteger(duration) || duration < 1_000 || duration > 120_000) throw repositoryValidationError("Batch lease duration is invalid.");
      const claimOwner = ownerValue(owner);
      return atomic("conversation processing batch claim", async (queryExecutor) => {
        const failed = await queryExecutor.query(
          `SELECT ${BATCH_COLUMNS}
           FROM conversation_processing_batches
           WHERE conversation_id = $1 AND status = 'failed' AND available_at <= $2::timestamptz
           ORDER BY created_at ASC, id ASC
           LIMIT 1
           FOR UPDATE`,
          [id, claimedAt],
        );
        let row = failed.rows[0];
        if (row) {
          const updated = await queryExecutor.query(
            `UPDATE conversation_processing_batches
             SET status = 'processing', attempt_count = attempt_count + 1,
                 available_at = $2, claim_owner = $3, claimed_at = $2,
                 lease_expires_at = $2::timestamptz + ($4::integer * INTERVAL '1 millisecond'),
                 failure_code = NULL, updated_at = $2
             WHERE id = $1
             RETURNING ${BATCH_COLUMNS}`,
            [row.id, claimedAt, claimOwner, duration],
          );
          row = updated.rows[0];
          return { created: false, batch: batchRowToDomain(row), messages: await selectBatchMessages(row.id, queryExecutor) };
        }

        if (!normalizedMessages.length) throw repositoryConflict("No eligible conversation messages remain for a new processing batch.");
        const batchId = randomUUID();
        const first = normalizedMessages[0];
        const last = normalizedMessages[normalizedMessages.length - 1];
        const inserted = await queryExecutor.query(
          `INSERT INTO conversation_processing_batches (
             id, conversation_id, status, first_message_id, last_message_id,
             message_count, first_received_at, last_received_at, batch_cutoff_at,
             attempt_count, available_at, claim_owner, claimed_at, lease_expires_at,
             created_at, updated_at
           ) VALUES ($1, $2, 'processing', $3, $4, $5, $6, $7, $8, 1, $9, $10, $9,
                     $9::timestamptz + ($11::integer * INTERVAL '1 millisecond'), $9, $9)
           RETURNING ${BATCH_COLUMNS}`,
          [batchId, id, first.messageId, last.messageId, normalizedMessages.length, first.receivedAt, last.receivedAt, cutoff, claimedAt, claimOwner, duration],
        );
        row = inserted.rows[0];
        for (const [position, message] of normalizedMessages.entries()) {
          await queryExecutor.query(
            `INSERT INTO conversation_processing_batch_messages (
               batch_id, conversation_id, message_id, message_position, received_at
             ) VALUES ($1, $2, $3, $4, $5)`,
            [batchId, id, message.messageId, position, message.receivedAt],
          );
        }
        return { created: true, batch: batchRowToDomain(row), messages: normalizedMessages.map((message) => ({ ...message, conversationId: id, contentType: null, senderType: null })) };
      });
    },

    async completeBatch(batchId, owner, { completedAt = new Date() } = {}) {
      const id = requiredUuid(batchId, "batchId");
      const claimOwner = ownerValue(owner);
      const at = timestamp(completedAt, "batch completion time");
      return run("conversation processing batch completion", async () => {
        const result = await executor.query(
          `UPDATE conversation_processing_batches
           SET status = 'ready_for_agent', completed_at = $2,
               claim_owner = NULL, claimed_at = NULL, lease_expires_at = NULL,
               updated_at = $2
           WHERE id = $1 AND status = 'processing' AND claim_owner = $3
           RETURNING ${BATCH_COLUMNS}`,
          [id, at, claimOwner],
        );
        if (!result.rows[0]) throw repositoryConflict("Conversation processing batch ownership was lost before completion.");
        return batchRowToDomain(result.rows[0]);
      });
    },

    async failBatch(batchId, owner, { failureCode: rawFailureCode, retryAt = new Date(), updatedAt = new Date() } = {}) {
      const id = requiredUuid(batchId, "batchId");
      const claimOwner = ownerValue(owner);
      const availableAt = timestamp(retryAt, "batch retry time");
      const at = timestamp(updatedAt, "batch failure time");
      return run("conversation processing batch failure", async () => {
        const result = await executor.query(
          `UPDATE conversation_processing_batches
           SET status = 'failed', available_at = $2, failure_code = $4,
               claim_owner = NULL, claimed_at = NULL, lease_expires_at = NULL,
               updated_at = $3
           WHERE id = $1 AND status = 'processing' AND claim_owner = $5
           RETURNING ${BATCH_COLUMNS}`,
          [id, availableAt, at, failureCode(rawFailureCode), claimOwner],
        );
        if (!result.rows[0]) throw repositoryConflict("Conversation processing batch ownership was lost before failure recovery.");
        return batchRowToDomain(result.rows[0]);
      });
    },

    async getMetrics({ now = new Date() } = {}) {
      const at = timestamp(now, "processing metrics time");
      return run("conversation processing metrics", async () => {
        const result = await executor.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'processing')::integer AS processing,
             COUNT(*) FILTER (WHERE status = 'ready_for_agent')::integer AS ready_for_agent,
             COUNT(*) FILTER (WHERE status = 'failed')::integer AS failed,
             COUNT(*) FILTER (WHERE status = 'failed' AND available_at <= $1::timestamptz)::integer AS eligible_failed,
             MAX(completed_at) AS last_completed_at
           FROM conversation_processing_batches`,
          [at],
        );
        const row = result.rows[0] || {};
        return {
          processing: Number(row.processing || 0),
          readyForAgent: Number(row.ready_for_agent || 0),
          failed: Number(row.failed || 0),
          eligibleFailed: Number(row.eligible_failed || 0),
          lastCompletedAt: row.last_completed_at ? timestamp(row.last_completed_at, "last completed batch") : null,
        };
      });
    },
  });
}
