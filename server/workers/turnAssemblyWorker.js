import { parseTurnAssemblyJobData } from "../queues/turnAssemblyJobs.js";

export async function createTurnAssemblyWorker({ queueRuntime, service, config, logger } = {}) {
  if (!queueRuntime || typeof queueRuntime.createWorker !== "function") throw new TypeError("A queue runtime is required.");
  if (!service || typeof service.processJob !== "function") throw new TypeError("A turn assembly service is required.");
  if (!config || typeof config !== "object") throw new TypeError("Turn assembly configuration is required.");
  let closed = false;
  const worker = await queueRuntime.createWorker(
    config.queueName,
    async (job) => {
      if (!parseTurnAssemblyJobData(job?.data)) return { outcome: "ignored" };
      return service.processJob(job);
    },
    { autorun: true, concurrency: config.workerConcurrency, name: "ifixnow-turn-assembly-worker" },
  );
  worker.on?.("failed", (_job, error) => logger?.error?.("turn_assembly_worker_failed", { failureCategory: error?.code || "turn_worker_failed" }));
  async function close() {
    if (closed) return;
    closed = true;
    await worker.close?.(false);
  }
  return Object.freeze({ worker, close, health: () => ({ running: !closed }) });
}
