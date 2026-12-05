import { randomBytes } from "node:crypto";
import { DelayedError } from "bullmq";
import { createConversationLockManager, ConversationLockError } from "../queues/conversationLock.js";
import { enqueueConversationJob } from "../queues/conversationJobs.js";
import { createConversationProcessingScanner } from "./conversationProcessingScanner.js";
import { createConversationProcessingWorker } from "../workers/conversationProcessingWorker.js";

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The conversation processor clock must return a valid time.");
  return date;
}

function sleep(milliseconds) {
  if (milliseconds <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds);
    timer.unref?.();
  });
}

function boundedCode(error, fallback = "conversation_processing_failed") {
  const code = String(error?.code || "").trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,199}$/.test(code) ? code : fallback;
}

function randomOwner(randomBytesImpl = randomBytes) {
  return randomBytesImpl(24).toString("hex");
}

function disabledHealth() {
  return {
    version: 1,
    component: { name: "ifixnow-conversation-processing", type: "conversation-processing" },
    status: "disabled",
    enabled: false,
    scanner: { running: false, lastSuccessfulScan: null, lastFailureCategory: null },
    worker: { running: false },
    metrics: {
      activeJobs: 0,
      lockContentions: 0,
      lockAcquired: 0,
      lockRenewalFailures: 0,
      lockOwnershipLosses: 0,
      batchesCreated: 0,
      messagesBatched: 0,
      debounceExtensions: 0,
      maxWaitTriggered: 0,
      processingFailures: 0,
      staleClaimsRecovered: 0,
      lastSuccessfulBatchAt: null,
      lastErrorCategory: null,
    },
    queue: { waiting: 0, active: 0, delayed: 0, failed: 0 },
  };
}

function queueMetrics(queueHealth, queueName) {
  const queue = queueHealth?.queues?.find((entry) => entry.name === queueName);
  return queue ? {
    waiting: queue.counts.waiting,
    active: queue.counts.active,
    delayed: queue.counts.delayed,
    failed: queue.counts.failed,
  } : { waiting: 0, active: 0, delayed: 0, failed: 0 };
}

function createPlaceholderProcessor() {
  return Object.freeze({
    async processTurn({ conversationId, messageIds }) {
      return {
        outcome: "ready_for_agent",
        conversationId,
        messageIds: [...messageIds],
        processor: "p4-t08-placeholder",
      };
    },
  });
}

export function createUnavailableConversationProcessingService() {
  return Object.freeze({
    enabled: false,
    start: async () => false,
    close: async () => undefined,
    enqueueConversation: async () => ({ enqueued: false, disabled: true }),
    processJob: async () => ({ outcome: "disabled" }),
    health: async () => disabledHealth(),
  });
}

export function createConversationProcessingService({
  config,
  repositories,
  queueRuntime,
  logger,
  clock = () => new Date(),
  processor = createPlaceholderProcessor(),
  randomBytesImpl = randomBytes,
  lockManager,
  random = Math.random,
} = {}) {
  if (!config?.enabled) return createUnavailableConversationProcessingService();
  if (!repositories?.conversationProcessingRepository) throw new TypeError("A conversation processing repository is required.");
  if (!queueRuntime || typeof queueRuntime.assertReady !== "function") throw new TypeError("A queue runtime is required.");
  if (!processor || typeof processor.processTurn !== "function") throw new TypeError("A conversation turn processor is required.");

  let started = false;
  let closed = false;
  let scanner;
  let workerController;
  let lockManagerInstance = lockManager;
  let lastErrorCategory = null;
  const activeLocks = new Set();
  const contentionCounts = new Map();
  const metrics = {
    activeJobs: 0,
    lockContentions: 0,
    lockAcquired: 0,
    lockRenewalFailures: 0,
    lockOwnershipLosses: 0,
    batchesCreated: 0,
    messagesBatched: 0,
    debounceExtensions: 0,
    maxWaitTriggered: 0,
    processingFailures: 0,
    staleClaimsRecovered: 0,
    lastSuccessfulBatchAt: null,
  };

  function jitterDelay() {
    const span = config.lockRetryMaxMs - config.lockRetryMinMs;
    return config.lockRetryMinMs + (span > 0 ? Math.floor(Math.max(0, Math.min(0.999999, Number(random()) || 0)) * (span + 1)) : 0);
  }

  async function createLockManagerIfNeeded() {
    if (lockManagerInstance) return lockManagerInstance;
    await queueRuntime.manager.connect("worker");
    lockManagerInstance = createConversationLockManager({
      client: queueRuntime.manager.connection("worker"),
      namespace: queueRuntime.config.namespace,
      ttlMs: config.lockTtlMs,
      renewIntervalMs: config.lockRenewIntervalMs,
      randomBytesImpl,
    });
    return lockManagerInstance;
  }

  async function enqueueConversation(conversationId, { delay = 0 } = {}) {
    if (!started && !config.enabled) return { enqueued: false, disabled: true };
    return enqueueConversationJob({ queueRuntime, config, conversationId, delay });
  }

  async function collectDebouncedMessages(conversationId, lock) {
    let messages = await repositories.conversationProcessingRepository.listUnbatchedMessages(conversationId, { limit: config.scanBatchSize });
    if (!messages.length || config.debounceMs === 0) {
      return { messages, cutoffAt: nowDate(clock), maxWaitTriggered: false };
    }
    const firstAt = nowDate(clock).getTime();
    const deadline = firstAt + config.debounceMaxWaitMs;
    let knownIds = new Set(messages.map((message) => message.messageId));
    let maxWaitTriggered = false;
    while (Date.now() < deadline) {
      lock.assertOwned();
      const remaining = Math.max(0, deadline - Date.now());
      const waitFor = Math.min(config.debounceMs, remaining);
      if (waitFor === 0) {
        maxWaitTriggered = true;
        break;
      }
      await sleep(waitFor);
      lock.assertOwned();
      const current = await repositories.conversationProcessingRepository.listUnbatchedMessages(conversationId, { limit: config.scanBatchSize });
      const hasNewMessage = current.some((message) => !knownIds.has(message.messageId));
      messages = current;
      if (hasNewMessage && Date.now() < deadline) {
        metrics.debounceExtensions += 1;
        knownIds = new Set(current.map((message) => message.messageId));
        continue;
      }
      if (Date.now() >= deadline) maxWaitTriggered = true;
      break;
    }
    if (Date.now() >= deadline) maxWaitTriggered = true;
    const cutoffAt = nowDate(clock);
    const finalMessages = await repositories.conversationProcessingRepository.listUnbatchedMessages(conversationId, {
      before: cutoffAt,
      limit: config.scanBatchSize,
    });
    return { messages: finalMessages, cutoffAt, maxWaitTriggered };
  }

  async function deferContention(job, token, conversationId) {
    const count = (contentionCounts.get(conversationId) || 0) + 1;
    contentionCounts.set(conversationId, count);
    metrics.lockContentions += 1;
    if (count > config.lockMaxContentionAttempts || typeof job?.moveToDelayed !== "function") {
      contentionCounts.delete(conversationId);
      return { outcome: "lock_contended_deferred" };
    }
    const delay = jitterDelay();
    await job.moveToDelayed(Date.now() + delay, token);
    throw new DelayedError();
  }

  async function processJob({ job, token, conversationId } = {}) {
    metrics.activeJobs += 1;
    let lock;
    let batch;
    let claimOwner;
    let shouldWakeAgain = false;
    try {
      const repository = repositories.conversationProcessingRepository;
      await repository.recoverStaleBatches({ conversationId, limit: 1, now: nowDate(clock) });
      if (!(await repository.hasEligibleWork(conversationId, { now: nowDate(clock) }))) return { outcome: "no_work" };
      const manager = await createLockManagerIfNeeded();
      lock = await manager.acquire(conversationId);
      if (!lock) return deferContention(job, token, conversationId);
      activeLocks.add(lock);
      metrics.lockAcquired += 1;
      const debounce = await collectDebouncedMessages(conversationId, lock);
      if (debounce.maxWaitTriggered) metrics.maxWaitTriggered += 1;
      lock.assertOwned();
      claimOwner = randomOwner(randomBytesImpl);
      const claimed = await repository.claimOrCreateBatch({
        conversationId,
        messages: debounce.messages,
        cutoffAt: debounce.cutoffAt,
        owner: claimOwner,
        leaseDurationMs: config.lockTtlMs,
        now: nowDate(clock),
      });
      batch = claimed.batch;
      if (claimed.created) {
        metrics.batchesCreated += 1;
        metrics.messagesBatched += claimed.messages.length;
      }
      lock.assertOwned();
      const result = await processor.processTurn({
        conversationId,
        messageIds: claimed.messages.map((message) => message.messageId),
        batchId: batch.id,
      });
      lock.assertOwned();
      await repository.completeBatch(batch.id, claimOwner, { completedAt: nowDate(clock) });
      contentionCounts.delete(conversationId);
      metrics.lastSuccessfulBatchAt = nowDate(clock).toISOString();
      shouldWakeAgain = await repository.hasEligibleWork(conversationId, { now: nowDate(clock) });
      return {
        outcome: result?.outcome || "ready_for_agent",
        batchId: batch.id,
        maxWaitTriggered: debounce.maxWaitTriggered,
      };
    } catch (error) {
      lastErrorCategory = boundedCode(error);
      if (error instanceof ConversationLockError && error.code === "conversation_lock_renewal_failed") metrics.lockRenewalFailures += 1;
      if (error instanceof ConversationLockError && error.code === "conversation_lock_lost") metrics.lockOwnershipLosses += 1;
      if (batch && lock && !lock.lost && !(error instanceof ConversationLockError)) {
        try {
          await repositories.conversationProcessingRepository.failBatch(batch.id, claimOwner, {
            failureCode: boundedCode(error),
            retryAt: new Date(nowDate(clock).getTime() + config.lockRetryMaxMs),
            updatedAt: nowDate(clock),
          });
        } catch (failureError) {
          lastErrorCategory = boundedCode(failureError);
        }
        metrics.processingFailures += 1;
        return { outcome: "failed_recoverable" };
      }
      throw error;
    } finally {
      metrics.activeJobs -= 1;
      if (lock) {
        await lock.release().catch((error) => {
          lastErrorCategory = boundedCode(error, "conversation_lock_release_failed");
        });
        activeLocks.delete(lock);
      }
      if (shouldWakeAgain && !lock?.lost) {
        await enqueueConversation(conversationId).catch((error) => {
          lastErrorCategory = boundedCode(error, "conversation_queue_enqueue_failed");
        });
      }
    }
  }

  scanner = createConversationProcessingScanner({
    repository: repositories.conversationProcessingRepository,
    queueRuntime,
    config,
    logger,
    clock,
    onScan: (result) => { metrics.staleClaimsRecovered += result.staleRecovered; },
  });

  async function start() {
    if (started) return true;
    if (closed) throw new Error("The conversation processing service is closed.");
    await queueRuntime.assertReady();
    await createLockManagerIfNeeded();
    try {
      workerController = await createConversationProcessingWorker({ queueRuntime, service: { processJob }, config, logger });
      await workerController.worker?.waitUntilReady?.();
      await scanner.start();
      started = true;
      return true;
    } catch (error) {
      await scanner.stop().catch(() => undefined);
      await workerController?.close().catch(() => undefined);
      workerController = undefined;
      throw error;
    }
  }

  async function close() {
    if (closed) return;
    closed = true;
    await scanner.stop();
    await workerController?.close();
    for (const lock of activeLocks) await lock.stopRenewal().catch(() => undefined);
    started = false;
  }

  async function health() {
    if (!started) {
      const base = disabledHealth();
      return { ...base, enabled: true, status: closed ? "closed" : "stopped" };
    }
    const queueHealth = await queueRuntime.health().catch(() => ({ status: "degraded", queues: [] }));
    const repositoryMetrics = await repositories.conversationProcessingRepository.getMetrics().catch(() => ({}));
    const scannerHealth = scanner.health();
    const workerHealth = workerController?.health() || { running: false };
    const running = scannerHealth.running && workerHealth.running;
    const queueReady = queueHealth.status === "healthy";
    return {
      version: 1,
      component: { name: "ifixnow-conversation-processing", type: "conversation-processing" },
      status: running && queueReady && !lastErrorCategory ? "healthy" : "degraded",
      enabled: true,
      scanner: scannerHealth,
      worker: workerHealth,
      metrics: {
        ...metrics,
        ...repositoryMetrics,
        lastErrorCategory,
      },
      queue: queueMetrics(queueHealth, config.queueName),
    };
  }

  return Object.freeze({
    enabled: true,
    start,
    close,
    enqueueConversation,
    processJob,
    health,
    scanner,
    get lockManager() { return lockManagerInstance; },
  });
}
