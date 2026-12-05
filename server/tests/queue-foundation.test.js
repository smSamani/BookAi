import assert from "node:assert/strict";
import test from "node:test";
import { DelayedError } from "bullmq";
import { resolveQueueConfig } from "../config/queues.js";
import { QueueRegistry } from "../queues/queueRegistry.js";
import { createQueueRuntime } from "../queues/runtime.js";
import {
  classifyQueueFailure,
  createDefaultJobOptions,
  sanitizeQueueFailure,
  validateJobOptions,
} from "../queues/retryPolicy.js";
import { QUEUE_NAMES } from "../queues/names.js";

function enabledConfig() {
  return resolveQueueConfig({
    env: {
      NODE_ENV: "development",
      QUEUE_ENABLED: "true",
      QUEUE_REDIS_URL: "redis://fixture_user:fixture_password@127.0.0.1:6379/1",
      QUEUE_NAMESPACE: "ifixnow-development-unit",
      QUEUE_DEFAULT_ATTEMPTS: "3",
      QUEUE_DEFAULT_BACKOFF_DELAY_MS: "1000",
      QUEUE_MAX_BACKOFF_DELAY_MS: "60000",
    },
  });
}

class FakeQueue {
  constructor(name, options) {
    this.name = name;
    this.options = options;
    this.listeners = new Map();
    this.jobs = [];
  }

  on(event, listener) {
    this.listeners.set(event, listener);
    return this;
  }

  async add(jobName, data, options) {
    const job = { id: options.jobId || `job-${this.jobs.length + 1}`, name: jobName, data, opts: options };
    this.jobs.push(job);
    return job;
  }

  async getJobCounts() {
    return { waiting: this.jobs.length, active: 0, delayed: 0, failed: 0, completed: 0, paused: 0 };
  }

  async isPaused() { return false; }
  async close() { this.closed = true; }
  disconnect() { this.disconnected = true; }
}

class FakeWorker {
  constructor(name, processor, options) {
    this.name = name;
    this.processor = processor;
    this.options = options;
    this.listeners = new Map();
  }

  on(event, listener) {
    this.listeners.set(event, listener);
    return this;
  }

  async close(force) { this.closed = true; this.force = force; }
  disconnect() { this.disconnected = true; }
}

function fakeManager() {
  const calls = { connect: 0, close: 0 };
  return {
    calls,
    connection(role) { return { role }; },
    recordError() {},
    async connect() { calls.connect += 1; return true; },
    async readiness() { return { status: "ready", ready: true, lastErrorCategory: null }; },
    status() { return { enabled: true, status: "ready", roles: {} }; },
    async close() { calls.close += 1; },
  };
}

test("default retry and retention options are bounded and centralized", () => {
  const config = enabledConfig();
  const options = createDefaultJobOptions(config);
  assert.equal(options.attempts, 3);
  assert.deepEqual(options.backoff, { type: "fixed", delay: 1000 });
  assert.deepEqual(options.removeOnComplete, { age: 86400, count: 500 });
  assert.deepEqual(options.removeOnFail, { age: 604800, count: 1000 });
  assert.throws(() => validateJobOptions({ attempts: 4 }, config), /attempts must be an integer between 1 and 3/);
  assert.throws(() => validateJobOptions({ removeOnFail: false }, config), /Only bounded/);
  assert.throws(() => validateJobOptions({ backoff: { type: "fixed", delay: 60001 } }, config), /backoff.delay/);
  assert.throws(() => validateJobOptions({ backoff: { type: "exponential", delay: 30000 } }, config), /maximum delay/);
});

test("job option validation preserves stable IDs and does not mutate caller input", () => {
  const config = enabledConfig();
  const input = { attempts: 2, backoff: { type: "exponential", delay: 500 }, jobId: "booking-opaque-1" };
  const copy = structuredClone(input);
  const options = validateJobOptions(input, config);
  assert.deepEqual(input, copy);
  assert.deepEqual(options, copy);
  assert.throws(() => validateJobOptions({ jobId: "contains:colon" }, config), /opaque identifier/);
});

test("queue failures are classified and sanitized without stack traces or secrets", () => {
  const error = Object.assign(new Error("Redis password=fixture_password failed"), { code: "ECONNREFUSED", retryable: true });
  assert.equal(classifyQueueFailure(error), "transient");
  const safe = sanitizeQueueFailure(error);
  assert.equal(safe.category, "transient");
  assert.doesNotMatch(safe.message, /fixture_password/);
  assert.equal(classifyQueueFailure({ permanent: true }), "permanent");
  assert.equal(classifyQueueFailure({ uncertainSideEffect: true }), "uncertain_side_effect");
});

test("worker failures are sanitized before BullMQ can persist failed metadata", async () => {
  const config = enabledConfig();
  const manager = fakeManager();
  const registry = new QueueRegistry({ config, connectionManager: manager, QueueClass: FakeQueue, WorkerClass: FakeWorker });
  const worker = registry.createWorker(QUEUE_NAMES.maintenance, async () => {
    throw Object.assign(new Error("provider password=fixture_password"), { code: "provider_failed", retryable: false, permanent: true });
  });
  await assert.rejects(worker.processor({}), (error) => {
    assert.equal(error.name, "QueueJobFailure");
    assert.equal(error.failureCategory, "permanent");
    assert.equal(error.retryable, false);
    assert.doesNotMatch(error.message, /fixture_password/);
    assert.doesNotMatch(error.stack, /fixture_password/);
    return true;
  });
  await registry.close();
});

test("BullMQ control-flow errors remain intact for bounded rescheduling", async () => {
  const config = enabledConfig();
  const manager = fakeManager();
  const registry = new QueueRegistry({ config, connectionManager: manager, QueueClass: FakeQueue, WorkerClass: FakeWorker });
  const worker = registry.createWorker(QUEUE_NAMES.maintenance, async () => {
    throw new DelayedError();
  });
  await assert.rejects(worker.processor({}), (error) => error instanceof DelayedError);
  await registry.close();
});

test("queue registry rejects unknown names, reuses approved queues, and applies central options", async () => {
  const config = enabledConfig();
  const manager = fakeManager();
  const registry = new QueueRegistry({ config, connectionManager: manager, QueueClass: FakeQueue, WorkerClass: FakeWorker });
  const first = registry.getQueue(QUEUE_NAMES.maintenance);
  const second = registry.getQueue(QUEUE_NAMES.maintenance);
  assert.equal(first, second);
  assert.equal(first.options.prefix, config.namespace);
  assert.throws(() => registry.getQueue("unknown-queue"), /not approved/);
  const job = await registry.add(QUEUE_NAMES.maintenance, "test-noop", { recordType: "test", recordId: "fixture" }, { jobId: "job-1" });
  assert.equal(job.id, "job-1");
  assert.equal(job.opts.jobId, "job-1");
  await registry.close();
});

test("queue runtime startup, health, and shutdown are explicit and idempotent", async () => {
  const config = enabledConfig();
  const manager = fakeManager();
  const runtime = createQueueRuntime({ config, connectionManager: manager, QueueClass: FakeQueue, WorkerClass: FakeWorker });
  await runtime.start();
  await runtime.start();
  assert.equal(manager.calls.connect, 1);
  await runtime.addJob(QUEUE_NAMES.maintenance, "test-noop", { recordType: "test", recordId: "fixture" }, { jobId: "runtime-job" });
  const health = await runtime.health();
  assert.equal(health.status, "healthy");
  assert.equal(health.redis.status, "ready");
  assert.equal(health.queues[0].name, QUEUE_NAMES.maintenance);
  await runtime.close();
  await runtime.close();
  assert.equal(manager.calls.close, 1);
});

test("disabled queue runtime has safe health and does not require Redis", async () => {
  const config = resolveQueueConfig({ env: { NODE_ENV: "development", QUEUE_ENABLED: "false" } });
  const runtime = createQueueRuntime({ config });
  assert.equal(await runtime.start(), false);
  const health = await runtime.health();
  assert.equal(health.status, "disabled");
  assert.equal(health.capabilities.queueing, false);
  await runtime.close();
});
