import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { after, before, describe, it, test } from "node:test";
import { resolveConversationProcessingConfig } from "../config/conversationProcessing.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { getSafeTestQueueConfig, cleanupSafeTestQueueNamespace } from "../queues/testSafety.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { QUEUE_NAMES } from "../queues/names.js";
import { createConversationLockManager } from "../queues/conversationLock.js";
import { enqueueConversationJob } from "../queues/conversationJobs.js";
import { createConversationProcessingWorker } from "../workers/conversationProcessingWorker.js";
import { createConversationProcessingService } from "../services/conversationProcessing.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitFor(predicate, { label, timeoutMs = 20_000, intervalMs = 25 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Timed out waiting for ${label || "condition"}.${lastError ? ` Last error: ${lastError.message}` : ""}`);
}

function fixtureConversationConfig(overrides = {}) {
  return {
    enabled: true,
    queueName: QUEUE_NAMES.conversationProcessing,
    scanIntervalMs: 250,
    scanBatchSize: 20,
    workerConcurrency: 2,
    lockTtlMs: 4_000,
    lockRenewIntervalMs: 1_000,
    lockRetryMinMs: 50,
    lockRetryMaxMs: 150,
    lockMaxContentionAttempts: 5,
    debounceMs: 60,
    debounceMaxWaitMs: 180,
    shutdownTimeoutMs: 5_000,
    ...overrides,
  };
}

function safeQueueEnv(namespace) {
  return {
    ...process.env,
    NODE_ENV: "test",
    QUEUE_ENABLED: "true",
    QUEUE_NAMESPACE: namespace,
    QUEUE_DEFAULT_ATTEMPTS: "3",
    QUEUE_DEFAULT_BACKOFF_DELAY_MS: "100",
    QUEUE_MAX_BACKOFF_DELAY_MS: "1000",
  };
}

class FakeRedis {
  constructor() {
    this.values = new Map();
  }

  now = () => Date.now();

  purge(key) {
    const entry = this.values.get(key);
    if (entry && entry.expiresAt <= this.now()) this.values.delete(key);
    return this.values.get(key);
  }

  async set(key, value, mode, ttl, nx) {
    assert.equal(mode, "PX");
    assert.equal(nx, "NX");
    this.purge(key);
    if (this.values.has(key)) return null;
    this.values.set(key, { value, expiresAt: this.now() + ttl });
    return "OK";
  }

  async eval(script, _keyCount, key, token, ttl) {
    this.purge(key);
    const entry = this.values.get(key);
    if (!entry || entry.value !== token) return 0;
    if (String(script).includes("pexpire")) {
      entry.expiresAt = this.now() + Number(ttl);
      return 1;
    }
    this.values.delete(key);
    return 1;
  }
}

test("conversation processing configuration is disabled by default and validates bounds", () => {
  const disabled = resolveConversationProcessingConfig({ env: { NODE_ENV: "development" }, driver: "json", queue: { enabled: false } });
  assert.equal(disabled.enabled, false);
  assert.throws(
    () => resolveConversationProcessingConfig({
      env: { NODE_ENV: "development", CONVERSATION_PROCESSING_ENABLED: "true", CONVERSATION_LOCK_TTL_MS: "1000", CONVERSATION_LOCK_RENEW_INTERVAL_MS: "1000" },
      driver: "postgres",
      queue: { enabled: true },
    }),
    /RENEW_INTERVAL/i,
  );
  assert.throws(
    () => resolveConversationProcessingConfig({
      env: { NODE_ENV: "development", CONVERSATION_DEBOUNCE_MS: "2000", CONVERSATION_DEBOUNCE_MAX_WAIT_MS: "1000" },
      driver: "json",
      queue: { enabled: false },
    }),
    /DEBOUNCE_MAX_WAIT/i,
  );
  assert.throws(
    () => resolveConversationProcessingConfig({
      env: { NODE_ENV: "development", CONVERSATION_PROCESSING_ENABLED: "true" },
      driver: "json",
      queue: { enabled: true },
    }),
    /PostgreSQL/i,
  );
});

test("conversation locks use ownership tokens and atomic owner checks", async () => {
  const redis = new FakeRedis();
  let tokenSeed = 7;
  const manager = createConversationLockManager({
    client: redis,
    namespace: "ifixnow-test-lock",
    ttlMs: 1_500,
    renewIntervalMs: 500,
    randomBytesImpl: () => Buffer.alloc(32, tokenSeed++),
  });
  const conversationId = randomUUID();
  const first = await manager.acquire(conversationId);
  assert.ok(first);
  assert.equal(await manager.acquire(conversationId), null);
  assert.equal(await redis.eval("release", 1, first.key, "wrong-owner"), 0);
  assert.equal(await first.renew(), true);
  assert.equal(await first.release(), true);
  const second = await manager.acquire(conversationId);
  assert.ok(second);
  assert.notEqual(first.token, second.token);
  assert.equal(await second.release(), true);
});

test("conversation processing enforces a maximum debounce wait without duplicating message IDs", async () => {
  const conversationId = randomUUID();
  const messageIds = Array.from({ length: 8 }, () => randomUUID());
  const batches = [];
  let listCalls = 0;
  let completed = false;
  const repository = {
    async listEligibleConversationIds() { return []; },
    async recoverStaleBatches() { return 0; },
    async hasEligibleWork() { return !completed; },
    async listUnbatchedMessages() {
      listCalls += 1;
      const count = Math.min(listCalls, messageIds.length);
      return messageIds.slice(0, count).map((messageId, index) => ({
        messageId,
        conversationId,
        receivedAt: new Date(1_000 + index).toISOString(),
        contentType: "text",
        senderType: "customer",
      }));
    },
    async claimOrCreateBatch({ messages }) {
      batches.push(messages);
      return { created: true, batch: { id: randomUUID() }, messages };
    },
    async completeBatch() { completed = true; },
    async failBatch() { throw new Error("Unexpected fixture failure."); },
    async findBatchById() { return undefined; },
    async listBatchMessages() { return []; },
    async getMetrics() { return {}; },
  };
  const lock = {
    lost: false,
    assertOwned() { return true; },
    async release() { return true; },
    async stopRenewal() {},
  };
  const service = createConversationProcessingService({
    config: fixtureConversationConfig({ debounceMs: 20, debounceMaxWaitMs: 70 }),
    repositories: { conversationProcessingRepository: repository },
    queueRuntime: { assertReady: async () => true, addJob: async () => undefined, manager: {} },
    lockManager: { async acquire() { return lock; } },
    processor: {
      async processTurn(input) {
        return { outcome: "ready_for_agent", messageIds: input.messageIds };
      },
    },
  });
  const keepAlive = setInterval(() => {}, 1_000);
  let result;
  try {
    result = await service.processJob({ conversationId, job: {}, token: "unit-token" });
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(result.outcome, "ready_for_agent");
  assert.equal(result.maxWaitTriggered, true);
  assert.equal(batches.length, 1);
  assert.ok(batches[0].length >= 2);
  assert.equal(new Set(batches[0].map((message) => message.messageId)).size, batches[0].length);
});

const databaseAvailability = await probeTestDatabase();
let redisAvailability = { available: false, reason: "TEST_REDIS_URL is not configured." };
let redisConfig;
if (process.env.TEST_REDIS_URL) {
  try {
    redisConfig = getSafeTestQueueConfig({ env: { ...process.env, NODE_ENV: "test" }, namespace: `ifixnow-test-probe-${process.pid}` });
    const client = new Redis(redisConfig.redisUrl, { lazyConnect: false, connectTimeout: 2_000, commandTimeout: 2_000, maxRetriesPerRequest: 1, retryStrategy: () => null });
    await client.ping();
    await client.quit().catch(() => client.disconnect());
    redisAvailability = { available: true };
  } catch {
    redisAvailability = { available: false, reason: "safe Redis target unavailable." };
  }
}

const postgresIntegrationEnabled = databaseAvailability.available;
const redisIntegrationEnabled = postgresIntegrationEnabled && redisAvailability.available;
const redisContainerName = String(process.env.P4_T08_REDIS_CONTAINER_NAME || "").trim();

function customerlessConversation(repositories, label) {
  return repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    customerId: null,
    channel: "whatsapp",
    externalUserId: `conversation-ordering-${label}-${randomUUID()}`,
    channelMetadata: { fixture: true, task: "p4-t08" },
  }).then(({ identity }) => repositories.conversationRepository.findOrCreateActiveConversation({
    customerId: null,
    channelIdentityId: identity.id,
  }).then(({ conversation }) => ({ identity, conversation })));
}

async function addInboundMessages(repositories, conversationId, identityId, count, createdAt = new Date()) {
  const messages = [];
  for (let index = 0; index < count; index += 1) {
    const result = await repositories.messageRepository.createInboundMessageIdempotent({
      id: randomUUID(),
      conversationId,
      channel: "whatsapp",
      direction: "inbound",
      contentType: "text",
      senderType: "customer",
      senderRole: "customer",
      senderChannelIdentityId: identityId,
      body: `synthetic fragment ${index}`,
      sanitizedText: `synthetic fragment ${index}`,
      externalMessageId: `synthetic-ordering-${randomUUID()}`,
      createdAt,
      updatedAt: createdAt,
    });
    messages.push(result.message);
  }
  return messages;
}

describe("P4-T08 PostgreSQL conversation ordering", { skip: postgresIntegrationEnabled ? false : `Skipped: ${databaseAvailability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  it("persists an ordered batch without consuming source messages and recovers stale claims", async () => {
    const fixture = await customerlessConversation(repositories, "repository");
    const timestampValue = new Date("2026-08-04T12:00:00.000Z");
    const messages = await addInboundMessages(repositories, fixture.conversation.id, fixture.identity.id, 3, timestampValue);
    const expectedIds = messages.map((message) => message.id).sort();
    const owner = "repository-owner-token-00000001";
    const claimed = await repositories.conversationProcessingRepository.claimOrCreateBatch({
      conversationId: fixture.conversation.id,
      messages: await repositories.conversationProcessingRepository.listUnbatchedMessages(fixture.conversation.id),
      cutoffAt: new Date("2026-08-04T12:00:01.000Z"),
      owner,
      leaseDurationMs: 2_000,
      now: timestampValue,
    });
    assert.equal(claimed.created, true);
    assert.deepEqual(claimed.messages.map((message) => message.messageId), expectedIds);
    assert.equal((await repositories.messageRepository.listMessagesForConversation(fixture.conversation.id)).every((message) => message.status === "received"), true);

    await database.pool.query(
      "UPDATE conversation_processing_batches SET lease_expires_at = $2, updated_at = $2 WHERE id = $1",
      [claimed.batch.id, new Date("2026-08-04T11:59:00.000Z")],
    );
    assert.equal(await repositories.conversationProcessingRepository.recoverStaleBatches({ conversationId: fixture.conversation.id, now: timestampValue }), 1);
    const reclaimed = await repositories.conversationProcessingRepository.claimOrCreateBatch({
      conversationId: fixture.conversation.id,
      messages: [],
      cutoffAt: timestampValue,
      owner: "repository-owner-token-00000002",
      leaseDurationMs: 2_000,
      now: timestampValue,
    });
    assert.equal(reclaimed.created, false);
    assert.equal(reclaimed.batch.id, claimed.batch.id);
    await repositories.conversationProcessingRepository.completeBatch(reclaimed.batch.id, "repository-owner-token-00000002", { completedAt: timestampValue });
    assert.equal(await repositories.conversationProcessingRepository.hasEligibleWork(fixture.conversation.id, { now: timestampValue }), false);

    const later = await addInboundMessages(repositories, fixture.conversation.id, fixture.identity.id, 1, new Date("2026-08-04T12:00:02.000Z"));
    assert.equal(await repositories.conversationProcessingRepository.hasEligibleWork(fixture.conversation.id, { now: timestampValue }), true);
    const next = await repositories.conversationProcessingRepository.listUnbatchedMessages(fixture.conversation.id);
    assert.deepEqual(next.map((message) => message.messageId), [later[0].id]);
  });
});

describe("P4-T08 live Redis/BullMQ ordering", { concurrency: false, skip: redisIntegrationEnabled ? false : `Skipped: ${redisAvailability.reason || databaseAvailability.reason || "safe integration targets unavailable"}` }, () => {
  let database;
  let repositories;
  let queueRuntime;
  let service;
  let extraWorker;
  let queueConfig;
  let sentinelKey;
  let sentinelClient;

  before(async () => {
    const namespace = `ifixnow-test-p4-t08-${process.pid}-${randomUUID().slice(0, 8)}`;
    queueConfig = getSafeTestQueueConfig({ env: safeQueueEnv(namespace), namespace });
    queueRuntime = createQueueRuntime({ config: queueConfig });
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await extraWorker?.close().catch(() => undefined);
    await service?.close().catch(() => undefined);
    await queueRuntime?.close().catch(() => undefined);
    if (queueConfig) await cleanupSafeTestQueueNamespace({ config: queueConfig }).catch(() => undefined);
    await sentinelClient?.quit().catch(() => sentinelClient?.disconnect());
    await database?.cleanup();
  });

  it("serializes one conversation, batches rapid fragments, and permits cross-conversation concurrency", async () => {
    const first = await customerlessConversation(repositories, "first");
    const second = await customerlessConversation(repositories, "second");
    const initialTimestamp = new Date();
    const firstMessages = await addInboundMessages(repositories, first.conversation.id, first.identity.id, 3, initialTimestamp);
    await addInboundMessages(repositories, second.conversation.id, second.identity.id, 1, initialTimestamp);
    const firstStarted = deferred();
    const secondStarted = deferred();
    const releaseFirst = deferred();
    const records = [];
    const activeByConversation = new Map();
    const maxByConversation = new Map();
    const processor = {
      async processTurn({ conversationId, messageIds }) {
        const active = (activeByConversation.get(conversationId) || 0) + 1;
        activeByConversation.set(conversationId, active);
        maxByConversation.set(conversationId, Math.max(maxByConversation.get(conversationId) || 0, active));
        records.push({ conversationId, messageIds: [...messageIds], active });
        if (conversationId === first.conversation.id && records.filter((record) => record.conversationId === conversationId).length === 1) {
          const job = await queueRuntime.getQueue(QUEUE_NAMES.conversationProcessing).getJob(`conversation-${conversationId}`);
          assert.deepEqual(job.data, { conversationId });
          assert.equal(job.opts.attempts, 1);
          assert.doesNotMatch(JSON.stringify(job.data), /synthetic fragment|external|@c\.us/);
          firstStarted.resolve();
          await releaseFirst.promise;
        } else if (conversationId === second.conversation.id) {
          secondStarted.resolve();
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        activeByConversation.set(conversationId, active - 1);
        return { outcome: "ready_for_agent" };
      },
    };
    service = createConversationProcessingService({
      config: fixtureConversationConfig(),
      repositories,
      queueRuntime,
      processor,
    });
    await service.start();
    extraWorker = await createConversationProcessingWorker({
      queueRuntime,
      service,
      config: fixtureConversationConfig(),
    });
    await firstStarted.promise;
    await secondStarted.promise;
    sentinelClient = new Redis(queueConfig.redisUrl, { lazyConnect: false, maxRetriesPerRequest: 1, retryStrategy: () => null });
    sentinelKey = `outside-p4-t08-sentinel-${randomUUID()}`;
    await sentinelClient.set(sentinelKey, "survive");

    const duringProcessing = await repositories.messageRepository.createInboundMessageIdempotent({
      conversationId: first.conversation.id,
      channel: "whatsapp",
      direction: "inbound",
      contentType: "text",
      senderType: "customer",
      senderRole: "customer",
      senderChannelIdentityId: first.identity.id,
      body: "synthetic message during processing",
      sanitizedText: "synthetic message during processing",
      externalMessageId: `synthetic-ordering-during-${randomUUID()}`,
      createdAt: new Date(),
    });
    await queueRuntime.addJob(
      QUEUE_NAMES.conversationProcessing,
      "process-conversation",
      { conversationId: first.conversation.id },
      { jobId: `competition-${randomUUID()}`, attempts: 1 },
    );
    releaseFirst.resolve();

    await waitFor(() => records.filter((record) => record.conversationId === first.conversation.id).length === 2, { label: "new message wake-up" });
    const firstRecords = records.filter((record) => record.conversationId === first.conversation.id);
    assert.deepEqual(firstRecords[0].messageIds, firstMessages.map((message) => message.id).sort());
    assert.deepEqual(firstRecords[1].messageIds, [duringProcessing.message.id]);
    assert.equal(maxByConversation.get(first.conversation.id), 1);
    assert.equal(maxByConversation.get(second.conversation.id), 1);
    assert.equal(records.some((record) => record.conversationId === first.conversation.id && record.active > 1), false);
    await extraWorker.close();
    extraWorker = undefined;
    await service.close();
    service = undefined;
  });

  it("renews a live lock beyond its TTL and protects it from a competing owner", async () => {
    await queueRuntime.manager.connect("worker");
    const manager = createConversationLockManager({
      client: queueRuntime.manager.connection("worker"),
      namespace: queueConfig.namespace,
      ttlMs: 1_200,
      renewIntervalMs: 300,
    });
    const conversationId = randomUUID();
    const owner = await manager.acquire(conversationId);
    assert.ok(owner);
    assert.equal(await manager.acquire(conversationId), null);
    await delay(1_600);
    assert.doesNotThrow(() => owner.assertOwned());
    assert.equal(await owner.release(), true);
    const reclaimed = await manager.acquire(conversationId);
    assert.ok(reclaimed);
    await reclaimed.release();
  });

  it("processes durable work after a Worker is stopped and restarted", async () => {
    const namespace = `ifixnow-test-p4-t08-worker-restart-${process.pid}-${randomUUID().slice(0, 8)}`;
    const localQueueConfig = getSafeTestQueueConfig({ env: safeQueueEnv(namespace), namespace });
    const localQueueRuntime = createQueueRuntime({ config: localQueueConfig });
    const localConversation = await customerlessConversation(repositories, "worker-restart");
    await addInboundMessages(repositories, localConversation.conversation.id, localConversation.identity.id, 1);
    const localConfig = fixtureConversationConfig({ scanIntervalMs: 60_000, debounceMs: 0, debounceMaxWaitMs: 0 });
    const processed = deferred();
    const localService = createConversationProcessingService({
      config: localConfig,
      repositories,
      queueRuntime: localQueueRuntime,
      processor: {
        async processTurn(input) {
          processed.resolve(input);
          return { outcome: "ready_for_agent" };
        },
      },
    });
    let firstWorker;
    let secondWorker;
    try {
      await localQueueRuntime.start();
      firstWorker = await createConversationProcessingWorker({ queueRuntime: localQueueRuntime, service: localService, config: localConfig });
      await firstWorker.worker.waitUntilReady();
      await delay(100);
      await firstWorker.close(false);
      await enqueueConversationJob({ queueRuntime: localQueueRuntime, config: localConfig, conversationId: localConversation.conversation.id });
      secondWorker = await createConversationProcessingWorker({ queueRuntime: localQueueRuntime, service: localService, config: localConfig });
      await secondWorker.worker.waitUntilReady();
      const result = await processed.promise;
      assert.deepEqual(result.messageIds.length, 1);
      const stored = await waitFor(async () => {
        const current = await database.pool.query(
          "SELECT status, message_count FROM conversation_processing_batches WHERE conversation_id = $1",
          [localConversation.conversation.id],
        );
        return current.rows[0]?.status === "ready_for_agent" ? current : false;
      }, { label: "restarted worker batch completion" });
      assert.deepEqual(stored.rows, [{ status: "ready_for_agent", message_count: 1 }]);
    } finally {
      await secondWorker?.close().catch(() => undefined);
      await firstWorker?.close().catch(() => undefined);
      await localService.close().catch(() => undefined);
      await localQueueRuntime.close().catch(() => undefined);
      await cleanupSafeTestQueueNamespace({ config: localQueueConfig }).catch(() => undefined);
    }
  });

  it("cleans only the generated Redis namespace and preserves an outside sentinel", async () => {
    const queue = queueRuntime.getQueue(QUEUE_NAMES.conversationProcessing);
    await queueRuntime.addJob(QUEUE_NAMES.conversationProcessing, "process-conversation", { conversationId: randomUUID() }, { jobId: `cleanup-${randomUUID()}`, attempts: 1 });
    await cleanupSafeTestQueueNamespace({ config: queueConfig });
    assert.equal(await sentinelClient.get(sentinelKey), "survive");
    assert.equal(await sentinelClient.get(`${queueConfig.namespace}:conversation-lock:fixture`), null);
    void queue;
  });

  it("keeps PostgreSQL work pending across a real Redis stop/start and resumes after runtime restart", { skip: redisContainerName ? false : "Skipped: P4_T08_REDIS_CONTAINER_NAME is required for live Redis outage verification." }, async () => {
    const namespace = `ifixnow-test-p4-t08-outage-${process.pid}-${randomUUID().slice(0, 8)}`;
    const localQueueConfig = getSafeTestQueueConfig({
      env: {
        ...safeQueueEnv(namespace),
        QUEUE_CONNECTION_TIMEOUT_MS: "100",
        QUEUE_COMMAND_TIMEOUT_MS: "100",
        QUEUE_MAX_RECONNECT_ATTEMPTS: "0",
        QUEUE_MAX_RETRIES_PER_REQUEST: "0",
      },
      namespace,
    });
    const localQueueRuntime = createQueueRuntime({ config: localQueueConfig });
    const localConversation = await customerlessConversation(repositories, "redis-outage");
    await addInboundMessages(repositories, localConversation.conversation.id, localConversation.identity.id, 1);
    const localConfig = fixtureConversationConfig({ scanIntervalMs: 60_000, debounceMs: 0, debounceMaxWaitMs: 0 });
    const processed = deferred();
    const localService = createConversationProcessingService({
      config: localConfig,
      repositories,
      queueRuntime: localQueueRuntime,
      processor: {
        async processTurn(input) {
          processed.resolve(input);
          return { outcome: "ready_for_agent" };
        },
      },
    });
    let stopped = false;
    try {
      await localQueueRuntime.start();
      execFileSync("docker", ["stop", redisContainerName], { stdio: "pipe", timeout: 15_000 });
      stopped = true;
      const failedScan = await localService.scanner.scanOnce();
      assert.equal(failedScan.enqueued, 0);
      assert.equal(failedScan.enqueueFailures, 1);
      assert.equal(await repositories.conversationProcessingRepository.hasEligibleWork(localConversation.conversation.id), true);

      execFileSync("docker", ["start", redisContainerName], { stdio: "pipe", timeout: 15_000 });
      stopped = false;
      await localQueueRuntime.close();
      const recoveredQueueRuntime = createQueueRuntime({ config: localQueueConfig });
      const recoveredService = createConversationProcessingService({
        config: localConfig,
        repositories,
        queueRuntime: recoveredQueueRuntime,
        processor: {
          async processTurn(input) {
            processed.resolve(input);
            return { outcome: "ready_for_agent" };
          },
        },
      });
      try {
        await waitFor(async () => {
          try {
            return await recoveredQueueRuntime.manager.connect("producer");
          } catch {
            return false;
          }
        }, { label: "Redis after container restart" });
        await recoveredService.start();
        const result = await processed.promise;
        assert.equal(result.conversationId, localConversation.conversation.id);
        assert.equal(await repositories.conversationProcessingRepository.hasEligibleWork(localConversation.conversation.id), false);
      } finally {
        await recoveredService.close().catch(() => undefined);
        await recoveredQueueRuntime.close().catch(() => undefined);
      }
    } finally {
      if (stopped) execFileSync("docker", ["start", redisContainerName], { stdio: "pipe", timeout: 15_000 });
      await localService.close().catch(() => undefined);
      await localQueueRuntime.close().catch(() => undefined);
      await cleanupSafeTestQueueNamespace({ config: localQueueConfig }).catch(() => undefined);
    }
  });
});
