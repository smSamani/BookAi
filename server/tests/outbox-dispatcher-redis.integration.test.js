import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterEach, describe, it } from "node:test";
import { adapterError } from "../integrations/whatsapp/errors.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { resolveOutboxDispatcherConfig } from "../config/outboxDispatcher.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createOutboxDispatcher } from "../services/outboxDispatcher.js";
import { createOutboxDeliveryWorker } from "../workers/outboxDeliveryWorker.js";
import { QUEUE_NAMES } from "../queues/names.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { cleanupSafeTestQueueNamespace, getSafeTestQueueConfig } from "../queues/testSafety.js";

const explicitRedisTarget = Boolean(String(process.env.TEST_REDIS_URL || "").trim());
const redisContainerName = String(process.env.P4_T06_REDIS_CONTAINER_NAME || "").trim();
const databaseAvailability = await probeTestDatabase();
let redisConfigurationError;
if (explicitRedisTarget) {
  try {
    getSafeTestQueueConfig({ namespace: `ifixnow-test-p4-t06-preflight-${process.pid}` });
  } catch (error) {
    redisConfigurationError = error;
  }
}
const suiteSkipReason = !explicitRedisTarget
  ? "Skipped: TEST_REDIS_URL is not explicitly configured."
  : redisConfigurationError
    ? `Skipped: ${redisConfigurationError.code || "unsafe TEST_REDIS_URL"}.`
    : !databaseAvailability.available
      ? `Skipped: ${databaseAvailability.reason || "safe PostgreSQL target unavailable"}.`
      : false;
const outageSkipReason = suiteSkipReason || !redisContainerName
  ? suiteSkipReason || "Skipped: P4_T06_REDIS_CONTAINER_NAME is required for live Redis stop/start verification."
  : false;

const SYNTHETIC_KEY = Buffer.alloc(32, 29).toString("base64");
const SYNTHETIC_TARGET = "15550000001@c.us";
const SYNTHETIC_SESSION = "default";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

async function waitFor(predicate, { label, timeoutMs = 20_000, intervalMs = 50 } = {}) {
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

async function waitForRedisContainer(containerName) {
  return waitFor(() => {
    try {
      execFileSync("docker", ["exec", containerName, "redis-cli", "ping"], { stdio: "pipe", timeout: 2_000 });
      return true;
    } catch {
      return false;
    }
  }, { label: "Redis container readiness", timeoutMs: 15_000, intervalMs: 100 });
}

function dispatcherConfig(overrides = {}) {
  return {
    enabled: true,
    scanIntervalMs: 60_000,
    scanBatchSize: 20,
    workerConcurrency: 1,
    leaseDurationMs: 30_000,
    maxAttempts: 3,
    retryBaseDelayMs: 100,
    retryMaxDelayMs: 1_000,
    shutdownGraceMs: 3_000,
    ...overrides,
  };
}

function acceptedResult(label) {
  return {
    provider: "waha",
    sessionName: SYNTHETIC_SESSION,
    externalMessageId: `true_${SYNTHETIC_TARGET}_synthetic_${label}`,
    externalChatId: SYNTHETIC_TARGET,
    acceptedAt: new Date().toISOString(),
    providerStatus: "accepted",
  };
}

async function seedOutbox(repositories, protector, label, { availableAt = new Date() } = {}) {
  const identityId = randomUUID();
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const outboxId = randomUUID();
  const body = `Synthetic P4-T06 response ${label}`;
  await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    id: identityId,
    customerId: null,
    channel: "whatsapp",
    externalUserId: `synthetic-p4-t06-${label}-${randomUUID()}`,
    channelMetadata: { connector: "waha_webjs", sessionName: SYNTHETIC_SESSION, fixture: true },
  });
  await repositories.conversationRepository.createConversation({
    id: conversationId,
    customerId: null,
    channelIdentityId: identityId,
  });
  const message = await repositories.messageRepository.createMessage({
    id: messageId,
    conversationId,
    channel: "whatsapp",
    direction: "outbound",
    contentType: "text",
    senderType: "agent",
    recipientChannelIdentityId: identityId,
    body,
    status: "queued",
    createdAt: availableAt,
    updatedAt: availableAt,
  });
  await repositories.channelIdentityRepository.updateProtectedRecipientTarget(
    identityId,
    protector.protect({ channel: "whatsapp", normalizedTarget: SYNTHETIC_TARGET, identityId }),
  );
  const outbox = await repositories.outboxRepository.createOutboxMessage({
    id: outboxId,
    messageId: message.id,
    conversationId,
    channel: "whatsapp",
    recipientIdentityId: identityId,
    content: { type: "text", text: body },
    idempotencyKey: `synthetic-p4-t06-${label}-${randomUUID()}`,
    availableAt,
    createdAt: availableAt,
    updatedAt: availableAt,
  });
  return { identityId, conversationId, messageId, outboxId: outbox.outbox.id, body };
}

async function readState(harness) {
  const outbox = await harness.repositories.outboxRepository.findOutboxMessageById(harness.value.outboxId);
  const message = await harness.repositories.messageRepository.findMessageById(harness.value.messageId);
  return { outbox, message };
}

async function createHarness({ label, adapterFactory, outboxConfig = {}, availableAt } = {}) {
  const namespace = `ifixnow-test-p4-t06-${process.pid}-${randomUUID().slice(0, 8)}`;
  const queueConfig = getSafeTestQueueConfig({
    env: {
      ...process.env,
      NODE_ENV: "test",
      QUEUE_DEFAULT_ATTEMPTS: "3",
      QUEUE_DEFAULT_BACKOFF_TYPE: "fixed",
      QUEUE_DEFAULT_BACKOFF_DELAY_MS: "100",
      QUEUE_MAX_BACKOFF_DELAY_MS: "1000",
    },
    namespace,
  });
  const queueRuntime = createQueueRuntime({ config: queueConfig });
  const database = await createIsolatedTestDatabase({ env: { ...process.env, NODE_ENV: "test" } });
  const repositories = createPostgresRepositories({ pool: database.pool });
  const protector = createRecipientTargetProtector({ key: SYNTHETIC_KEY, keyVersion: "v1" });
  const value = await seedOutbox(repositories, protector, label, { availableAt });
  const logs = [];
  const logger = {
    info: (event, details) => logs.push({ level: "info", event, details }),
    warn: (event, details) => logs.push({ level: "warn", event, details }),
    error: (event, details) => logs.push({ level: "error", event, details }),
  };
  const adapter = adapterFactory
    ? await adapterFactory({ repositories, value })
    : {
      config: { sessionName: SYNTHETIC_SESSION },
      async sendText() { return acceptedResult(label); },
    };
  const config = dispatcherConfig(outboxConfig);
  const dispatcher = createOutboxDispatcher({
    config,
    repositories,
    queueRuntime,
    adapter,
    recipientTargetProtector: protector,
    logger,
  });
  await queueRuntime.start();
  return { namespace, queueConfig, queueRuntime, database, repositories, protector, value, adapter, config, dispatcher, logger, logs, extraWorkers: [] };
}

async function disposeHarness(harness) {
  const failures = [];
  try { await harness.dispatcher.close(); } catch (error) { failures.push(error); }
  for (const worker of harness.extraWorkers) {
    try { await worker.close(); } catch (error) { failures.push(error); }
  }
  try { await harness.queueRuntime.close(); } catch (error) { failures.push(error); }
  try { await harness.database.cleanup(); } catch (error) { failures.push(error); }
  try { await cleanupSafeTestQueueNamespace({ config: harness.queueConfig }); } catch (error) { failures.push(error); }
  if (failures.length) throw failures[0];
}

async function waitForRetryEligibility(harness) {
  const state = await waitFor(async () => {
    const current = await readState(harness);
    return ["pending", "failed"].includes(current.outbox?.status)
      && current.outbox.sendPhase === "not_started"
      && current.outbox.attemptCount >= 1
      && new Date(current.outbox.availableAt).getTime() > Date.now()
      ? current
      : false;
  }, { label: "PostgreSQL transient retry state" });
  await waitFor(async () => (await getQueueJob(harness, `outbox-${harness.value.outboxId}`)) === undefined, { label: "completed retry job cleanup" });
  const delay = Math.max(0, new Date(state.outbox.availableAt).getTime() - Date.now());
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay + 50));
  return state;
}

async function getQueueJob(harness, jobId) {
  return harness.queueRuntime.getQueue(QUEUE_NAMES.outboundDispatch).getJob(jobId);
}

describe("P4-T06 live Redis/BullMQ Dispatcher integration", { skip: suiteSkipReason }, () => {
  afterEach(() => new Promise((resolve) => setImmediate(resolve)));

  it("enqueues an opaque job, processes it through a real Worker, and reuses the stable ID safely", async () => {
    const started = deferred();
    const release = deferred();
    let sends = 0;
    const harness = await createHarness({
      label: "success",
      adapterFactory: async ({ repositories, value }) => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText(input) {
          sends += 1;
          const current = await repositories.outboxRepository.findOutboxMessageById(value.outboxId);
          assert.equal(current.sendPhase, "submission_started");
          started.resolve(input);
          await release.promise;
          return acceptedResult("success");
        },
      }),
    });
    try {
      await harness.dispatcher.start();
      const input = await started.promise;
      assert.deepEqual(input, { sessionName: SYNTHETIC_SESSION, recipientExternalId: SYNTHETIC_TARGET, text: harness.value.body });
      const jobId = `outbox-${harness.value.outboxId}`;
      const job = await waitFor(() => getQueueJob(harness, jobId), { label: "active Outbox BullMQ job" });
      assert.equal(job.name, "outbox-delivery");
      assert.deepEqual(job.data, { outboxId: harness.value.outboxId });
      assert.equal(job.opts.attempts, 1);
      const serializedJob = JSON.stringify({ data: job.data, opts: job.opts });
      assert.equal(serializedJob.includes(harness.value.body), false);
      assert.equal(serializedJob.includes(SYNTHETIC_TARGET), false);
      release.resolve();
      await waitFor(async () => (await readState(harness)).outbox.status === "sent", { label: "sent Outbox state" });
      await waitFor(async () => (await getQueueJob(harness, jobId)) === undefined, { label: "handled job cleanup" });
      const duplicate = await harness.queueRuntime.addJob(
        QUEUE_NAMES.outboundDispatch,
        "outbox-delivery",
        { outboxId: harness.value.outboxId },
        { jobId, attempts: 1 },
      );
      assert.equal(duplicate.id, jobId);
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(sends, 1);
      assert.doesNotMatch(JSON.stringify(harness.logs), new RegExp(`${harness.value.body}|${SYNTHETIC_TARGET}`));
    } finally {
      release.resolve();
      await disposeHarness(harness);
    }
  });

  it("allows only one of two real Workers to submit a competing duplicate", async () => {
    const started = deferred();
    const release = deferred();
    let sends = 0;
    const harness = await createHarness({
      label: "concurrent",
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          started.resolve();
          await release.promise;
          return acceptedResult("concurrent");
        },
      }),
    });
    try {
      const secondWorker = await createOutboxDeliveryWorker({
        queueRuntime: harness.queueRuntime,
        deliveryService: harness.dispatcher.deliveryService,
        config: harness.config,
      });
      harness.extraWorkers.push(secondWorker);
      await harness.dispatcher.start();
      await started.promise;
      const duplicateJobId = `outbox-${harness.value.outboxId}-competing`;
      await harness.queueRuntime.addJob(
        QUEUE_NAMES.outboundDispatch,
        "outbox-delivery",
        { outboxId: harness.value.outboxId },
        { jobId: duplicateJobId, attempts: 1 },
      );
      release.resolve();
      await waitFor(async () => (await readState(harness)).outbox.status === "sent", { label: "concurrent sent state" });
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(sends, 1);
    } finally {
      release.resolve();
      await disposeHarness(harness);
    }
  });

  it("owns transient retry timing in PostgreSQL and succeeds after a later scan", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "transient",
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          if (sends === 1) throw adapterError("provider_unavailable", "Synthetic transient outage", { retryable: true });
          return acceptedResult("transient");
        },
      }),
    });
    try {
      await harness.dispatcher.start();
      const first = await waitForRetryEligibility(harness);
      assert.equal(first.outbox.attemptCount, 1);
      assert.equal(first.outbox.leaseOwner, null);
      assert.match(first.outbox.availableAt, /^20\d\d-/);
      assert.equal(sends, 1);
      const scan = await harness.dispatcher.scanner.scanOnce();
      assert.equal(scan.enqueued, 1);
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.status === "sent" ? current : false;
      }, { label: "transient retry success" });
      assert.equal(final.outbox.attemptCount, 2);
      assert.equal(sends, 2);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("stops safe transient failures at the PostgreSQL attempt limit", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "exhaustion",
      outboxConfig: { maxAttempts: 2 },
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          throw adapterError("provider_unavailable", "Synthetic repeated outage", { retryable: true });
        },
      }),
    });
    try {
      await harness.dispatcher.start();
      await waitForRetryEligibility(harness);
      assert.equal((await harness.dispatcher.scanner.scanOnce()).enqueued, 1);
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.status === "dead_letter" ? current : false;
      }, { label: "attempt exhaustion dead letter" });
      assert.equal(final.outbox.attemptCount, 2);
      assert.equal(sends, 2);
      assert.equal((await harness.dispatcher.scanner.scanOnce()).enqueued, 0);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("dead-letters permanent failures without a retry loop", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "permanent",
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          throw adapterError("unauthorized", "Synthetic permanent failure", { retryable: false });
        },
      }),
    });
    try {
      await harness.dispatcher.start();
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.status === "dead_letter" ? current : false;
      }, { label: "permanent dead letter" });
      assert.equal(final.message.status, "failed");
      assert.equal(sends, 1);
      assert.equal((await harness.dispatcher.scanner.scanOnce()).enqueued, 0);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("quarantines ambiguous outcomes and excludes them from later scans", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "ambiguous",
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          throw adapterError("unknown_outcome", "Synthetic ambiguous result", { retryable: false });
        },
      }),
    });
    try {
      await harness.dispatcher.start();
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.sendPhase === "outcome_unknown" ? current : false;
      }, { label: "ambiguous outcome quarantine" });
      assert.equal(final.outbox.status, "failed");
      assert.equal(final.message.status, "failed");
      assert.equal(sends, 1);
      assert.equal((await harness.dispatcher.scanner.scanOnce()).enqueued, 0);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("recovers an expired pre-submission lease and delivers it", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "pre-send-recovery",
      availableAt: new Date(Date.now() - 5_000),
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          return acceptedResult("pre-send-recovery");
        },
      }),
    });
    try {
      const oldNow = new Date(Date.now() - 5_000);
      const claimed = await harness.repositories.outboxRepository.claimOutboxMessage(harness.value.outboxId, {
        now: oldNow,
        leaseOwner: "synthetic-stale-worker",
        leaseDurationMs: 1_000,
        maxAttemptCount: 3,
      });
      assert.equal(claimed.sendPhase, "claimed");
      await harness.dispatcher.start();
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.status === "sent" ? current : false;
      }, { label: "pre-submission stale recovery" });
      assert.equal(final.outbox.sendPhase, "provider_accepted");
      assert.equal(sends, 1);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("quarantines an expired post-submission lease without resending", async () => {
    let sends = 0;
    const harness = await createHarness({
      label: "post-send-recovery",
      availableAt: new Date(Date.now() - 5_000),
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() {
          sends += 1;
          return acceptedResult("post-send-recovery");
        },
      }),
    });
    try {
      const oldNow = new Date(Date.now() - 5_000);
      const claimed = await harness.repositories.outboxRepository.claimOutboxMessage(harness.value.outboxId, {
        now: oldNow,
        leaseOwner: "synthetic-stale-worker",
        leaseDurationMs: 1_000,
        maxAttemptCount: 3,
      });
      await harness.repositories.outboxRepository.markOutboxSubmissionStarted(claimed.id, claimed.leaseToken, { startedAt: oldNow });
      await harness.dispatcher.start();
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.sendPhase === "outcome_unknown" ? current : false;
      }, { label: "post-submission stale quarantine" });
      assert.equal(final.outbox.status, "failed");
      assert.equal(final.message.status, "failed");
      assert.equal(sends, 0);
    } finally {
      await disposeHarness(harness);
    }
  });

  it("cleans only its namespace and preserves an external sentinel key", async () => {
    const harness = await createHarness({ label: "cleanup" });
    const sentinel = `ifixnow-p4-t06-sentinel-${randomUUID()}`;
    try {
      await harness.queueRuntime.manager.connection("producer").set(sentinel, "must-survive");
      await harness.dispatcher.close();
      await harness.queueRuntime.close();
      await harness.database.cleanup();
      await cleanupSafeTestQueueNamespace({ config: harness.queueConfig });
      const probe = new Redis(harness.queueConfig.redisUrl, { maxRetriesPerRequest: 1, retryStrategy: () => null });
      try {
        assert.equal(await probe.get(sentinel), "must-survive");
        await probe.del(sentinel);
      } finally {
        await probe.quit().catch(() => probe.disconnect());
      }
    } finally {
      if (!harness.queueRuntime.manager.closed) await disposeHarness(harness);
    }
  });

  it("preserves PostgreSQL work across a real Redis stop/start", { skip: outageSkipReason }, async () => {
    let stopped = false;
    const harness = await createHarness({
      label: "redis-outage",
      adapterFactory: async () => ({
        config: { sessionName: SYNTHETIC_SESSION },
        async sendText() { return acceptedResult("redis-outage"); },
      }),
    });
    try {
      execFileSync("docker", ["stop", redisContainerName], { stdio: "pipe", timeout: 15_000 });
      stopped = true;
      const failedScan = await harness.dispatcher.scanner.scanOnce();
      assert.equal(failedScan.enqueued, 0);
      assert.equal(failedScan.enqueueFailures, 1);
      const pending = await readState(harness);
      assert.equal(pending.outbox.status, "pending");
      execFileSync("docker", ["start", redisContainerName], { stdio: "pipe", timeout: 15_000 });
      await waitForRedisContainer(redisContainerName);
      stopped = false;
      await harness.dispatcher.close();
      await harness.queueRuntime.close();
      const recoveredQueueRuntime = createQueueRuntime({ config: harness.queueConfig });
      const recoveredDispatcher = createOutboxDispatcher({
        config: harness.config,
        repositories: harness.repositories,
        queueRuntime: recoveredQueueRuntime,
        adapter: harness.adapter,
        recipientTargetProtector: harness.protector,
        logger: harness.logger,
      });
      harness.queueRuntime = recoveredQueueRuntime;
      harness.dispatcher = recoveredDispatcher;
      await recoveredQueueRuntime.start();
      await recoveredDispatcher.start();
      const final = await waitFor(async () => {
        const current = await readState(harness);
        return current.outbox.status === "sent" ? current : false;
      }, { label: "post-outage delivery" });
      assert.equal(final.message.status, "sent");
    } finally {
      if (stopped) {
        execFileSync("docker", ["start", redisContainerName], { stdio: "pipe", timeout: 15_000 });
        await waitForRedisContainer(redisContainerName);
      }
      await disposeHarness(harness);
    }
  });
});

describe("P4-T06 dispatcher configuration integration guard", { skip: suiteSkipReason }, () => {
  it("accepts the explicit isolated Redis target only through TEST_REDIS_URL", () => {
    const config = getSafeTestQueueConfig({ namespace: `ifixnow-test-p4-t06-config-${process.pid}` });
    const dispatcher = resolveOutboxDispatcherConfig({
      env: { OUTBOX_DISPATCHER_ENABLED: "true" },
      driver: "postgres",
      queue: config,
      whatsappAdapter: { enabled: true, requestTimeoutMs: 5_000 },
    });
    assert.equal(dispatcher.enabled, true);
    assert.equal(config.redis.database, 15);
    assert.match(config.namespace, /test/);
  });
});
