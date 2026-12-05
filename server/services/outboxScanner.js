import { QUEUE_NAMES } from "../queues/names.js";

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The scanner clock must return a valid time.");
  return date;
}

function safeFailureCategory(error) {
  const code = typeof error?.code === "string" ? error.code.trim().toLowerCase() : "";
  return /^[a-z][a-z0-9_.-]{0,99}$/.test(code) ? code : "queue_enqueue_failed";
}

export function createOutboxScanner({
  outboxRepository,
  queueRuntime,
  config,
  logger,
  clock = () => new Date(),
  onScan,
} = {}) {
  if (!outboxRepository || typeof outboxRepository.listAvailableOutbox !== "function") throw new TypeError("An Outbox repository is required.");
  if (!queueRuntime || typeof queueRuntime.addJob !== "function") throw new TypeError("A queue runtime is required.");
  if (!config || typeof config !== "object") throw new TypeError("Outbox dispatcher configuration is required.");

  let timer;
  let scanInFlight;
  let running = false;
  let lastSuccessfulScan = null;
  let lastFailureCategory = null;

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function scanOnce() {
    if (scanInFlight) return scanInFlight;
    scanInFlight = (async () => {
      const now = nowDate(clock);
      let recovered = 0;
      let candidates = [];
      try {
        if (typeof outboxRepository.recoverExpiredOutboxLeases === "function") {
          const recoveredRows = await outboxRepository.recoverExpiredOutboxLeases({ limit: config.scanBatchSize, now });
          recovered = recoveredRows.length;
        }
        candidates = await outboxRepository.listAvailableOutbox({
          limit: config.scanBatchSize,
          availableAt: now,
          maxAttemptCount: config.maxAttempts,
        });
      } catch (error) {
        lastFailureCategory = safeFailureCategory(error);
        log("error", "outbox_scan_failed", { failureCategory: lastFailureCategory });
        return { scanned: 0, enqueued: 0, enqueueFailures: 0, recovered, failureCategory: lastFailureCategory };
      }

      let enqueued = 0;
      let enqueueFailures = 0;
      for (const candidate of candidates) {
        if (!candidate?.id) continue;
        try {
          await queueRuntime.addJob(
            QUEUE_NAMES.outboundDispatch,
            "outbox-delivery",
            { outboxId: candidate.id },
            { jobId: `outbox-${candidate.id}`, attempts: 1 },
          );
          enqueued += 1;
        } catch (error) {
          enqueueFailures += 1;
          lastFailureCategory = safeFailureCategory(error);
          log("error", "outbox_enqueue_failed", { outboxId: candidate.id, failureCategory: lastFailureCategory });
        }
      }

      lastSuccessfulScan = now.toISOString();
      if (enqueueFailures === 0) lastFailureCategory = null;
      const result = { scanned: candidates.length, enqueued, enqueueFailures, recovered };
      try { onScan?.({ ...result, at: lastSuccessfulScan }); } catch { /* Metrics must not affect scanning. */ }
      log("info", "outbox_scan_complete", result);
      return result;
    })().finally(() => {
      scanInFlight = undefined;
    });
    return scanInFlight;
  }

  async function start() {
    if (running) return true;
    running = true;
    try {
      await scanOnce();
      timer = setInterval(() => { void scanOnce(); }, config.scanIntervalMs);
      timer.unref?.();
      return true;
    } catch (error) {
      running = false;
      throw error;
    }
  }

  async function stop() {
    running = false;
    if (timer) clearInterval(timer);
    timer = undefined;
    if (scanInFlight) await scanInFlight;
  }

  return Object.freeze({
    scanOnce,
    start,
    stop,
    get running() { return running; },
    health() {
      return {
        running,
        lastSuccessfulScan,
        lastFailureCategory,
      };
    },
  });
}
