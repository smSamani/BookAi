import { createOutboundDeliveryService } from "./outboundDeliveryService.js";
import { createOutboxScanner } from "./outboxScanner.js";
import { createOutboxDeliveryWorker } from "../workers/outboxDeliveryWorker.js";
import { QUEUE_NAMES } from "../queues/names.js";

function disabledHealth() {
  return {
    version: 1,
    component: { name: "ifixnow-outbox-dispatcher", type: "dispatcher" },
    status: "disabled",
    enabled: false,
    scanner: { running: false, lastSuccessfulScan: null, lastFailureCategory: null },
    worker: { running: false },
    lastSuccessfulSend: null,
    lastDeliveryFailureCategory: null,
    metrics: { pending: 0, eligible: 0, processing: 0, stalePreSend: 0, outcomeUnknown: 0, deadLetter: 0 },
    queue: { waiting: 0, active: 0, failed: 0 },
  };
}

function queueMetrics(queueHealth, queueName) {
  const queue = queueHealth?.queues?.find((entry) => entry.name === queueName);
  return queue ? {
    waiting: queue.counts.waiting,
    active: queue.counts.active,
    failed: queue.counts.failed,
  } : { waiting: 0, active: 0, failed: 0 };
}

export function createOutboxDispatcher({
  config,
  repositories,
  queueRuntime,
  adapter,
  telegramCustomerAdapter,
  recipientTargetProtector,
  logger,
  clock = () => new Date(),
  onDeliveryOutcome,
} = {}) {
  if (!config || !config.enabled) {
    return Object.freeze({
      enabled: false,
      start: async () => false,
      close: async () => undefined,
      health: async () => disabledHealth(),
    });
  }
  if (!repositories?.outboxRepository) throw new TypeError("An Outbox repository is required for the dispatcher.");

  let scanner;
  let workerController;
  let started = false;
  let closed = false;
  let lastSuccessfulSend = null;
  let lastDeliveryFailureCategory = null;

  const deliveryService = createOutboundDeliveryService({
    outboxRepository: repositories.outboxRepository,
    recipientTargetProtector,
    adapter,
    telegramCustomerAdapter,
    config,
    logger,
    clock,
    onOutcome: (event) => {
      if (event.outcome === "sent") lastSuccessfulSend = new Date().toISOString();
      if (["dead_letter", "outcome_unknown", "rescheduled", "deferred"].includes(event.outcome)) {
        lastDeliveryFailureCategory = event.failureCode || "delivery_failed";
      }
      if (typeof onDeliveryOutcome === "function") {
        Promise.resolve(onDeliveryOutcome(event)).catch((error) => {
          logger?.warn?.({
            event: "outbox_delivery_outcome_hook_deferred",
            failureCategory: typeof error?.code === "string" ? error.code.toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 100) : "delivery_outcome_hook_failed",
          });
        });
      }
    },
  });

  scanner = createOutboxScanner({
    outboxRepository: repositories.outboxRepository,
    queueRuntime,
    config,
    logger,
    clock,
  });

  async function start() {
    if (started) return true;
    if (closed) throw new Error("The Outbox dispatcher is closed.");
    await queueRuntime.assertReady();
    try {
      workerController = await createOutboxDeliveryWorker({
        queueRuntime,
        deliveryService,
        config,
        logger,
      });
      await workerController.worker?.waitUntilReady?.();
      await scanner.start();
      started = true;
      return true;
    } catch (error) {
      await scanner.stop().catch(() => undefined);
      await workerController?.close().catch(() => undefined);
      workerController = undefined;
      throw error;
    }
  }

  async function close() {
    if (closed) return;
    closed = true;
    await scanner.stop();
    await workerController?.close();
    started = false;
  }

  async function health() {
    if (!started) {
      const base = disabledHealth();
      return { ...base, enabled: true, status: closed ? "closed" : "stopped" };
    }
    let metrics = { pending: 0, eligible: 0, processing: 0, stalePreSend: 0, outcomeUnknown: 0, deadLetter: 0 };
    let metricsStatus = "healthy";
    try {
      if (typeof repositories.outboxRepository.getOutboxDeliveryMetrics === "function") {
        metrics = await repositories.outboxRepository.getOutboxDeliveryMetrics({ maxAttemptCount: config.maxAttempts });
      }
    } catch (error) {
      metricsStatus = "degraded";
      lastDeliveryFailureCategory ||= error?.code || "repository_metrics_failed";
    }
    let queueHealth;
    try {
      queueHealth = await queueRuntime.health();
      if (queueHealth.status !== "healthy") metricsStatus = "degraded";
    } catch {
      metricsStatus = "degraded";
    }
    const scannerHealth = scanner.health();
    const workerHealth = workerController?.health() || { running: false };
    const running = scannerHealth.running && workerHealth.running;
    return {
      version: 1,
      component: { name: "ifixnow-outbox-dispatcher", type: "dispatcher" },
      status: running && metricsStatus === "healthy" ? "healthy" : "degraded",
      enabled: true,
      scanner: scannerHealth,
      worker: workerHealth,
      lastSuccessfulSend,
      lastDeliveryFailureCategory,
      metrics,
      queue: queueMetrics(queueHealth, QUEUE_NAMES.outboundDispatch),
    };
  }

  return Object.freeze({
    enabled: true,
    start,
    close,
    health,
    deliveryService,
    scanner,
  });
}
