import { Queue, Worker } from "bullmq";
import { createDefaultJobOptions, createSanitizedQueueError, validateJobOptions } from "./retryPolicy.js";
import { assertApprovedQueueName, qualifiedQueueName } from "./names.js";
import { withQueueTimeout } from "./redisConnection.js";

const JOB_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const WORKER_OPTION_KEYS = new Set(["autorun", "concurrency", "maxStalledCount", "stalledInterval", "name"]);

function assertJobName(name) {
  if (typeof name !== "string" || !JOB_NAME_PATTERN.test(name)) throw new TypeError("Queue job names must be opaque bounded identifiers.");
  return name;
}

function countPayload(counts) {
  return {
    waiting: Number(counts.waiting || 0),
    active: Number(counts.active || 0),
    delayed: Number(counts.delayed || 0),
    failed: Number(counts.failed || 0),
    completed: Number(counts.completed || 0),
    paused: Number(counts.paused || 0),
  };
}

export class QueueRegistry {
  constructor({ config, connectionManager, QueueClass = Queue, WorkerClass = Worker } = {}) {
    if (!config || !connectionManager) throw new TypeError("Queue configuration and connection manager are required.");
    this.config = config;
    this.connectionManager = connectionManager;
    this.QueueClass = QueueClass;
    this.WorkerClass = WorkerClass;
    this.queues = new Map();
    this.workers = new Set();
    this.workerConnections = new Set();
    this.closed = false;
  }

  getQueue(name) {
    assertApprovedQueueName(name);
    if (this.closed) throw new Error("Queue registry is closed.");
    if (this.queues.has(name)) return this.queues.get(name);
    const queue = new this.QueueClass(name, {
      connection: this.connectionManager.connection("producer"),
      prefix: this.config.namespace,
      defaultJobOptions: createDefaultJobOptions(this.config),
    });
    queue.on?.("error", (error) => this.connectionManager.recordError(error, "producer"));
    this.queues.set(name, queue);
    return queue;
  }

  async add(name, jobName, data, overrides = {}) {
    const queue = this.getQueue(name);
    const safeJobName = assertJobName(jobName);
    const options = validateJobOptions(overrides, this.config);
    return queue.add(safeJobName, data, options);
  }

  createWorker(name, processor, options = {}) {
    assertApprovedQueueName(name);
    if (typeof processor !== "function") throw new TypeError("A queue worker processor is required.");
    if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Worker options must be an object.");
    const unknown = Object.keys(options).filter((key) => !WORKER_OPTION_KEYS.has(key));
    if (unknown.length) throw new TypeError("Worker options contain an unsupported field.");
    const concurrency = options.concurrency === undefined ? 1 : options.concurrency;
    const maxStalledCount = options.maxStalledCount === undefined ? 1 : options.maxStalledCount;
    const stalledInterval = options.stalledInterval === undefined ? 30_000 : options.stalledInterval;
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) throw new TypeError("Worker concurrency must be an integer between 1 and 20.");
    if (!Number.isInteger(maxStalledCount) || maxStalledCount < 0 || maxStalledCount > 10) throw new TypeError("maxStalledCount must be an integer between 0 and 10.");
    if (!Number.isInteger(stalledInterval) || stalledInterval < 1_000 || stalledInterval > 300_000) throw new TypeError("stalledInterval must be an integer between 1000 and 300000.");
    this.getQueue(name);
    const defaults = createDefaultJobOptions(this.config);
    const safeProcessor = async (job, token, signal) => {
      try {
        return await processor(job, token, signal);
      } catch (error) {
        // BullMQ control-flow errors (for example DelayedError) must reach the
        // Worker unchanged; sanitizing them would turn rescheduling into a job failure.
        if (error?.name === "DelayedError") throw error;
        throw createSanitizedQueueError(error);
      }
    };
    const sharedWorkerConnection = this.connectionManager.connection("worker");
    // BullMQ duplicates this client for blocking BZPOPMIN (up to 10s
    // plus its watchdog). Only its own dedicated client gets a longer
    // command deadline; the shared worker client also renews shorter
    // conversation locks and must retain the configured deadline.
    const workerConnection = typeof sharedWorkerConnection.duplicate === "function"
      ? sharedWorkerConnection.duplicate({commandTimeout:Math.max(this.config.commandTimeoutMs,15_000)})
      : sharedWorkerConnection;
    const ownsWorkerConnection = workerConnection !== sharedWorkerConnection;
    if (ownsWorkerConnection) this.workerConnections.add(workerConnection);
    let worker;
    try {
      worker = new this.WorkerClass(name, safeProcessor, {
        connection: workerConnection,
        prefix: this.config.namespace,
        autorun: options.autorun ?? false,
        concurrency,
        maxStalledCount,
        stalledInterval,
        name: options.name || `ifixnow-${name}-worker`,
        removeOnComplete: defaults.removeOnComplete,
        removeOnFail: defaults.removeOnFail,
      });
    } catch (error) {
      if (ownsWorkerConnection) {
        this.workerConnections.delete(workerConnection);
        workerConnection.disconnect?.();
      }
      throw error;
    }
    worker.on?.("error", (error) => this.connectionManager.recordError(error, "worker"));
    worker.on?.("failed", (_job, error) => this.connectionManager.recordError(error, "worker"));
    this.workers.add(worker);
    return worker;
  }

  async status() {
    const queues = [];
    for (const [name, queue] of this.queues.entries()) {
      try {
        const counts = await withQueueTimeout(
          () => queue.getJobCounts("waiting", "active", "delayed", "failed", "completed", "paused"),
          this.config.commandTimeoutMs,
        );
        const paused = await withQueueTimeout(() => queue.isPaused(), this.config.commandTimeoutMs).catch(() => false);
        queues.push({
          name,
          qualifiedName: qualifiedQueueName(name, this.config.namespace),
          status: "ready",
          paused: Boolean(paused),
          counts: countPayload(counts),
        });
      } catch (error) {
        this.connectionManager.recordError(error, "producer");
        queues.push({
          name,
          qualifiedName: qualifiedQueueName(name, this.config.namespace),
          status: "degraded",
          paused: false,
          counts: countPayload({}),
        });
      }
    }
    return queues;
  }

  async close({ force = false } = {}) {
    if (this.closed) return;
    this.closed = true;
    const failures = [];
    for (const worker of this.workers) {
      try {
        await worker.close(force);
      } catch (error) {
        failures.push(error);
      }
    }
    for (const queue of this.queues.values()) {
      try {
        await queue.close();
      } catch (error) {
        failures.push(error);
      }
    }
    this.workers.clear();
    for (const connection of this.workerConnections) connection.disconnect?.();
    this.workerConnections.clear();
    this.queues.clear();
    if (failures.length) throw failures[0];
  }

  disconnect() {
    for (const worker of this.workers) worker.disconnect?.();
    for (const connection of this.workerConnections) connection.disconnect?.();
    for (const queue of this.queues.values()) queue.disconnect?.();
  }
}
