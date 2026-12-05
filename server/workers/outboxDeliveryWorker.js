import { QUEUE_NAMES } from "../queues/names.js";

function validOutboxId(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  if (Object.keys(data).length !== 1 || typeof data.outboxId !== "string") return undefined;
  return data.outboxId;
}

function withTimeout(operation, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("Outbox worker shutdown timed out."), { code: "outbox_worker_shutdown_timeout" })), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(operation), timeout]).finally(() => clearTimeout(timer));
}

export async function createOutboxDeliveryWorker({
  queueRuntime,
  deliveryService,
  config,
  logger,
  onEvent,
} = {}) {
  if (!queueRuntime || typeof queueRuntime.createWorker !== "function") throw new TypeError("A queue runtime is required.");
  if (!deliveryService || typeof deliveryService.process !== "function") throw new TypeError("An Outbox delivery service is required.");
  if (!config || typeof config !== "object") throw new TypeError("Outbox dispatcher configuration is required.");

  let closed = false;
  const worker = await queueRuntime.createWorker(
    QUEUE_NAMES.outboundDispatch,
    async (job) => {
      const outboxId = validOutboxId(job?.data);
      if (!outboxId) return { outcome: "ignored" };
      return deliveryService.process(outboxId);
    },
    {
      autorun: true,
      concurrency: config.workerConcurrency,
      name: "ifixnow-outbox-delivery-worker",
    },
  );

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function removeHandledJob(job) {
    if (typeof job?.remove !== "function") return;
    try {
      await job.remove();
    } catch (error) {
      log("warn", "outbox_worker_job_cleanup_deferred", {
        failureCategory: error?.code || "job_cleanup_failed",
      });
    }
  }

  worker.on?.("completed", (_job, result) => {
    void removeHandledJob(_job);
    try { onEvent?.({ type: "completed", result }); } catch { /* Observability must not affect work. */ }
  });
  worker.on?.("failed", (_job, error) => {
    void removeHandledJob(_job);
    log("error", "outbox_worker_job_failed", { failureCategory: error?.code || "worker_job_failed" });
    try { onEvent?.({ type: "failed", failureCategory: error?.code || "worker_job_failed" }); } catch { /* noop */ }
  });

  async function close() {
    if (closed) return;
    closed = true;
    try {
      await withTimeout(() => worker.close?.(false), config.shutdownGraceMs);
    } catch (error) {
      log("warn", "outbox_worker_forced_shutdown", { failureCategory: error?.code || "shutdown_timeout" });
      try { await worker.close?.(true); } catch { /* Best-effort forced shutdown. */ }
    }
  }

  return Object.freeze({
    worker,
    close,
    health() {
      return { running: !closed };
    },
  });
}
