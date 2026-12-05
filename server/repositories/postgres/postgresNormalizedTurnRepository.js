import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { repositoryConflict, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { timestamp } from "./messagingValidation.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TURN_COLUMNS = [
  "id", "conversation_id", "processing_batch_id", "status", "first_message_at", "last_message_at",
  "quiet_window_until", "maximum_wait_until", "presence_extension_until", "latest_presence_kind",
  "latest_presence_at", "media_wait_until", "finalization_reason", "version", "failure_code",
  "created_at", "updated_at", "ready_at", "processing_started_at", "completed_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function uuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

function boundedLimit(value, fallback = 50) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) throw repositoryValidationError("Turn assembly limit must be between 1 and 500.");
  return parsed;
}

function boundedMilliseconds(value, field, { minimum = 0, maximum = 300_000 } = {}) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) throw repositoryValidationError(`${field} is invalid.`);
  return parsed;
}

function failureCode(value) {
  const code = String(value?.code || value || "turn_finalization_failed").trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,199}$/.test(code) ? code : "turn_finalization_failed";
}

function turnRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored normalized turn row is invalid.");
  return {
    id: row.id,
    conversationId: row.conversation_id,
    processingBatchId: row.processing_batch_id,
    status: row.status,
    firstMessageAt: timestamp(row.first_message_at, "turn.first_message_at"),
    lastMessageAt: timestamp(row.last_message_at, "turn.last_message_at"),
    quietWindowUntil: timestamp(row.quiet_window_until, "turn.quiet_window_until"),
    maximumWaitUntil: timestamp(row.maximum_wait_until, "turn.maximum_wait_until"),
    presenceExtensionUntil: row.presence_extension_until ? timestamp(row.presence_extension_until, "turn.presence_extension_until") : null,
    latestPresenceKind: row.latest_presence_kind || null,
    latestPresenceAt: row.latest_presence_at ? timestamp(row.latest_presence_at, "turn.latest_presence_at") : null,
    mediaWaitUntil: row.media_wait_until ? timestamp(row.media_wait_until, "turn.media_wait_until") : null,
    finalizationReason: row.finalization_reason || null,
    version: Number(row.version),
    failureCode: row.failure_code || null,
    createdAt: timestamp(row.created_at, "turn.created_at"),
    updatedAt: timestamp(row.updated_at, "turn.updated_at"),
    readyAt: row.ready_at ? timestamp(row.ready_at, "turn.ready_at") : null,
    processingStartedAt: row.processing_started_at ? timestamp(row.processing_started_at, "turn.processing_started_at") : null,
    completedAt: row.completed_at ? timestamp(row.completed_at, "turn.completed_at") : null,
  };
}

function messageContext(row) {
  return {
    message: {
      id: row.message_id,
      conversationId: row.message_conversation_id,
      channel: row.message_channel,
      direction: row.message_direction,
      contentType: row.message_content_type,
      senderType: row.message_sender_type,
      body: row.message_sanitized_text ?? row.message_body ?? "",
      metadata: row.message_metadata_json || {},
      replyToMessageId: row.message_reply_to_message_id || null,
      createdAt: timestamp(row.message_created_at, "message.created_at"),
      status: row.message_status,
    },
    position: Number(row.message_position),
    asset: row.asset_id ? {
      id: row.asset_id,
      messageId: row.asset_message_id,
      contentType: row.asset_content_type,
      declaredMimeType: row.asset_declared_mime_type,
      detectedMimeType: row.asset_detected_mime_type,
      sizeBytes: row.asset_size_bytes === null ? null : Number(row.asset_size_bytes),
      durationMs: row.asset_duration_ms === null ? null : Number(row.asset_duration_ms),
      width: row.asset_width === null ? null : Number(row.asset_width),
      height: row.asset_height === null ? null : Number(row.asset_height),
      processingStatus: row.asset_processing_status,
      deletedAt: row.asset_deleted_at,
    } : null,
    job: row.job_id ? {
      id: row.job_id,
      status: row.job_status,
      processingVersion: row.job_processing_version,
    } : null,
    result: row.result_id ? {
      id: row.result_id,
      resultType: row.result_type,
      result: row.result_json || {},
      processingVersion: row.result_processing_version,
    } : null,
  };
}

const CONTEXT_SQL = `
  SELECT
    m.id AS message_id, m.conversation_id AS message_conversation_id, m.channel AS message_channel,
    m.direction AS message_direction, m.content_type AS message_content_type, m.sender_type AS message_sender_type,
    m.body AS message_body, m.sanitized_text AS message_sanitized_text, m.metadata_json AS message_metadata_json,
    m.reply_to_message_id AS message_reply_to_message_id, m.created_at AS message_created_at, m.status AS message_status,
    tm.message_position,
    a.id AS asset_id, a.message_id AS asset_message_id, a.content_type AS asset_content_type,
    a.declared_mime_type AS asset_declared_mime_type, a.detected_mime_type AS asset_detected_mime_type,
    a.size_bytes AS asset_size_bytes, a.duration_ms AS asset_duration_ms, a.width AS asset_width,
    a.height AS asset_height, a.processing_status AS asset_processing_status, a.deleted_at AS asset_deleted_at,
    j.id AS job_id, j.status AS job_status, j.processing_version AS job_processing_version,
    r.id AS result_id, r.result_type, r.result_json, r.processing_version AS result_processing_version
  FROM normalized_turn_memberships tm
  JOIN messages m ON m.id = tm.message_id
  LEFT JOIN media_assets a ON a.message_id = m.id
  LEFT JOIN LATERAL (
    SELECT id, status, processing_version
    FROM media_processing_jobs
    WHERE media_asset_id = a.id
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  ) j ON true
  LEFT JOIN LATERAL (
    SELECT id, result_type, result_json, processing_version
    FROM media_processing_results
    WHERE media_asset_id = a.id
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  ) r ON true
  WHERE tm.normalized_turn_id = $1
  ORDER BY tm.message_position ASC
`;

export function createPostgresNormalizedTurnRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor)));

  async function findTurnById(id, queryExecutor = executor, { forUpdate = false } = {}) {
    const result = await queryExecutor.query(`SELECT ${TURN_COLUMNS} FROM normalized_turns WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`, [id]);
    return result.rows[0] ? turnRowToDomain(result.rows[0]) : undefined;
  }

  async function findCollecting(conversationId, queryExecutor = executor, { forUpdate = false } = {}) {
    const result = await queryExecutor.query(
      `SELECT ${TURN_COLUMNS} FROM normalized_turns WHERE conversation_id = $1 AND status = 'collecting'${forUpdate ? " FOR UPDATE" : ""}`,
      [conversationId],
    );
    return result.rows[0] ? turnRowToDomain(result.rows[0]) : undefined;
  }

  async function context(turnId, queryExecutor = executor) {
    const result = await queryExecutor.query(CONTEXT_SQL, [turnId]);
    return result.rows.map(messageContext);
  }

  return Object.freeze({
    async findById(id, { forUpdate = false } = {}) {
      return run("normalized turn lookup", () => findTurnById(uuid(id, "normalizedTurnId"), executor, { forUpdate }));
    },

    async findCollectingByConversation(conversationId, { forUpdate = false } = {}) {
      return run("collecting turn lookup", () => findCollecting(uuid(conversationId, "conversationId"), executor, { forUpdate }));
    },

    async findTurnForMessage(messageId) {
      const id = uuid(messageId, "messageId");
      return run("message turn lookup", async () => {
        const result = await executor.query(
          `SELECT t.* FROM normalized_turn_memberships tm JOIN normalized_turns t ON t.id = tm.normalized_turn_id WHERE tm.message_id = $1`,
          [id],
        );
        return result.rows[0] ? turnRowToDomain(result.rows[0]) : undefined;
      });
    },

    async turnContainsMessage(turnId, messageId) {
      const result = await executor.query(
        "SELECT EXISTS (SELECT 1 FROM normalized_turn_memberships WHERE normalized_turn_id = $1 AND message_id = $2) AS present",
        [uuid(turnId, "normalizedTurnId"), uuid(messageId, "messageId")],
      );
      return Boolean(result.rows[0]?.present);
    },

    async attachMessage({ messageId, conversationId, processingBatchId, textQuietWindowMs, mediaQuietWindowMs, maximumWaitMs, maxMessages, now = new Date() } = {}) {
      const messageIdValue = uuid(messageId, "messageId");
      const conversationIdValue = uuid(conversationId, "conversationId");
      const batchId = uuid(processingBatchId || randomUUID(), "processingBatchId");
      const at = timestamp(now, "turn attachment time");
      const textWindow = boundedMilliseconds(textQuietWindowMs, "textQuietWindowMs", { minimum: 1, maximum: 300_000 });
      const mediaWindow = boundedMilliseconds(mediaQuietWindowMs, "mediaQuietWindowMs", { minimum: 1, maximum: 300_000 });
      const maximum = boundedMilliseconds(maximumWaitMs, "maximumWaitMs", { minimum: 1, maximum: 300_000 });
      const messageLimit = boundedLimit(maxMessages, 64);
      return atomic("normalized turn message attachment", async (queryExecutor) => {
        const messageResult = await queryExecutor.query(
          `SELECT id, conversation_id, direction, content_type, created_at, reply_to_message_id
           FROM messages WHERE id = $1 FOR UPDATE`,
          [messageIdValue],
        );
        const message = messageResult.rows[0];
        if (!message) throw repositoryValidationError("The inbound message does not exist.");
        if (message.conversation_id !== conversationIdValue || message.direction !== "inbound") throw repositoryConflict("The message cannot be attached to this conversation turn.");
        const conversationResult = await queryExecutor.query("SELECT id FROM conversations WHERE id = $1 FOR UPDATE", [conversationIdValue]);
        if (!conversationResult.rows[0]) throw repositoryValidationError("The conversation does not exist.");
        const existingMembership = await queryExecutor.query(
          `SELECT t.* FROM normalized_turn_memberships tm JOIN normalized_turns t ON t.id = tm.normalized_turn_id WHERE tm.message_id = $1 FOR UPDATE`,
          [messageIdValue],
        );
        if (existingMembership.rows[0]) return { outcome: "already_attached", turn: turnRowToDomain(existingMembership.rows[0]) };

        let turn = await findCollecting(conversationIdValue, queryExecutor, { forUpdate: true });
        if (!turn) {
          const first = new Date(at);
          const maximumUntil = new Date(first.getTime() + maximum);
          const window = ["voice", "image", "document", "audio", "video", "sticker", "unsupported", "media"].includes(message.content_type) ? mediaWindow : textWindow;
          const quietUntil = new Date(Math.min(maximumUntil.getTime(), first.getTime() + window));
          const inserted = await queryExecutor.query(
            `INSERT INTO normalized_turns (
              id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
              quiet_window_until, maximum_wait_until, created_at, updated_at
            ) VALUES ($1, $2, $3, 'collecting', $4, $4, $5, $6, $4, $4)
            RETURNING ${TURN_COLUMNS}`,
            [randomUUID(), conversationIdValue, batchId, first, quietUntil, maximumUntil],
          );
          turn = turnRowToDomain(inserted.rows[0]);
        } else {
          const nowMs = new Date(at).getTime();
          if (nowMs >= new Date(turn.maximumWaitUntil).getTime()) return { outcome: "expired", turn };
          const count = await queryExecutor.query("SELECT COUNT(*)::integer AS count FROM normalized_turn_memberships WHERE normalized_turn_id = $1", [turn.id]);
          if (Number(count.rows[0]?.count || 0) >= messageLimit) return { outcome: "message_limit", turn };
          const window = ["voice", "image", "document", "audio", "video", "sticker", "unsupported", "media"].includes(message.content_type) ? mediaWindow : textWindow;
          const quietUntil = new Date(Math.min(new Date(turn.maximumWaitUntil).getTime(), new Date(at).getTime() + window));
          const updated = await queryExecutor.query(
            `UPDATE normalized_turns
             SET last_message_at = GREATEST(last_message_at, $2::timestamptz), quiet_window_until = $3,
                 media_wait_until = NULL, version = version + 1, updated_at = $2
             WHERE id = $1 AND status = 'collecting'
             RETURNING ${TURN_COLUMNS}`,
            [turn.id, at, quietUntil],
          );
          if (!updated.rows[0]) return { outcome: "expired", turn };
          turn = turnRowToDomain(updated.rows[0]);
        }

        const position = await queryExecutor.query(
          "SELECT COALESCE(MAX(message_position), -1) + 1 AS next_position FROM normalized_turn_memberships WHERE normalized_turn_id = $1",
          [turn.id],
        );
        await queryExecutor.query(
          `INSERT INTO normalized_turn_memberships (normalized_turn_id, conversation_id, message_id, message_position, received_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [turn.id, conversationIdValue, messageIdValue, Number(position.rows[0]?.next_position || 0), message.created_at],
        );
        const updatedTurn = await findTurnById(turn.id, queryExecutor);
        return { outcome: "attached", turn: updatedTurn };
      });
    },

    async loadContext(id, queryExecutor = executor) {
      const turnId = uuid(id, "normalizedTurnId");
      const turn = await findTurnById(turnId, queryExecutor);
      if (!turn) return undefined;
      return { turn, messages: await context(turnId, queryExecutor) };
    },

    async recordPresence({ conversationId, kind, receivedAt = new Date(), freshnessMs, extensionMs, now = new Date() } = {}) {
      const id = uuid(conversationId, "conversationId");
      const allowed = new Set(["typing", "recording", "paused", "online", "offline"]);
      if (!allowed.has(kind)) throw repositoryValidationError("Presence kind is unsupported.");
      const received = timestamp(receivedAt, "presence receivedAt");
      const at = timestamp(now, "presence server time");
      const freshness = boundedMilliseconds(freshnessMs, "presenceFreshnessMs", { minimum: 1, maximum: 300_000 });
      const extension = boundedMilliseconds(extensionMs, "presenceExtensionMs", { minimum: 0, maximum: 300_000 });
      return atomic("normalized presence hint", async (queryExecutor) => {
        const turn = await findCollecting(id, queryExecutor, { forUpdate: true });
        if (!turn) return { outcome: "ignored", reason: "no_collecting_turn" };
        const receivedMs = new Date(received).getTime();
        const nowMs = new Date(at).getTime();
        if (receivedMs > nowMs || nowMs - receivedMs > freshness) return { outcome: "ignored", reason: "stale" };
        if (receivedMs < new Date(turn.lastMessageAt).getTime()) return { outcome: "ignored", reason: "before_latest_message" };
        if (turn.latestPresenceAt && receivedMs < new Date(turn.latestPresenceAt).getTime()) return { outcome: "ignored", reason: "out_of_order" };
        const extensionUntil = ["typing", "recording"].includes(kind)
          ? new Date(Math.min(new Date(turn.maximumWaitUntil).getTime(), receivedMs + extension))
          : null;
        const quietUntil = extensionUntil && extensionUntil > new Date(turn.quietWindowUntil)
          ? extensionUntil
          : new Date(turn.quietWindowUntil);
        const result = await queryExecutor.query(
          `UPDATE normalized_turns
           SET latest_presence_kind = $2, latest_presence_at = $3,
               presence_extension_until = COALESCE($4, presence_extension_until),
               quiet_window_until = LEAST(maximum_wait_until, GREATEST(quiet_window_until, $5::timestamptz)),
               version = version + 1, updated_at = $6
           WHERE id = $1 AND status = 'collecting'
           RETURNING ${TURN_COLUMNS}`,
          [turn.id, kind, received, extensionUntil, quietUntil, at],
        );
        return { outcome: "recorded", turn: result.rows[0] ? turnRowToDomain(result.rows[0]) : turn };
      });
    },

    async finalizeIfEligible(id, { now = new Date(), mediaProcessingGraceMs = 0, projectParts } = {}) {
      const turnId = uuid(id, "normalizedTurnId");
      const at = timestamp(now, "turn finalization time");
      const grace = boundedMilliseconds(mediaProcessingGraceMs, "mediaProcessingGraceMs", { minimum: 0, maximum: 300_000 });
      if (typeof projectParts !== "function") throw new TypeError("A turn part projector is required.");
      return atomic("normalized turn finalization", async (queryExecutor) => {
        const turn = await findTurnById(turnId, queryExecutor, { forUpdate: true });
        if (!turn) return { outcome: "not_found" };
        if (turn.status !== "collecting") return { outcome: "already_finalized", turn };
        const nowMs = new Date(at).getTime();
        const quietMs = new Date(turn.quietWindowUntil).getTime();
        const maxMs = new Date(turn.maximumWaitUntil).getTime();
        if (nowMs < quietMs && nowMs < maxMs) return { outcome: "rescheduled", turn, wakeAt: turn.quietWindowUntil };
        const loaded = { turn, messages: await context(turnId, queryExecutor) };
        const waiting = loaded.messages.some(({ asset, job }) => {
          if (!asset || !["pending", "downloading", "validating", "stored", "processing"].includes(asset.processingStatus)) return false;
          return !job || ["pending", "processing", "retry_scheduled"].includes(job.status);
        });
        if (waiting && nowMs < maxMs) {
          const waitUntil = turn.mediaWaitUntil || new Date(Math.min(maxMs, nowMs + grace));
          if (nowMs < new Date(waitUntil).getTime()) {
            const updated = await queryExecutor.query(
              `UPDATE normalized_turns SET media_wait_until = $2, quiet_window_until = GREATEST(quiet_window_until, $2), version = version + 1, updated_at = $3 WHERE id = $1 AND status = 'collecting' RETURNING ${TURN_COLUMNS}`,
              [turnId, waitUntil, at],
            );
            return { outcome: "media_pending", turn: updated.rows[0] ? turnRowToDomain(updated.rows[0]) : turn, wakeAt: waitUntil };
          }
        }
        try {
          const parts = await projectParts(loaded);
          if (!Array.isArray(parts) || parts.length < 1) throw repositoryValidationError("Turn projection must contain at least one part.");
          for (const part of parts) {
            await queryExecutor.query(
              `INSERT INTO normalized_turn_parts (
                id, normalized_turn_id, conversation_id, message_id, source_message_id, sequence_number,
                part_type, media_asset_id, generated_result_id, reply_to_message_id, part_json
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
              [part.id, turnId, turn.conversationId, part.messageId || null, part.sourceMessageId, part.sequenceNumber, part.type, part.mediaAssetId || null, part.generatedResultId || null, part.replyToMessageId || null, JSON.stringify(part.contract)],
            );
          }
          const updated = await queryExecutor.query(
            `UPDATE normalized_turns SET status = 'ready', finalization_reason = $2, ready_at = $3, version = version + 1, updated_at = $3 WHERE id = $1 AND status = 'collecting' RETURNING ${TURN_COLUMNS}`,
            [turnId, nowMs >= maxMs ? "maximum_wait" : waiting ? "media_grace_elapsed" : "quiet_window_elapsed", at],
          );
          return { outcome: "finalized", turn: updated.rows[0] ? turnRowToDomain(updated.rows[0]) : turn, parts };
        } catch (error) {
          const updated = await queryExecutor.query(
            `UPDATE normalized_turns SET status = 'failed', failure_code = $2, finalization_reason = 'projection_failed', version = version + 1, updated_at = $3 WHERE id = $1 AND status = 'collecting' RETURNING ${TURN_COLUMNS}`,
            [turnId, failureCode(error), at],
          );
          return { outcome: "failed", turn: updated.rows[0] ? turnRowToDomain(updated.rows[0]) : turn, failureCode: failureCode(error) };
        }
      });
    },

    async listDue({ now = new Date(), limit = 50 } = {}) {
      const at = timestamp(now, "turn reconciliation time");
      const bounded = boundedLimit(limit);
      return run("normalized turn reconciliation listing", async () => {
        const result = await executor.query(
          `SELECT id FROM normalized_turns WHERE status = 'collecting' AND (quiet_window_until <= $1 OR maximum_wait_until <= $1 OR media_wait_until <= $1) ORDER BY LEAST(quiet_window_until, maximum_wait_until) ASC, id ASC LIMIT $2`,
          [at, bounded],
        );
        return result.rows.map((row) => row.id);
      });
    },

    async listUnassignedInbound({ limit = 50 } = {}) {
      const bounded = boundedLimit(limit);
      return run("unassigned turn message listing", async () => {
        const result = await executor.query(
          `SELECT m.id, m.conversation_id FROM messages m
           WHERE m.direction = 'inbound' AND m.status IN ('received', 'pending')
             AND NOT EXISTS (SELECT 1 FROM normalized_turn_memberships tm WHERE tm.message_id = m.id)
           ORDER BY m.created_at ASC, m.id ASC LIMIT $1`,
          [bounded],
        );
        return result.rows.map((row) => ({ messageId: row.id, conversationId: row.conversation_id }));
      });
    },

    async listParts(turnId) {
      const id = uuid(turnId, "normalizedTurnId");
      return run("normalized turn part listing", async () => {
        const result = await executor.query(
          `SELECT id, message_id, source_message_id, sequence_number, part_type, media_asset_id, generated_result_id, reply_to_message_id, part_json
           FROM normalized_turn_parts WHERE normalized_turn_id = $1 ORDER BY sequence_number ASC`,
          [id],
        );
        return result.rows.map((row) => ({
          id: row.id,
          messageId: row.message_id,
          sourceMessageId: row.source_message_id,
          sequenceNumber: Number(row.sequence_number),
          type: row.part_type,
          mediaAssetId: row.media_asset_id,
          generatedResultId: row.generated_result_id,
          replyToMessageId: row.reply_to_message_id,
          contract: row.part_json,
        }));
      });
    },

    async getMetrics() {
      return run("normalized turn metrics", async () => {
        const result = await executor.query(`SELECT COUNT(*) FILTER (WHERE status = 'collecting')::integer AS collecting, COUNT(*) FILTER (WHERE status = 'ready')::integer AS ready, COUNT(*) FILTER (WHERE status = 'failed')::integer AS failed FROM normalized_turns`);
        const row = result.rows[0] || {};
        return { collecting: Number(row.collecting || 0), ready: Number(row.ready || 0), failed: Number(row.failed || 0) };
      });
    },
  });
}
