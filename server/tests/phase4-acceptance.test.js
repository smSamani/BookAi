import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { describe, it, test } from "node:test";
import { resolvePhase4AcceptanceConfig } from "../config/phase4Acceptance.js";
import { getSafeTestQueueConfig, cleanupSafeTestQueueNamespace } from "../queues/testSafety.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { QUEUE_NAMES } from "../queues/names.js";
import { createConversationProcessingService } from "../services/conversationProcessing.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createPhase4AcceptanceProcessor } from "../services/phase4Acceptance.js";

const FIXTURE_EXTERNAL_IDS = Object.freeze({
  first: "acceptance-sender-a@c.us",
  second: "acceptance-sender-b@c.us",
  group: "acceptance-group@g.us",
  self: "acceptance-self@c.us",
});

function dependencies(overrides = {}) {
  return {
    queue: { enabled: true },
    whatsappAdapter: { enabled: true },
    whatsappWebhook: { enabled: true },
    outboxDispatcher: { enabled: true },
    conversationProcessing: { enabled: true },
    ...overrides,
  };
}

function enabledEnvironment(overrides = {}) {
  return {
    NODE_ENV: "development",
    PHASE4_LIVE_ACCEPTANCE_ENABLED: "true",
    ...overrides,
  };
}

function processingConfig() {
  return {
    enabled: true,
    queueName: QUEUE_NAMES.conversationProcessing,
    scanIntervalMs: 60_000,
    scanBatchSize: 20,
    workerConcurrency: 1,
    lockTtlMs: 4_000,
    lockRenewIntervalMs: 1_000,
    lockRetryMinMs: 25,
    lockRetryMaxMs: 50,
    lockMaxContentionAttempts: 3,
    debounceMs: 0,
    debounceMaxWaitMs: 0,
    shutdownTimeoutMs: 5_000,
  };
}

async function createConversationFixture(database, {
  externalUserId = FIXTURE_EXTERNAL_IDS.first,
  direct = true,
  isGroup = false,
  isSelf = false,
  body = "synthetic acceptance fixture",
  createBatch = true,
} = {}) {
  const repositories = createPostgresRepositories({ pool: database.pool });
  const createdAt = new Date();
  const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    customerId: null,
    channel: "whatsapp",
    externalUserId,
    channelMetadata: { fixture: true, source: "phase4_acceptance_test", direct, isGroup, isSelf },
    createdAt,
    lastSeenAt: createdAt,
  });
  const conversationResult = await repositories.conversationRepository.findOrCreateActiveConversation({
    customerId: null,
    channelIdentityId: identityResult.identity.id,
    createdAt,
    updatedAt: createdAt,
  });
  const inbound = await repositories.messageRepository.createInboundMessageIdempotent({
    id: randomUUID(),
    conversationId: conversationResult.conversation.id,
    channel: "whatsapp",
    direction: "inbound",
    contentType: "text",
    senderType: "customer",
    senderRole: "customer",
    senderChannelIdentityId: identityResult.identity.id,
    body,
    sanitizedText: body,
    externalMessageId: `phase4-acceptance-${randomUUID()}`,
    createdAt,
    updatedAt: createdAt,
  });
  let batch;
  if (createBatch) {
    batch = await repositories.conversationProcessingRepository.claimOrCreateBatch({
      conversationId: conversationResult.conversation.id,
      messages: [{ messageId: inbound.message.id, receivedAt: inbound.message.createdAt }],
      cutoffAt: new Date(createdAt.getTime() + 1_000),
      owner: `phase4-acceptance-owner-${randomUUID()}`,
      leaseDurationMs: 2_000,
      now: createdAt,
    });
  }
  return {
    repositories,
    identity: identityResult.identity,
    conversation: conversationResult.conversation,
    inbound: inbound.message,
    batch: batch?.batch,
  };
}

async function outboxCount(database, conversationId) {
  const result = await database.pool.query(
    "SELECT count(*)::int AS count FROM outbox_messages WHERE conversation_id = $1",
    [conversationId],
  );
  return result.rows[0].count;
}

test("Phase 4 acceptance is disabled by default and does not require a sender number", () => {
  const disabled = resolvePhase4AcceptanceConfig({ env: { NODE_ENV: "development" } });
  assert.equal(disabled.enabled, false);
  const enabled = resolvePhase4AcceptanceConfig({
    env: enabledEnvironment({ WHATSAPP_ACCEPTANCE_TEST_RECIPIENT_E164: "not-used" }),
    driver: "postgres",
    ...dependencies(),
  });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.runKey, "phase4-live-v1");
  assert.equal(Object.hasOwn(enabled, "recipientExternalId"), false);
});

test("enabled Phase 4 acceptance still fails closed for missing runtime dependencies", () => {
  assert.throws(
    () => resolvePhase4AcceptanceConfig({
      env: enabledEnvironment(),
      driver: "json",
      ...dependencies(),
    }),
    /PostgreSQL/i,
  );
  assert.throws(
    () => resolvePhase4AcceptanceConfig({
      env: enabledEnvironment(),
      driver: "postgres",
      ...dependencies({ queue: { enabled: false } }),
    }),
    /Redis/i,
  );
  assert.throws(
    () => resolvePhase4AcceptanceConfig({
      env: enabledEnvironment(),
      driver: "postgres",
      productionLike: true,
      ...dependencies(),
    }),
    /production-like/i,
  );
});

const databaseAvailability = await probeTestDatabase();
let redisAvailability = { available: false, reason: "TEST_REDIS_URL is not configured." };
if (process.env.TEST_REDIS_URL) {
  try {
    const queueConfig = getSafeTestQueueConfig({
      env: { ...process.env, NODE_ENV: "test" },
      namespace: `ifixnow-test-p4-acceptance-probe-${process.pid}`,
    });
    const client = new Redis(queueConfig.redisUrl, {
      lazyConnect: false,
      connectTimeout: 2_000,
      commandTimeout: 2_000,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    await client.ping();
    await client.quit().catch(() => client.disconnect());
    redisAvailability = { available: true };
  } catch {
    redisAvailability = { available: false, reason: "safe Redis target unavailable." };
  }
}

describe("Phase 4 acceptance PostgreSQL dynamic claim", {
  concurrency: false,
  skip: databaseAvailability.available ? false : `Skipped: ${databaseAvailability.reason || "safe PostgreSQL target unavailable"}`,
}, () => {
  it("claims the first unknown sender, creates one response, and survives processor restart", async () => {
    const database = await createIsolatedTestDatabase();
    try {
      const repositories = createPostgresRepositories({ pool: database.pool });
      const config = resolvePhase4AcceptanceConfig({ env: enabledEnvironment(), driver: "postgres", ...dependencies() });
      const fixture = await createConversationFixture(database);
      const processor = createPhase4AcceptanceProcessor({ pool: database.pool, config });

      const first = await processor.processTurn({
        conversationId: fixture.conversation.id,
        batchId: fixture.batch.id,
        messageIds: [fixture.inbound.id],
      });
      const second = await processor.processTurn({
        conversationId: fixture.conversation.id,
        batchId: fixture.batch.id,
        messageIds: [fixture.inbound.id],
      });
      const restarted = createPhase4AcceptanceProcessor({ pool: database.pool, config });
      const afterRestart = await restarted.processTurn({
        conversationId: fixture.conversation.id,
        batchId: fixture.batch.id,
        messageIds: [fixture.inbound.id],
      });
      const run = await database.pool.query(
        `SELECT status, claimed_channel_identity_id, claimed_conversation_id,
                response_outbox_id, completed_at IS NOT NULL AS completed
         FROM phase4_acceptance_runs`,
      );
      const outbox = await database.pool.query(
        "SELECT count(*)::int AS count FROM outbox_messages WHERE conversation_id = $1",
        [fixture.conversation.id],
      );

      assert.equal(first.outcome, "ready_for_agent");
      assert.equal(first.responseCreated, true);
      assert.equal(second.responseCreated, false);
      assert.equal(afterRestart.responseCreated, false);
      assert.deepEqual(run.rows, [{
        status: "completed",
        claimed_channel_identity_id: fixture.identity.id,
        claimed_conversation_id: fixture.conversation.id,
        response_outbox_id: run.rows[0].response_outbox_id,
        completed: true,
      }]);
      assert.equal(outbox.rows[0].count, 1);
      const stored = await repositories.outboxRepository.findOutboxMessageById(run.rows[0].response_outbox_id);
      assert.deepEqual(stored.content, { type: "text", text: config.responseText });

      const other = await createConversationFixture(database, { externalUserId: FIXTURE_EXTERNAL_IDS.second });
      const otherResult = await restarted.processTurn({
        conversationId: other.conversation.id,
        batchId: other.batch.id,
        messageIds: [other.inbound.id],
      });
      assert.equal(otherResult.outcome, "ready_for_agent");
      assert.equal(otherResult.responseCreated, false);
      assert.equal(await outboxCount(database, other.conversation.id), 0);
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM phase4_acceptance_runs")).rows[0].count, 1);
    } finally {
      await database.cleanup();
    }
  });

  it("allows exactly one of two new senders to claim concurrently", async () => {
    const database = await createIsolatedTestDatabase();
    try {
      const config = resolvePhase4AcceptanceConfig({ env: enabledEnvironment(), driver: "postgres", ...dependencies() });
      const left = await createConversationFixture(database, { externalUserId: FIXTURE_EXTERNAL_IDS.first });
      const right = await createConversationFixture(database, { externalUserId: FIXTURE_EXTERNAL_IDS.second });
      const processor = createPhase4AcceptanceProcessor({ pool: database.pool, config });
      const results = await Promise.all([
        processor.processTurn({ conversationId: left.conversation.id, batchId: left.batch.id, messageIds: [left.inbound.id] }),
        processor.processTurn({ conversationId: right.conversation.id, batchId: right.batch.id, messageIds: [right.inbound.id] }),
      ]);
      const outbox = await database.pool.query("SELECT count(*)::int AS count FROM outbox_messages");
      const run = await database.pool.query("SELECT status, claimed_channel_identity_id FROM phase4_acceptance_runs");

      assert.equal(results.filter((result) => result.responseCreated).length, 1);
      assert.equal(results.every((result) => result.outcome === "ready_for_agent"), true);
      assert.equal(outbox.rows[0].count, 1);
      assert.equal(run.rows.length, 1);
      assert.equal(run.rows[0].status, "completed");
      assert.equal([left.identity.id, right.identity.id].includes(run.rows[0].claimed_channel_identity_id), true);
      assert.equal(await outboxCount(database, left.conversation.id) + await outboxCount(database, right.conversation.id), 1);
    } finally {
      await database.cleanup();
    }
  });

  it("does not let group or self identities claim the acceptance run", async () => {
    const database = await createIsolatedTestDatabase();
    try {
      const config = resolvePhase4AcceptanceConfig({ env: enabledEnvironment(), driver: "postgres", ...dependencies() });
      const group = await createConversationFixture(database, {
        externalUserId: FIXTURE_EXTERNAL_IDS.group,
        direct: false,
        isGroup: true,
      });
      const self = await createConversationFixture(database, {
        externalUserId: FIXTURE_EXTERNAL_IDS.self,
        isSelf: true,
      });
      const processor = createPhase4AcceptanceProcessor({ pool: database.pool, config });
      const [groupResult, selfResult] = await Promise.all([
        processor.processTurn({ conversationId: group.conversation.id, batchId: group.batch.id, messageIds: [group.inbound.id] }),
        processor.processTurn({ conversationId: self.conversation.id, batchId: self.batch.id, messageIds: [self.inbound.id] }),
      ]);

      assert.equal(groupResult.responseCreated, false);
      assert.equal(selfResult.responseCreated, false);
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM outbox_messages")).rows[0].count, 0);
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM phase4_acceptance_runs")).rows[0].count, 0);
    } finally {
      await database.cleanup();
    }
  });
});

describe("Phase 4 acceptance conversation queue boundary", {
  concurrency: false,
  skip: databaseAvailability.available && redisAvailability.available
    ? false
    : `Skipped: ${databaseAvailability.reason || redisAvailability.reason || "safe integration targets unavailable"}`,
}, () => {
  it("processes a real conversation job into one ready_for_agent Outbox action", async () => {
    const database = await createIsolatedTestDatabase();
    const namespace = `ifixnow-test-p4-acceptance-${process.pid}-${randomUUID().slice(0, 8)}`;
    const queueConfig = getSafeTestQueueConfig({ env: { ...process.env, NODE_ENV: "test" }, namespace });
    const queueRuntime = createQueueRuntime({ config: queueConfig });
    const repositories = createPostgresRepositories({ pool: database.pool });
    const config = resolvePhase4AcceptanceConfig({ env: enabledEnvironment(), driver: "postgres", ...dependencies() });
    const processor = createPhase4AcceptanceProcessor({ pool: database.pool, config });
    const service = createConversationProcessingService({
      config: processingConfig(),
      repositories,
      queueRuntime,
      processor,
    });
    try {
      const fixture = await createConversationFixture(database, { createBatch: false });
      await service.start();
      await service.enqueueConversation(fixture.conversation.id);
      const deadline = Date.now() + 20_000;
      let stored;
      while (Date.now() < deadline) {
        const result = await database.pool.query(
          `SELECT b.status, count(o.id)::int AS outbox_count
           FROM conversation_processing_batches b
           LEFT JOIN outbox_messages o ON o.conversation_id = b.conversation_id
           WHERE b.conversation_id = $1
           GROUP BY b.id, b.status
           ORDER BY b.created_at DESC LIMIT 1`,
          [fixture.conversation.id],
        );
        if (result.rows[0]?.status === "ready_for_agent" && result.rows[0].outbox_count === 1) {
          stored = result.rows[0];
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.deepEqual(stored, { status: "ready_for_agent", outbox_count: 1 });
    } finally {
      await service.close().catch(() => undefined);
      await queueRuntime.close().catch(() => undefined);
      await cleanupSafeTestQueueNamespace({ config: queueConfig }).catch(() => undefined);
      await database.cleanup();
    }
  });
});
