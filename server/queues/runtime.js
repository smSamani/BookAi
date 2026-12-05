import { QueueRegistry } from "./queueRegistry.js";
import { RedisConnectionManager, QueueConnectionError, withQueueTimeout } from "./redisConnection.js";

function healthCheck(name, status, code, observedAt, safeMessage) {
  return {
    name,
    status,
    observedAt,
    code,
    ...(safeMessage ? { safeMessage } : {}),
  };
}

function disabledHealth() {
  const observedAt = new Date().toISOString();
  return {
    version: 1,
    component: { name: "ifixnow-queue-foundation", type: "queue" },
    status: "disabled",
    checks: [healthCheck("queue_configuration", "pass", "QUEUE_DISABLED", observedAt)],
    observedAt,
    capabilities: { queueing: false, workers: false, deadLetterInspection: false },
    metrics: { queueDepth: 0, failureCount: 0 },
  };
}

export function createQueueRuntime({ config, connectionManager, QueueClass, WorkerClass } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Queue configuration is required.");
  const manager = connectionManager || new RedisConnectionManager({ config });
  const registry = new QueueRegistry({ config, connectionManager: manager, QueueClass, WorkerClass });
  let started = false;
  let closePromise;

  async function start() {
    if (!config.enabled) return false;
    if (started) return true;
    await manager.connect("producer");
    started = true;
    return true;
  }

  async function readiness() {
    if (!config.enabled) return Object.freeze({ status: "disabled", ready: true });
    const redis = await manager.readiness();
    return Object.freeze({
      status: redis.ready ? "ready" : "degraded",
      ready: redis.ready,
      redis,
      started,
    });
  }

  async function health() {
    if (!config.enabled) return disabledHealth();
    const observedAt = new Date().toISOString();
    const redis = await manager.readiness();
    const queues = await registry.status();
    const queueDepth = queues.reduce((sum, item) => sum + item.counts.waiting + item.counts.active + item.counts.delayed, 0);
    const failureCount = queues.reduce((sum, item) => sum + item.counts.failed, 0);
    const queuesReady = queues.every((item) => item.status === "ready");
    const healthy = redis.ready && queuesReady;
    return {
      version: 1,
      component: { name: "ifixnow-queue-foundation", type: "queue" },
      status: healthy ? "healthy" : "degraded",
      checks: [
        healthCheck("redis_connection", redis.ready ? "pass" : "warn", redis.ready ? "REDIS_READY" : `REDIS_${redis.lastErrorCategory || "UNAVAILABLE"}`, observedAt, redis.ready ? undefined : "Redis is temporarily unavailable."),
        healthCheck("queue_registry", queuesReady ? "pass" : "warn", queuesReady ? "QUEUE_REGISTRY_READY" : "QUEUE_STATUS_DEGRADED", observedAt),
      ],
      observedAt,
      capabilities: { queueing: true, workers: true, deadLetterInspection: true },
      metrics: { queueDepth, failureCount },
      redis: {
        status: redis.status,
        lastErrorCategory: redis.lastErrorCategory,
      },
      queues,
    };
  }

  async function addJob(name, jobName, data, options) {
    await start();
    return registry.add(name, jobName, data, options);
  }

  async function createWorker(name, processor, options) {
    await start();
    return registry.createWorker(name, processor, options);
  }

  async function close() {
    if (closePromise) return closePromise;
    closePromise = (async () => {
      if (!config.enabled) return;
      let timedOut = false;
      try {
        await withQueueTimeout(() => registry.close(), config.shutdownTimeoutMs);
      } catch (error) {
        timedOut = error?.code === "queue_operation_timeout";
        registry.disconnect();
        try {
          await registry.close({ force: true });
        } catch {
          // The manager close below is the final bounded cleanup path.
        }
        if (!timedOut) throw error;
      } finally {
        await manager.close({ force: timedOut }).catch((error) => {
          if (!timedOut) throw error;
        });
      }
    })();
    return closePromise;
  }

  return Object.freeze({
    config,
    enabled: config.enabled,
    manager,
    registry,
    start,
    readiness,
    health,
    addJob,
    createWorker,
    getQueue: (name) => registry.getQueue(name),
    close,
    async assertReady() {
      const result = await readiness();
      if (!result.ready) throw new QueueConnectionError("Queue infrastructure is not ready.", { category: result.redis?.lastErrorCategory || "unavailable" });
      return result;
    },
  });
}
