import assert from "node:assert/strict";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { resolveQueueConfig } from "../config/queues.js";
import { createQueueRuntime } from "../queues/runtime.js";
import { enqueueMediaProcessingJob } from "../queues/mediaProcessingJobs.js";
import { createMediaProcessingWorker } from "../workers/mediaProcessingWorker.js";

const namespace = `ifixnow-test-media-${randomUUID().slice(0, 8)}`;
let config;
let reason;
try {
  config = resolveQueueConfig({ env: { ...process.env, NODE_ENV: "test", QUEUE_ENABLED: "true", QUEUE_NAMESPACE: namespace } });
} catch (error) {
  reason = error.message;
}

describe("media processing Redis/BullMQ integration", { skip: config ? false : `Skipped: ${reason || "TEST_REDIS_URL is unavailable or unsafe"}` }, () => {
  let runtime;
  let sentinel;
  let sentinelKey;
  let workerController;

  before(async () => {
    runtime = createQueueRuntime({ config });
    sentinel = new Redis(process.env.TEST_REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    await sentinel.connect();
    sentinelKey = `outside-media-namespace-${randomUUID()}`;
    await sentinel.set(sentinelKey, "preserve");
    await runtime.start();
  });

  after(async () => {
    await workerController?.close().catch(() => undefined);
    const queue = runtime?.getQueue?.(config.queueName || "media-processing");
    await queue?.obliterate?.({ force: true }).catch(() => undefined);
    await runtime?.close().catch(() => undefined);
    if (sentinel && sentinelKey) {
      assert.equal(await sentinel.get(sentinelKey), "preserve");
      await sentinel.del(sentinelKey);
    }
    await sentinel?.quit().catch(() => sentinel?.disconnect());
  });

  it("uses an opaque payload, stable job ID, and a single BullMQ attempt", async () => {
    const mediaJobId = randomUUID();
    const job = await enqueueMediaProcessingJob({ queueRuntime: runtime, jobId: mediaJobId });
    const stored = await runtime.getQueue("media-processing").getJob(job.id);
    assert.deepEqual(stored.data, { mediaProcessingJobId: mediaJobId });
    assert.equal(stored.opts.attempts, 1);
    assert.equal(stored.id, `media-processing-${mediaJobId}`);
    const duplicate = await enqueueMediaProcessingJob({ queueRuntime: runtime, jobId: mediaJobId });
    assert.equal(duplicate.id, stored.id);
    await stored.remove();
  });

  it("delivers a real queue job to a worker without owning business retry", async () => {
    let processed = 0;
    let targetJobId;
    let resolveCompleted;
    const completed = new Promise((resolve) => { resolveCompleted = resolve; });
    workerController = await createMediaProcessingWorker({
      queueRuntime: runtime,
      config: { queueName: "media-processing", workerConcurrency: 1 },
      service: { processJob: async (jobId) => { processed += 1; if (jobId === targetJobId) resolveCompleted(jobId); return { outcome: "completed" }; } },
    });
    const mediaJobId = randomUUID();
    targetJobId = mediaJobId;
    await enqueueMediaProcessingJob({ queueRuntime: runtime, jobId: mediaJobId });
    assert.equal(await Promise.race([completed, new Promise((resolve) => setTimeout(() => resolve("timeout"), 5_000))]), mediaJobId);
    assert.equal(processed, 1);
  });
});
