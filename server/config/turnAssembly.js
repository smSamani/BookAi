import { QUEUE_NAMES } from "../queues/names.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  queueName: QUEUE_NAMES.turnAssembly,
  textQuietWindowMs: 2_500,
  mediaQuietWindowMs: 6_500,
  maximumWaitMs: 18_000,
  mediaProcessingGraceMs: 5_000,
  presenceEnabled: false,
  presenceFreshnessMs: 3_000,
  presenceExtensionMs: 2_500,
  maxMessages: 32,
  finalizationMaxAttempts: 3,
  reconciliationBatchSize: 50,
  reconciliationIntervalMs: 5_000,
  workerConcurrency: 2,
  shutdownTimeoutMs: 10_000,
});

export class TurnAssemblyConfigurationError extends Error {
  constructor(message, { cause, code = "turn_assembly_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "TurnAssemblyConfigurationError";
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
  throw new TurnAssemblyConfigurationError(`${name} must be a boolean.`);
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new TurnAssemblyConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

export function resolveTurnAssemblyConfig({ env = process.env, driver = "postgres", queue } = {}) {
  const enabled = parseBoolean(env.TURN_ASSEMBLY_ENABLED, "TURN_ASSEMBLY_ENABLED", DEFAULTS.enabled);
  const presenceEnabled = parseBoolean(env.TURN_PRESENCE_ENABLED, "TURN_PRESENCE_ENABLED", DEFAULTS.presenceEnabled);
  const config = {
    enabled,
    queueName: QUEUE_NAMES.turnAssembly,
    textQuietWindowMs: parseInteger(env.TURN_TEXT_QUIET_WINDOW_MS, "TURN_TEXT_QUIET_WINDOW_MS", DEFAULTS.textQuietWindowMs, 100, 60_000),
    mediaQuietWindowMs: parseInteger(env.TURN_MEDIA_QUIET_WINDOW_MS, "TURN_MEDIA_QUIET_WINDOW_MS", DEFAULTS.mediaQuietWindowMs, 100, 120_000),
    maximumWaitMs: parseInteger(env.TURN_MAXIMUM_WAIT_MS, "TURN_MAXIMUM_WAIT_MS", DEFAULTS.maximumWaitMs, 100, 300_000),
    mediaProcessingGraceMs: parseInteger(env.TURN_MEDIA_PROCESSING_GRACE_MS, "TURN_MEDIA_PROCESSING_GRACE_MS", DEFAULTS.mediaProcessingGraceMs, 0, 120_000),
    presenceEnabled,
    presenceFreshnessMs: parseInteger(env.TURN_PRESENCE_FRESHNESS_MS, "TURN_PRESENCE_FRESHNESS_MS", DEFAULTS.presenceFreshnessMs, 250, 60_000),
    presenceExtensionMs: parseInteger(env.TURN_PRESENCE_EXTENSION_MS, "TURN_PRESENCE_EXTENSION_MS", DEFAULTS.presenceExtensionMs, 0, 120_000),
    maxMessages: parseInteger(env.TURN_MAX_MESSAGES, "TURN_MAX_MESSAGES", DEFAULTS.maxMessages, 1, 64),
    finalizationMaxAttempts: parseInteger(env.TURN_FINALIZATION_MAX_ATTEMPTS, "TURN_FINALIZATION_MAX_ATTEMPTS", DEFAULTS.finalizationMaxAttempts, 1, 10),
    reconciliationBatchSize: parseInteger(env.TURN_RECONCILIATION_BATCH_SIZE, "TURN_RECONCILIATION_BATCH_SIZE", DEFAULTS.reconciliationBatchSize, 1, 500),
    reconciliationIntervalMs: parseInteger(env.TURN_RECONCILIATION_INTERVAL_MS, "TURN_RECONCILIATION_INTERVAL_MS", DEFAULTS.reconciliationIntervalMs, 250, 60_000),
    workerConcurrency: parseInteger(env.TURN_WORKER_CONCURRENCY, "TURN_WORKER_CONCURRENCY", DEFAULTS.workerConcurrency, 1, 20),
    shutdownTimeoutMs: parseInteger(env.TURN_ASSEMBLY_SHUTDOWN_TIMEOUT_MS, "TURN_ASSEMBLY_SHUTDOWN_TIMEOUT_MS", DEFAULTS.shutdownTimeoutMs, 1_000, 60_000),
  };

  if (config.maximumWaitMs < config.mediaQuietWindowMs || config.maximumWaitMs < config.textQuietWindowMs) {
    throw new TurnAssemblyConfigurationError("TURN_MAXIMUM_WAIT_MS must be greater than or equal to both quiet windows.");
  }
  if (config.presenceExtensionMs > config.maximumWaitMs) {
    throw new TurnAssemblyConfigurationError("TURN_PRESENCE_EXTENSION_MS must not exceed TURN_MAXIMUM_WAIT_MS.");
  }
  if (!enabled) return Object.freeze({ ...config, defaults: Object.freeze({ ...DEFAULTS }) });
  if (driver !== "postgres") {
    throw new TurnAssemblyConfigurationError("Turn assembly requires PostgreSQL persistence.", { code: "turn_assembly_postgres_required" });
  }
  if (!queue?.enabled) {
    throw new TurnAssemblyConfigurationError("Turn assembly requires enabled Redis queue infrastructure.", { code: "turn_assembly_queue_required" });
  }
  return Object.freeze({ ...config, defaults: Object.freeze({ ...DEFAULTS }) });
}

export { DEFAULTS as TURN_ASSEMBLY_DEFAULTS };
