const DEFAULTS = Object.freeze({
  scanIntervalMs: 5_000,
  scanBatchSize: 20,
  workerConcurrency: 1,
  leaseDurationMs: 30_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1_000,
  retryMaxDelayMs: 60_000,
  shutdownGraceMs: 10_000,
});

export class OutboxDispatcherConfigurationError extends Error {
  constructor(message, { cause, code = "outbox_dispatcher_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "OutboxDispatcherConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new OutboxDispatcherConfigurationError(`${name} must be a boolean.`);
}

function parseBoundedInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new OutboxDispatcherConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function freezeConfig(config) {
  return Object.freeze({
    ...config,
    defaults: Object.freeze({ ...DEFAULTS }),
  });
}

export function resolveOutboxDispatcherConfig({
  env = process.env,
  driver = "postgres",
  queue,
  whatsappAdapter,
  telegramCustomer,
} = {}) {
  const enabled = parseBoolean(env.OUTBOX_DISPATCHER_ENABLED, "OUTBOX_DISPATCHER_ENABLED", false);
  const base = {
    enabled,
    scanIntervalMs: parseBoundedInteger(env.OUTBOX_SCAN_INTERVAL_MS, "OUTBOX_SCAN_INTERVAL_MS", DEFAULTS.scanIntervalMs, 1_000, 60_000),
    scanBatchSize: parseBoundedInteger(env.OUTBOX_SCAN_BATCH_SIZE, "OUTBOX_SCAN_BATCH_SIZE", DEFAULTS.scanBatchSize, 1, 100),
    workerConcurrency: parseBoundedInteger(env.OUTBOX_WORKER_CONCURRENCY, "OUTBOX_WORKER_CONCURRENCY", DEFAULTS.workerConcurrency, 1, 10),
    leaseDurationMs: parseBoundedInteger(env.OUTBOX_LEASE_DURATION_MS, "OUTBOX_LEASE_DURATION_MS", DEFAULTS.leaseDurationMs, 1_000, 24 * 60 * 60 * 1_000),
    maxAttempts: parseBoundedInteger(env.OUTBOX_MAX_ATTEMPTS, "OUTBOX_MAX_ATTEMPTS", DEFAULTS.maxAttempts, 1, 10),
    retryBaseDelayMs: parseBoundedInteger(env.OUTBOX_RETRY_BASE_DELAY_MS, "OUTBOX_RETRY_BASE_DELAY_MS", DEFAULTS.retryBaseDelayMs, 100, 60_000),
    retryMaxDelayMs: parseBoundedInteger(env.OUTBOX_RETRY_MAX_DELAY_MS, "OUTBOX_RETRY_MAX_DELAY_MS", DEFAULTS.retryMaxDelayMs, 100, 600_000),
    shutdownGraceMs: parseBoundedInteger(env.OUTBOX_SHUTDOWN_GRACE_MS, "OUTBOX_SHUTDOWN_GRACE_MS", DEFAULTS.shutdownGraceMs, 1_000, 60_000),
  };

  if (base.retryMaxDelayMs < base.retryBaseDelayMs) {
    throw new OutboxDispatcherConfigurationError("OUTBOX_RETRY_MAX_DELAY_MS must be greater than or equal to OUTBOX_RETRY_BASE_DELAY_MS.");
  }

  if (!enabled) return freezeConfig(base);
  if (driver !== "postgres") {
    throw new OutboxDispatcherConfigurationError("The Outbox dispatcher requires PostgreSQL persistence.", {
      code: "outbox_dispatcher_postgres_required",
    });
  }
  if (!queue?.enabled) {
    throw new OutboxDispatcherConfigurationError("The Outbox dispatcher requires enabled Redis queue infrastructure.", {
      code: "outbox_dispatcher_queue_required",
    });
  }
  if (!whatsappAdapter?.enabled && !telegramCustomer?.enabled) {
    throw new OutboxDispatcherConfigurationError("The Outbox dispatcher requires an enabled customer Adapter.", {
      code: "outbox_dispatcher_adapter_required",
    });
  }
  if (base.leaseDurationMs <= Math.max(Number(whatsappAdapter?.requestTimeoutMs || 0), Number(telegramCustomer?.requestTimeoutMs || 0))) {
    throw new OutboxDispatcherConfigurationError("OUTBOX_LEASE_DURATION_MS must exceed the enabled customer transport timeout.", {
      code: "outbox_dispatcher_lease_too_short",
    });
  }

  return freezeConfig(base);
}

export { DEFAULTS as OUTBOX_DISPATCHER_DEFAULTS };
