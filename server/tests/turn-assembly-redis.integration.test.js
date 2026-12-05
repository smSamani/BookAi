import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import test from "node:test";
import { resolveTurnAssemblyConfig } from "../config/turnAssembly.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { cleanupSafeTestQueueNamespace, getSafeTestQueueConfig } from "../queues/testSafety.js";
import { QUEUE_NAMES } from "../queues/names.js";
import { enqueueTurnFinalization, turnAssemblyJobId } from "../queues/turnAssemblyJobs.js";
import { createTurnAssemblyWorker } from "../workers/turnAssemblyWorker.js";

const hasExplicitTarget = Boolean(String(process.env.TEST_REDIS_URL || "").trim());
let targetError;
if (hasExplicitTarget) {
  try {
    getSafeTestQueueConfig({ env: { ...process.env, NODE_ENV: "test" }, namespace: `ifixnow-test-p5t01d-probe-${process.pid}` });
  } catch (error) {
    targetError = error;
  }
}
const skipReason = !hasExplicitTarget ? "TEST_REDIS_URL is unavailable" : targetError ? "TEST_REDIS_URL is unsafe" : false;

function integrationTest(name, callback) {
  return test(name, { skip: skipReason }, callback);
}

function waitForCompleted(worker, jobId, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.off?.("completed", onCompleted);
      reject(new Error(`Timed out waiting for turn finalization job ${jobId}.`));
    }, timeoutMs);
    timer.unref?.();
    const onCompleted = (job, result) => {
      if (String(job?.id) !== String(jobId)) return;
      clearTimeout(timer);
      worker.off?.("completed", onCompleted);
      resolve({ job, result });
    };
    worker.on("completed", onCompleted);
  });
}

function turnConfig() {
  return resolveTurnAssemblyConfig({
    env: {
      NODE_ENV: "test",
      TURN_ASSEMBLY_ENABLED: "true",
      QUEUE_ENABLED: "true",
      TEST_REDIS_URL: process.env.TEST_REDIS_URL,
      QUEUE_NAMESPACE: "ifixnow-test-p5t01d-placeholder",
    },
    driver: "postgres",
    queue: { enabled: true },
  });
}

async function withRuntime(callback) {
  const namespace = `ifixnow-test-p5t01d-${process.pid}-${randomUUID().slice(0, 8)}`;
  const config = getSafeTestQueueConfig({
    env: {
      ...process.env,
      NODE_ENV: "test",
      QUEUE_DEFAULT_ATTEMPTS: "3",
      QUEUE_NAMESPACE: namespace,
    },
    namespace,
  });
  const runtime = createQueueRuntime({ config });
  const turnAssemblyConfig = { ...turnConfig(), queueName: QUEUE_NAMES.turnAssembly };
  try {
    await runtime.start();
    return await callback({ runtime, config, turnAssemblyConfig });
  } finally {
    await runtime.close().catch(() => undefined);
    await cleanupSafeTestQueueNamespace({ config }).catch(() => undefined);
  }
}

integrationTest("uses the real turn queue contract and keeps duplicate scheduling bounded", async () => {
  await withRuntime(async ({ runtime, config }) => {
    const turnId = "11111111-1111-4111-8111-111111111111";
    const first = await enqueueTurnFinalization({ queueRuntime: runtime, normalizedTurnId: turnId, delay: 250 });
    const second = await enqueueTurnFinalization({ queueRuntime: runtime, normalizedTurnId: turnId, delay: 250 });
    const queue = runtime.getQueue(QUEUE_NAMES.turnAssembly);
    const stored = await queue.getJob(turnAssemblyJobId(turnId));
    assert.equal(first.id, second.id);
    assert.equal(stored.name, "finalize-turn");
    assert.deepEqual(stored.data, { normalizedTurnId: turnId });
    assert.equal(stored.opts.attempts, 1);
    assert.equal(stored.opts.jobId, turnAssemblyJobId(turnId));
    assert.equal((await queue.getJobCounts("delayed")).delayed, 1);
    assert.doesNotMatch(JSON.stringify(stored.data), /text|transcript|description|recipient|token|secret|provider/i);
    assert.match(config.namespace, /^ifixnow-test-p5t01d-/);
  });
});

integrationTest("runs one finalization through two competing real BullMQ workers", async () => {
  await withRuntime(async ({ runtime, turnAssemblyConfig }) => {
    const calls = [];
    const service = {
      async processJob(job) {
        calls.push(job.data.normalizedTurnId);
        return { outcome: "finalized" };
      },
    };
    const firstWorker = await createTurnAssemblyWorker({ queueRuntime: runtime, service, config: turnAssemblyConfig });
    const secondWorker = await createTurnAssemblyWorker({ queueRuntime: runtime, service, config: turnAssemblyConfig });
    try {
      await Promise.all([firstWorker.worker.waitUntilReady(), secondWorker.worker.waitUntilReady()]);
      const job = await enqueueTurnFinalization({ queueRuntime: runtime, normalizedTurnId: randomUUID() });
      await Promise.race([waitForCompleted(firstWorker.worker, job.id), waitForCompleted(secondWorker.worker, job.id)]);
      assert.deepEqual(calls, [job.data.normalizedTurnId]);
    } finally {
      await secondWorker.close();
      await firstWorker.close();
    }
  });
});

integrationTest("restarts a turn worker without losing a queued PostgreSQL-owned wake-up", async () => {
  await withRuntime(async ({ runtime, turnAssemblyConfig }) => {
    const calls = [];
    const service = { async processJob(job) { calls.push(job.data.normalizedTurnId); return { outcome: "finalized" }; } };
    const firstWorker = await createTurnAssemblyWorker({ queueRuntime: runtime, service, config: turnAssemblyConfig });
    await firstWorker.worker.waitUntilReady();
    await firstWorker.close();

    const job = await enqueueTurnFinalization({ queueRuntime: runtime, normalizedTurnId: randomUUID() });
    assert.equal((await runtime.getQueue(QUEUE_NAMES.turnAssembly).getJobState(job.id)), "waiting");
    const restartedWorker = await createTurnAssemblyWorker({ queueRuntime: runtime, service, config: turnAssemblyConfig });
    try {
      await restartedWorker.worker.waitUntilReady();
      await waitForCompleted(restartedWorker.worker, job.id);
      assert.deepEqual(calls, [job.data.normalizedTurnId]);
    } finally {
      await restartedWorker.close();
    }
  });
});

integrationTest("reports Redis loss, reconnects explicitly, and cleans only the generated namespace", async () => {
  await withRuntime(async ({ runtime, config, turnAssemblyConfig }) => {
    const producer = runtime.manager.connection("producer");
    const sentinelKey = `ifixnow-p5t01d-sentinel-${randomUUID()}`;
    await producer.set(sentinelKey, "must-survive");
    producer.disconnect();
    if (producer.status !== "end") await new Promise((resolve) => producer.once("end", resolve));
    assert.equal(await runtime.manager.ping("producer"), false);
    assert.equal((await runtime.readiness()).ready, false);
    assert.equal(await runtime.manager.connect("producer"), true);
    assert.equal(await runtime.manager.ping("producer"), true);

    const calls = [];
    const service = { async processJob(job) { calls.push(job.data.normalizedTurnId); return { outcome: "finalized" }; } };
    const worker = await createTurnAssemblyWorker({ queueRuntime: runtime, service, config: turnAssemblyConfig });
    try {
      const job = await enqueueTurnFinalization({ queueRuntime: runtime, normalizedTurnId: randomUUID() });
      await waitForCompleted(worker.worker, job.id);
      assert.equal(calls.length, 1);
      await worker.close();
    } finally {
      await worker.close().catch(() => undefined);
    }
    await runtime.close();
    const checkClient = new Redis(config.redisUrl, { lazyConnect: false, maxRetriesPerRequest: 1, retryStrategy: () => null });
    try {
      assert.equal(await checkClient.get(sentinelKey), "must-survive");
      const removed = await cleanupSafeTestQueueNamespace({ config });
      assert.ok(removed >= 1);
      assert.equal(await checkClient.get(sentinelKey), "must-survive");
    } finally {
      await checkClient.del(sentinelKey).catch(() => undefined);
      await checkClient.quit().catch(() => checkClient.disconnect());
    }
  });
});
