import { enqueueMediaProcessingJob } from "../queues/mediaProcessingJobs.js";
import { createMediaProcessingWorker } from "../workers/mediaProcessingWorker.js";

export function createMediaProcessingRuntime({ config, repositories, queueRuntime, service, logger, clock = () => new Date() } = {}) {
  if (!config?.enabled) return Object.freeze({ enabled: false, start: async () => false, close: async () => undefined, enqueue: async () => ({ enqueued: false, disabled: true }), health: async () => ({ status: "disabled", enabled: false, worker: { running: false } }) });
  if (!repositories?.mediaProcessingJobRepository) throw new TypeError("Media processing repositories are required.");
  let workerController;
  let timer;
  let started = false;
  let closed = false;
  let lastFailureCategory = null;
  async function enqueue(jobId, options = {}) {
    try { return { enqueued: true, job: await enqueueMediaProcessingJob({ queueRuntime, jobId, delay: options.delay || 0 }) }; }
    catch (error) { lastFailureCategory = error?.code || "media_queue_enqueue_failed"; logger?.warn?.("media_processing_enqueue_failed", { failureCategory: lastFailureCategory }); throw error; }
  }
  async function reconcile() {
    if (!started || closed) return;
    try {
      const ready = await repositories.mediaProcessingJobRepository.listReady({ now: typeof clock === "function" ? clock() : new Date(), limit: 100 });
      for (const job of ready) await enqueue(job.id);
    } catch (error) {
      lastFailureCategory = error?.code || "media_reconciliation_failed";
    }
  }
  async function start() {
    if (started) return true;
    if (closed) throw new Error("The media processing runtime is closed.");
    await queueRuntime.assertReady();
    workerController = await createMediaProcessingWorker({ queueRuntime, service, config, logger });
    await workerController.worker?.waitUntilReady?.();
    started = true;
    await reconcile();
    timer = setInterval(() => { void reconcile(); }, Math.max(250, Math.min(60_000, config.retryBaseDelayMs)));
    timer.unref?.();
    return true;
  }
  async function close() {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    await workerController?.close();
    started = false;
  }
  return Object.freeze({ enabled: true, start, close, enqueue, reconcile, health: async () => ({ status: started && !lastFailureCategory ? "healthy" : started ? "degraded" : "stopped", enabled: true, worker: workerController?.health?.() || { running: false }, lastFailureCategory }) });
}
