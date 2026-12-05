import { QUEUE_NAMES } from "../queues/names.js";
import { parseTelegramNotificationJobData } from "../queues/telegramNotificationJobs.js";

function withTimeout(operation, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("Telegram notification worker shutdown timed out."), { code: "telegram_notification_worker_shutdown_timeout" })), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(operation), timeout]).finally(() => clearTimeout(timer));
}

export async function createTelegramEscalationNotificationWorker({ queueRuntime, service, config, logger, onEvent } = {}) {
  if (!queueRuntime || typeof queueRuntime.createWorker !== "function") throw new TypeError("A queue runtime is required.");
  if (!service || typeof service.process !== "function") throw new TypeError("A Telegram escalation notification service is required.");
  if (!config || typeof config !== "object") throw new TypeError("Telegram configuration is required.");

  let closed = false;
  const worker = await queueRuntime.createWorker(
    QUEUE_NAMES.telegramNotification,
    async (job) => {
      const notificationId = parseTelegramNotificationJobData(job?.data);
      if (!notificationId) return { outcome: "ignored" };
      return service.process(notificationId);
    },
    {
      autorun: true,
      concurrency: config.notificationWorkerConcurrency,
      name: "ifixnow-telegram-escalation-notification-worker",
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
      log("warn", "telegram_notification_job_cleanup_deferred", { failureCategory: error?.code || "job_cleanup_failed" });
    }
  }

  worker.on?.("completed", (job, result) => {
    void removeHandledJob(job);
    try { onEvent?.({ type: "completed", result }); } catch { /* Observability must not affect delivery. */ }
  });
  worker.on?.("failed", (job, error) => {
    void removeHandledJob(job);
    log("error", "telegram_notification_worker_failed", { failureCategory: error?.code || "worker_job_failed" });
    try { onEvent?.({ type: "failed", failureCategory: error?.code || "worker_job_failed" }); } catch { /* noop */ }
  });

  async function close() {
    if (closed) return;
    closed = true;
    try {
      await withTimeout(() => worker.close?.(false), config.notificationShutdownGraceMs);
    } catch (error) {
      log("warn", "telegram_notification_worker_forced_shutdown", { failureCategory: error?.code || "shutdown_timeout" });
      try { await worker.close?.(true); } catch { /* Best-effort forced shutdown. */ }
    }
  }

  return Object.freeze({
    worker,
    close,
    health() { return { running: !closed }; },
  });
}
