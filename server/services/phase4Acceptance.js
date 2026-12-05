import { randomUUID } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { isUuid } from "../repositories/postgres/messagingValidation.js";

const CHANNEL = "whatsapp";

function nowIso(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The Phase 4 acceptance clock must return a valid time.");
  return date.toISOString();
}

function result({ eligible = false, responseCreated = false, outboxId } = {}) {
  return {
    outcome: "ready_for_agent",
    processor: "phase4-acceptance-observer",
    acceptanceEligible: eligible,
    responseCreated,
    ...(outboxId ? { outboxId } : {}),
  };
}

function idempotencyKey(runId, version) {
  return `phase4-acceptance-reply:${runId}:${version}`;
}

async function lockOrCreateRun(client, runKey, now) {
  await client.query(
    `INSERT INTO phase4_acceptance_runs (id, run_key, status, created_at, updated_at)
     VALUES ($1, $2, 'armed', $3, $3)
     ON CONFLICT (run_key) DO NOTHING`,
    [randomUUID(), runKey, now],
  );
  const result = await client.query(
    `SELECT id, run_key, status, claimed_channel_identity_id,
            claimed_conversation_id, response_outbox_id,
            claimed_at, response_created_at, completed_at
     FROM phase4_acceptance_runs
     WHERE run_key = $1
     FOR UPDATE`,
    [runKey],
  );
  if (!result.rows[0]) throw new Error("Phase 4 acceptance run could not be initialized.");
  return result.rows[0];
}

async function claimRun(client, run, { channelIdentityId, conversationId, now }) {
  if (run.status === "armed") {
    const result = await client.query(
      `UPDATE phase4_acceptance_runs
       SET status = 'claimed', claimed_channel_identity_id = $2,
           claimed_conversation_id = $3, claimed_at = $4, updated_at = $4
       WHERE id = $1 AND status = 'armed'
       RETURNING id, run_key, status, claimed_channel_identity_id,
                 claimed_conversation_id, response_outbox_id,
                 claimed_at, response_created_at, completed_at`,
      [run.id, channelIdentityId, conversationId, now],
    );
    return result.rows[0] || run;
  }
  return run;
}

async function completeRun(client, runId, outboxId, now) {
  await client.query(
    `UPDATE phase4_acceptance_runs
     SET status = 'response_created', response_outbox_id = $2,
         response_created_at = $3, updated_at = $3
     WHERE id = $1 AND status = 'claimed'`,
    [runId, outboxId, now],
  );
  const result = await client.query(
    `UPDATE phase4_acceptance_runs
     SET status = 'completed', completed_at = $2, updated_at = $2
     WHERE id = $1 AND status = 'response_created'
     RETURNING id, status, response_outbox_id`,
    [runId, now],
  );
  return result.rows[0];
}

export function createPhase4AcceptanceProcessor({ pool, config, clock = () => new Date() } = {}) {
  if (!config?.enabled) throw new TypeError("An enabled Phase 4 acceptance configuration is required.");
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required for Phase 4 acceptance.");
  if (typeof config.runKey !== "string" || !config.runKey) throw new TypeError("A Phase 4 acceptance run key is required.");

  async function processTurn({ conversationId, batchId, messageIds } = {}) {
    if (!isUuid(conversationId)) throw new TypeError("A valid conversationId is required for Phase 4 acceptance.");
    if (!isUuid(batchId)) throw new TypeError("A valid batchId is required for Phase 4 acceptance.");

    const receivedIds = Array.isArray(messageIds) ? messageIds.filter((value) => isUuid(value)) : [];
    const now = nowIso(clock);
    return withTransaction(pool, async (client) => {
      const repositories = createPostgresRepositories({ client });
      const conversation = await repositories.conversationRepository.findConversationById(conversationId);
      if (!conversation || conversation.status !== "active") return result();
      const identity = await repositories.channelIdentityRepository.findChannelIdentityById(conversation.channelIdentityId);
      if (!identity
        || identity.channel !== CHANNEL
        || identity.channelMetadata?.direct !== true
        || identity.channelMetadata?.isGroup === true
        || identity.channelMetadata?.isSelf === true) return result();

      const batchMessages = await repositories.conversationProcessingRepository.listBatchMessages(batchId);
      const batchMessageIds = batchMessages
        .filter((message) => message.conversationId === conversationId)
        .map((message) => message.messageId);
      const candidateIds = batchMessageIds.length ? batchMessageIds : receivedIds;
      if (!candidateIds.length || candidateIds.some((messageId) => !isUuid(messageId))) return result({ eligible: true });

      const sourceMessages = [];
      for (const messageId of candidateIds) {
        const message = await repositories.messageRepository.findMessageById(messageId);
        if (!message || message.conversationId !== conversationId) return result({ eligible: true });
        sourceMessages.push(message);
      }
      if (sourceMessages.some((message) => (
        message.direction !== "inbound"
        || message.senderType !== "customer"
        || message.contentType !== "text"
        || message.senderChannelIdentityId !== identity.id
      ))) return result({ eligible: true });

      const run = await lockOrCreateRun(client, config.runKey, now);
      if (run.status === "completed" || run.status === "response_created") {
        return run.claimed_channel_identity_id === identity.id
          ? result({ eligible: true, outboxId: run.response_outbox_id })
          : result({ eligible: true });
      }
      if (run.status === "claimed" && run.claimed_channel_identity_id !== identity.id) return result({ eligible: true });
      const claimedRun = await claimRun(client, run, {
        channelIdentityId: identity.id,
        conversationId,
        now,
      });
      if (claimedRun.claimed_channel_identity_id !== identity.id) return result({ eligible: true });

      const key = idempotencyKey(claimedRun.id, config.idempotencyVersion);
      const existing = await repositories.outboxRepository.findOutboxMessageByIdempotencyKey(key);
      if (existing) {
        await completeRun(client, claimedRun.id, existing.id, now);
        return result({ eligible: true, outboxId: existing.id });
      }

      const outboundMessage = await repositories.messageRepository.createMessage({
        id: randomUUID(),
        conversationId,
        channel: CHANNEL,
        direction: "outbound",
        contentType: "text",
        senderType: "system",
        senderRole: "system",
        recipientChannelIdentityId: identity.id,
        body: config.responseText,
        sanitizedText: config.responseText,
        metadata: { source: "phase4_acceptance", version: 1 },
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });
      const created = await repositories.outboxRepository.createOutboxMessage({
        messageId: outboundMessage.id,
        conversationId,
        channel: CHANNEL,
        recipientIdentityId: identity.id,
        content: { type: "text", text: config.responseText },
        idempotencyKey: key,
        createdAt: now,
        updatedAt: now,
      });
      await completeRun(client, claimedRun.id, created.outbox.id, now);
      return result({
        eligible: true,
        responseCreated: created.created,
        outboxId: created.outbox.id,
      });
    });
  }

  return Object.freeze({ processTurn });
}
