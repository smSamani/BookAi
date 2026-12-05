import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { QUEUE_NAMES } from "../queues/names.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { cleanupSafeTestQueueNamespace, getSafeTestQueueConfig } from "../queues/testSafety.js";

const hasExplicitTarget = Boolean(String(process.env.TEST_REDIS_URL || "").trim());
let targetError;
if (hasExplicitTarget) {
  try {
    getSafeTestQueueConfig({ namespace: `ifixnow-test-preflight-${process.pid}` });
  } catch (error) {
    targetError = error;
  }
}
const skipReason = !hasExplicitTarget ? "prerequisite unavailable" : targetError ? "unsafe target" : false;

function integrationTest(name, callback) {
  return test(name, { skip: skipReason }, callback);
}

async function withIntegrationRuntime(callback, envOverrides = {}) {
  const namespace = `ifixnow-test-${process.pid}-${randomUUID().slice(0, 8)}`;
  const config = getSafeTestQueueConfig({
    env: {
      ...process.env,
      NODE_ENV: "test",
      QUEUE_DEFAULT_ATTEMPTS: "3",
      QUEUE_DEFAULT_BACKOFF_TYPE: "fixed",
      QUEUE_DEFAULT_BACKOFF_DELAY_MS: "100",
      QUEUE_MAX_BACKOFF_DELAY_MS: "1000",
      ...envOverrides,
    },
    namespace,
  });
  const runtime = createQueueRuntime({ config });
  try {
    await runtime.start();
    return await callback({ runtime, config, queue: runtime.getQueue(QUEUE_NAMES.maintenance) });
  } finally {
    await runtime.close().catch(() => undefined);
    await cleanupSafeTestQueueNamespace({ config });
  }
}

function waitForJobEvent(worker, eventName, jobId, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.off?.(eventName, listener);
      reject(new Error(`Timed out waiting for ${eventName} for ${jobId}.`));
    }, timeoutMs);
    timer.unref?.();
    const listener = (job, error) => {
      if (jobId !== null && String(job?.id) !== String(jobId)) return;
      clearTimeout(timer);
      worker.off?.(eventName, listener);
      if (eventName === "failed") reject(error || new Error("Queue job failed."));
      else resolve(job);
    };
    worker.on(eventName, listener);
  });
}

function waitForNextJobEvent(worker, eventName, timeoutMs = 10_000) {
  return waitForJobEvent(worker, eventName, null, timeoutMs);
}

function waitForFinalFailure(worker, jobId, expectedAttempts, timeoutMs = 10_000) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => {
      worker.off?.("failed", listener);
      reject(new Error(`Timed out waiting for final failure for ${jobId}.`));
    }, timeoutMs);
    timer.unref?.();
    const listener = (job, error) => {
      if (String(job?.id) !== String(jobId) || job?.attemptsMade < expectedAttempts) return;
      clearTimeout(timer);
      worker.off?.("failed", listener);
      reject(error || new Error("Queue job failed."));
    };
    worker.on("failed", listener);
  });
}

integrationTest("Redis queue processes a deterministic no-op job", async () => {
  await withIntegrationRuntime(async ({ runtime, queue }) => {
    const worker = await runtime.createWorker(QUEUE_NAMES.maintenance, async (job) => ({ recordId: job.data.recordId }), { autorun: true, name: "test-noop-worker" });
    const completed = waitForNextJobEvent(worker, "completed");
    const job = await runtime.addJob(QUEUE_NAMES.maintenance, "test-noop", { recordType: "test", recordId: "queue-fixture" }, { jobId: `noop-${randomUUID()}` });
    const result = await completed;
    assert.equal(result.id, job.id);
    assert.deepEqual(await queue.getJobCounts("completed"), { completed: 1 });
  });
});

integrationTest("idle worker receives a fresh job without a blocking command timeout", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    let processed = 0;
    const errors = [];
    const worker = await runtime.createWorker(QUEUE_NAMES.maintenance, async () => { processed++; return { ok: true }; }, { autorun: true });
    worker.on("error", error => errors.push(error));
    assert.equal(runtime.manager.connection("worker").options.commandTimeout, 5000);
    assert.equal(worker.opts.connection.options.commandTimeout, 15000);
    await worker.waitUntilReady();
    // Cross the former 5s IORedis command deadline on an idle blocking read.
    await new Promise(resolve => setTimeout(resolve, 6500));
    const completed = waitForNextJobEvent(worker, "completed");
    const job = await runtime.addJob(QUEUE_NAMES.maintenance, "test-idle-wake", { recordType: "test", recordId: "idle-wake" }, { jobId: `idle-${randomUUID()}` });
    assert.equal((await completed).id, job.id);
    assert.equal(processed, 1);
    assert.equal(errors.length, 0, "Idle worker must not time out its blocking read.");
  }, { QUEUE_COMMAND_TIMEOUT_MS: "5000" });
});

integrationTest("transient failures retry with the central bounded policy", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    let attempts = 0;
    const worker = await runtime.createWorker(QUEUE_NAMES.maintenance, async () => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error("temporary fixture failure"), { retryable: true });
      return { ok: true };
    }, { autorun: true, name: "test-retry-worker" });
    const completed = waitForNextJobEvent(worker, "completed");
    const job = await runtime.addJob(QUEUE_NAMES.maintenance, "test-retry", { recordType: "test", recordId: "retry" }, { jobId: `retry-${randomUUID()}` });
    await completed;
    assert.equal(attempts, 2);
    const stored = await runtime.getQueue(QUEUE_NAMES.maintenance).getJob(job.id);
    assert.equal(stored.attemptsMade, 2);
  });
});

integrationTest("permanent failures remain inspectable in bounded failed-job retention", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    const worker = await runtime.createWorker(QUEUE_NAMES.maintenance, async () => {
      throw Object.assign(new Error("permanent fixture failure password=fixture_password"), { retryable: false, permanent: true });
    }, { autorun: true, name: "test-failure-worker" });
    const jobId = `failure-${randomUUID()}`;
    const failed = waitForFinalFailure(worker, jobId, 2);
    const job = await runtime.addJob(QUEUE_NAMES.maintenance, "test-failure", { recordType: "test", recordId: "failure" }, { jobId: jobId, attempts: 2, backoff: { type: "fixed", delay: 100 } });
    await assert.rejects(failed, /permanent fixture failure/);
    const stored = await runtime.getQueue(QUEUE_NAMES.maintenance).getJob(job.id);
    assert.equal(await stored.getState(), "failed");
    assert.equal(stored.attemptsMade, 2);
    assert.doesNotMatch(stored.failedReason, /fixture_password/);
  });
});

integrationTest("stable job IDs prevent duplicate waiting jobs", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    const queueName = QUEUE_NAMES.maintenance;
    const jobId = `dedupe-${randomUUID()}`;
    const first = await runtime.addJob(queueName, "test-dedupe", { recordType: "test", recordId: "dedupe" }, { jobId });
    const second = await runtime.addJob(queueName, "test-dedupe", { recordType: "test", recordId: "dedupe" }, { jobId });
    assert.equal(first.id, second.id);
    // The job is already waiting. Register the completion observer before
    // starting the worker so a fast fixture cannot finish before subscription.
    const worker = await runtime.createWorker(queueName, async () => ({ ok: true }), { autorun: false, name: "test-dedupe-worker" });
    const completed = waitForJobEvent(worker, "completed", first.id);
    const running = worker.run();
    try {
      await Promise.race([completed, running.then(() => { throw new Error("Fixture worker stopped before completion."); })]);
      assert.equal((await runtime.getQueue(queueName).getJobCounts("waiting")).waiting, 0);
    } finally {
      await worker.close();
      await running;
    }
  });
});

integrationTest("health reports queue counts without payloads or credentials", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    const health = await runtime.health();
    assert.equal(health.status, "healthy");
    assert.equal(health.redis.lastErrorCategory, null);
    assert.equal(typeof health.queues[0].counts.waiting, "number");
    assert.doesNotMatch(JSON.stringify(health), /fixture_password|recordId|customer/);
  });
});

integrationTest("the producer connection can reconnect after an explicit disconnect", async () => {
  await withIntegrationRuntime(async ({ runtime }) => {
    const producer = runtime.manager.connection("producer");
    assert.equal(await runtime.manager.ping("producer"), true);
    producer.disconnect();
    if (producer.status !== "end") await new Promise((resolve) => producer.once("end", resolve));
    assert.equal(await runtime.manager.ping("producer"), false);
    assert.equal((await runtime.readiness()).ready, false);
    assert.equal(await runtime.manager.connect("producer"), true);
    assert.equal(await runtime.manager.ping("producer"), true);
  });
});

integrationTest("a worker can be closed and restarted without changing the queue namespace", async () => {
  await withIntegrationRuntime(async ({ runtime, config }) => {
    const firstWorker = await runtime.createWorker(QUEUE_NAMES.maintenance, async () => ({ ok: true }), { autorun: true, name: "test-restart-worker-1" });
    await firstWorker.waitUntilReady();
    await firstWorker.close();
    const secondWorker = await runtime.createWorker(QUEUE_NAMES.maintenance, async (job) => ({ id: job.data.recordId }), { autorun: true, name: "test-restart-worker-2" });
    const completed = waitForNextJobEvent(secondWorker, "completed");
    await runtime.addJob(QUEUE_NAMES.maintenance, "test-restart", { recordType: "test", recordId: "restart" }, { jobId: `restart-${randomUUID()}` });
    await completed;
    assert.match(config.namespace, /^ifixnow-test-/);
  });
});

integrationTest("namespace cleanup removes generated keys without a broad flush", async () => {
  await withIntegrationRuntime(async ({ runtime, config }) => {
    await runtime.addJob(QUEUE_NAMES.maintenance, "test-cleanup", { recordType: "test", recordId: "cleanup" }, { jobId: `cleanup-${randomUUID()}` });
    const sentinelKey = `ifixnow-sentinel-${randomUUID()}`;
    const producer = runtime.manager.connection("producer");
    await producer.set(sentinelKey, "must-survive");
    const removed = await cleanupSafeTestQueueNamespace({ config });
    assert.ok(removed > 0);
    assert.equal(await producer.get(sentinelKey), "must-survive");
    await producer.del(sentinelKey);
  });
});
