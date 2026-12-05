import { QUEUE_NAMES } from "../queues/names.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  queueName: QUEUE_NAMES.conversationProcessing,
  scanIntervalMs: 5_000,
  scanBatchSize: 50,
  workerConcurrency: 2,
  lockTtlMs: 15_000,
  lockRenewIntervalMs: 5_000,
  lockRetryMinMs: 100,
  lockRetryMaxMs: 1_000,
  lockMaxContentionAttempts: 5,
  debounceMs: 1_500,
  debounceMaxWaitMs: 5_000,
  shutdownTimeoutMs: 10_000,
});

export class ConversationProcessingConfigurationError extends Error {
  constructor(message, { cause, code = "conversation_processing_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "ConversationProcessingConfigurationError";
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
  throw new ConversationProcessingConfigurationError(`${name} must be a boolean.`);
}

function parseBoundedInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new ConversationProcessingConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseQueueName(value) {
  const queueName = textValue(value) || DEFAULTS.queueName;
  if (queueName !== QUEUE_NAMES.conversationProcessing) {
    throw new ConversationProcessingConfigurationError("CONVERSATION_PROCESSING_QUEUE_NAME must use the approved conversation-processing queue.");
  }
  return queueName;
}

function freezeConfig(config) {
  return Object.freeze({
    ...config,
    defaults: Object.freeze({ ...DEFAULTS }),
  });
}

export function resolveConversationProcessingConfig({ env = process.env, driver = "postgres", queue } = {}) {
  const enabled = parseBoolean(env.CONVERSATION_PROCESSING_ENABLED, "CONVERSATION_PROCESSING_ENABLED", DEFAULTS.enabled);
  const config = {
    enabled,
    queueName: parseQueueName(env.CONVERSATION_PROCESSING_QUEUE_NAME),
    scanIntervalMs: parseBoundedInteger(env.CONVERSATION_PROCESSING_SCAN_INTERVAL_MS, "CONVERSATION_PROCESSING_SCAN_INTERVAL_MS", DEFAULTS.scanIntervalMs, 250, 60_000),
    scanBatchSize: parseBoundedInteger(env.CONVERSATION_PROCESSING_SCAN_BATCH_SIZE, "CONVERSATION_PROCESSING_SCAN_BATCH_SIZE", DEFAULTS.scanBatchSize, 1, 500),
    workerConcurrency: parseBoundedInteger(env.CONVERSATION_PROCESSING_WORKER_CONCURRENCY, "CONVERSATION_PROCESSING_WORKER_CONCURRENCY", DEFAULTS.workerConcurrency, 1, 20),
    lockTtlMs: parseBoundedInteger(env.CONVERSATION_LOCK_TTL_MS, "CONVERSATION_LOCK_TTL_MS", DEFAULTS.lockTtlMs, 1_000, 120_000),
    lockRenewIntervalMs: parseBoundedInteger(env.CONVERSATION_LOCK_RENEW_INTERVAL_MS, "CONVERSATION_LOCK_RENEW_INTERVAL_MS", DEFAULTS.lockRenewIntervalMs, 250, 60_000),
    lockRetryMinMs: parseBoundedInteger(env.CONVERSATION_LOCK_RETRY_MIN_MS, "CONVERSATION_LOCK_RETRY_MIN_MS", DEFAULTS.lockRetryMinMs, 10, 60_000),
    lockRetryMaxMs: parseBoundedInteger(env.CONVERSATION_LOCK_RETRY_MAX_MS, "CONVERSATION_LOCK_RETRY_MAX_MS", DEFAULTS.lockRetryMaxMs, 10, 120_000),
    lockMaxContentionAttempts: parseBoundedInteger(env.CONVERSATION_LOCK_MAX_CONTENTION_ATTEMPTS, "CONVERSATION_LOCK_MAX_CONTENTION_ATTEMPTS", DEFAULTS.lockMaxContentionAttempts, 1, 20),
    debounceMs: parseBoundedInteger(env.CONVERSATION_DEBOUNCE_MS, "CONVERSATION_DEBOUNCE_MS", DEFAULTS.debounceMs, 0, 10_000),
    debounceMaxWaitMs: parseBoundedInteger(env.CONVERSATION_DEBOUNCE_MAX_WAIT_MS, "CONVERSATION_DEBOUNCE_MAX_WAIT_MS", DEFAULTS.debounceMaxWaitMs, 0, 30_000),
    shutdownTimeoutMs: parseBoundedInteger(env.CONVERSATION_PROCESSING_SHUTDOWN_TIMEOUT_MS, "CONVERSATION_PROCESSING_SHUTDOWN_TIMEOUT_MS", DEFAULTS.shutdownTimeoutMs, 1_000, 60_000),
  };

  if (config.lockRenewIntervalMs >= config.lockTtlMs) {
    throw new ConversationProcessingConfigurationError("CONVERSATION_LOCK_RENEW_INTERVAL_MS must be less than CONVERSATION_LOCK_TTL_MS.");
  }
  if (config.lockRetryMaxMs < config.lockRetryMinMs) {
    throw new ConversationProcessingConfigurationError("CONVERSATION_LOCK_RETRY_MAX_MS must be greater than or equal to CONVERSATION_LOCK_RETRY_MIN_MS.");
  }
  if (config.debounceMaxWaitMs < config.debounceMs) {
    throw new ConversationProcessingConfigurationError("CONVERSATION_DEBOUNCE_MAX_WAIT_MS must be greater than or equal to CONVERSATION_DEBOUNCE_MS.");
  }

  if (!enabled) return freezeConfig(config);
  if (driver !== "postgres") {
    throw new ConversationProcessingConfigurationError("Conversation processing requires PostgreSQL persistence.", { code: "conversation_processing_postgres_required" });
  }
  if (!queue?.enabled) {
    throw new ConversationProcessingConfigurationError("Conversation processing requires enabled Redis queue infrastructure.", { code: "conversation_processing_queue_required" });
  }
  return freezeConfig(config);
}

export { DEFAULTS as CONVERSATION_PROCESSING_DEFAULTS };
