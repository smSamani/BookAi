import { enqueueConversationJob } from "../queues/conversationJobs.js";

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The conversation scanner clock must return a valid time.");
  return date;
}

function safeFailureCategory(error) {
  const code = typeof error?.code === "string" ? error.code.trim().toLowerCase() : "";
  return /^[a-z][a-z0-9_.-]{0,99}$/.test(code) ? code : "conversation_queue_enqueue_failed";
}

export function createConversationProcessingScanner({ repository, queueRuntime, config, logger, clock = () => new Date(), onScan } = {}) {
  if (!repository || typeof repository.listEligibleConversationIds !== "function") throw new TypeError("A conversation processing repository is required.");
  if (!queueRuntime || typeof queueRuntime.addJob !== "function") throw new TypeError("A queue runtime is required.");
  if (!config || typeof config !== "object") throw new TypeError("Conversation processing configuration is required.");

  let timer;
  let scanInFlight;
  let running = false;
  let lastSuccessfulScan = null;
  let lastFailureCategory = null;
  let scanned = 0;
  let enqueued = 0;
  let enqueueFailures = 0;
  let staleRecovered = 0;

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function scanOnce() {
    if (scanInFlight) return scanInFlight;
    scanInFlight = (async () => {
      const now = nowDate(clock);
      let candidates;
      let recovered = 0;
      try {
        recovered = await repository.recoverStaleBatches({ limit: config.scanBatchSize, now });
        candidates = await repository.listEligibleConversationIds({ limit: config.scanBatchSize, now });
      } catch (error) {
        lastFailureCategory = safeFailureCategory(error);
        log("error", "conversation_processing_scan_failed", { failureCategory: lastFailureCategory });
        return { scanned: 0, enqueued: 0, enqueueFailures: 0, staleRecovered: recovered, failureCategory: lastFailureCategory };
      }

      let queued = 0;
      let failures = 0;
      for (const conversationId of candidates) {
        try {
          const result = await enqueueConversationJob({ queueRuntime, config, conversationId });
          if (result.enqueued) queued += 1;
        } catch (error) {
          failures += 1;
          lastFailureCategory = safeFailureCategory(error);
          log("error", "conversation_processing_enqueue_failed", { failureCategory: lastFailureCategory });
        }
      }

      scanned += candidates.length;
      enqueued += queued;
      enqueueFailures += failures;
      staleRecovered += recovered;
      lastSuccessfulScan = now.toISOString();
      if (failures === 0) lastFailureCategory = null;
      const result = { scanned: candidates.length, enqueued: queued, enqueueFailures: failures, staleRecovered: recovered };
      try { onScan?.({ ...result, at: lastSuccessfulScan }); } catch { /* Metrics must not affect scanning. */ }
      log("info", "conversation_processing_scan_complete", result);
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
        scanned,
        enqueued,
        enqueueFailures,
        staleRecovered,
      };
    },
  });
}
