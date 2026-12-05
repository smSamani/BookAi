import { parseMediaProcessingJobData } from "../queues/mediaProcessingJobs.js";

export async function createMediaProcessingWorker({ queueRuntime, service, config, logger } = {}) {
  if (!queueRuntime || typeof queueRuntime.createWorker !== "function") throw new TypeError("A queue runtime is required.");
  if (!service || typeof service.processJob !== "function") throw new TypeError("A media processing service is required.");
  if (!config || typeof config !== "object") throw new TypeError("Media processing configuration is required.");
  let closed = false;
  const worker = await queueRuntime.createWorker(
    config.queueName,
    async (job) => {
      const jobId = parseMediaProcessingJobData(job?.data);
      if (!jobId) return { outcome: "ignored" };
      return service.processJob(jobId);
    },
    { autorun: true, concurrency: config.workerConcurrency, name: "ifixnow-media-processing-worker" },
  );
  worker.on?.("failed", (_job, error) => {
    logger?.error?.("media_processing_worker_failed", { failureCategory: error?.code || "worker_job_failed" });
  });
  async function close() {
    if (closed) return;
    closed = true;
    await worker.close?.(false);
  }
  return Object.freeze({ worker, close, health: () => ({ running: !closed }) });
}
