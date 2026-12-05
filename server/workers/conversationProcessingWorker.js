import { DelayedError } from "bullmq";
import { QUEUE_NAMES } from "../queues/names.js";

function validConversationId(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  if (Object.keys(data).length !== 1 || typeof data.conversationId !== "string") return undefined;
  return data.conversationId;
}

function withTimeout(operation, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("Conversation worker shutdown timed out."), { code: "conversation_worker_shutdown_timeout" })), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(operation), timeout]).finally(() => clearTimeout(timer));
}

export async function createConversationProcessingWorker({ queueRuntime, service, config, logger, onEvent } = {}) {
  if (!queueRuntime || typeof queueRuntime.createWorker !== "function") throw new TypeError("A queue runtime is required.");
  if (!service || typeof service.processJob !== "function") throw new TypeError("A conversation processing service is required.");
  if (!config || typeof config !== "object") throw new TypeError("Conversation processing configuration is required.");

  let closed = false;
  const worker = await queueRuntime.createWorker(
    QUEUE_NAMES.conversationProcessing,
    async (job, token, signal) => {
      const conversationId = validConversationId(job?.data);
      if (!conversationId) return { outcome: "ignored" };
      return service.processJob({ job, token, signal, conversationId });
    },
    {
      autorun: true,
      concurrency: config.workerConcurrency,
      name: "ifixnow-conversation-processing-worker",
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
      log("warn", "conversation_job_cleanup_deferred", { failureCategory: error?.code || "job_cleanup_failed" });
    }
  }

  worker.on?.("completed", (job, result) => {
    void removeHandledJob(job);
    try { onEvent?.({ type: "completed", result }); } catch { /* Observability must not affect work. */ }
  });
  worker.on?.("failed", (job, error) => {
    void removeHandledJob(job);
    log("error", "conversation_worker_job_failed", { failureCategory: error?.code || "worker_job_failed" });
    try { onEvent?.({ type: "failed", failureCategory: error?.code || "worker_job_failed" }); } catch { /* Observability must not affect work. */ }
  });

  async function close() {
    if (closed) return;
    closed = true;
    try {
      await withTimeout(() => worker.close?.(false), config.shutdownTimeoutMs);
    } catch (error) {
      log("warn", "conversation_worker_forced_shutdown", { failureCategory: error?.code || "shutdown_timeout" });
      try { await worker.close?.(true); } catch { /* Best-effort forced shutdown. */ }
    }
  }

  return Object.freeze({
    worker,
    close,
    health() { return { running: !closed }; },
    DelayedError,
  });
}
