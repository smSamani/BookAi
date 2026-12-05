import { QUEUE_NAMES } from "../queues/names.js";
import { isProductionLikeEnvironment, resolveEnvironmentName } from "./environment.js";

const REDIS_PROTOCOLS = new Set(["redis:", "rediss:"]);
const TEST_DATABASE_MIN = 1;
const TEST_DATABASE_MAX = 15;

const DEFAULTS = Object.freeze({
  connectionTimeoutMs: 5_000,
  commandTimeoutMs: 5_000,
  shutdownTimeoutMs: 10_000,
  maxReconnectAttempts: 3,
  maxRetriesPerRequest: 3,
  defaultAttempts: 3,
  defaultBackoffDelayMs: 1_000,
  defaultBackoffType: "fixed",
  maxBackoffDelayMs: 60_000,
  failedJobRetentionAgeSeconds: 7 * 24 * 60 * 60,
  failedJobRetentionCount: 1_000,
  completedJobRetentionAgeSeconds: 24 * 60 * 60,
  completedJobRetentionCount: 500,
});

export class QueueConfigurationError extends Error {
  constructor(message, { cause, code = "queue_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "QueueConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isTestEnvironment(env = process.env) {
  return textValue(env.NODE_ENV).toLowerCase() === "test";
}

function environmentName(env = process.env) {
  return resolveEnvironmentName(env);
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new QueueConfigurationError(`${name} must be a boolean.`);
}

function parseBoundedInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new QueueConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseBackoffType(value) {
  const normalized = (textValue(value) || DEFAULTS.defaultBackoffType).toLowerCase();
  if (!["fixed", "exponential"].includes(normalized)) {
    throw new QueueConfigurationError("QUEUE_DEFAULT_BACKOFF_TYPE must be fixed or exponential.");
  }
  return normalized;
}

function parseRedisUrl(rawValue, variableName) {
  const raw = textValue(rawValue);
  if (!raw) throw new QueueConfigurationError(`${variableName} is required when queue infrastructure is enabled.`, {
    code: variableName === "TEST_REDIS_URL" ? "test_redis_url_required" : "redis_url_required",
  });
  try {
    const parsed = new URL(raw);
    if (!REDIS_PROTOCOLS.has(parsed.protocol) || !parsed.hostname || parsed.hash || parsed.search) throw new Error("invalid redis URL");
    if (parsed.pathname && parsed.pathname !== "/" && !/^\/\d+$/.test(parsed.pathname)) throw new Error("invalid redis database");
    return parsed;
  } catch (error) {
    throw new QueueConfigurationError(`${variableName} must be a valid Redis connection URL.`, { cause: error });
  }
}

function redisDatabaseIndex(parsed) {
  const path = parsed.pathname.replace(/^\//, "");
  if (!path) return 0;
  return Number(path);
}

export function redactRedisUrl(value) {
  try {
    const parsed = new URL(String(value));
    const database = parsed.pathname && parsed.pathname !== "/" ? "/[redacted-database]" : "";
    return `${parsed.protocol}//[redacted-host]${database}`;
  } catch {
    return "[redacted redis URL]";
  }
}

function configuredHostSet(env) {
  return new Set(textValue(env.QUEUE_REDIS_PRODUCTION_HOSTS || env.REDIS_PRODUCTION_HOSTS)
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean));
}

function assertSafeTestRedisTarget(parsed, env) {
  if (isProductionLikeEnvironment(env)) {
    throw new QueueConfigurationError("Redis integration tests are disabled in production-like environments.", {
      code: "test_redis_environment_unsafe",
    });
  }
  const database = redisDatabaseIndex(parsed);
  if (!Number.isInteger(database) || database < TEST_DATABASE_MIN || database > TEST_DATABASE_MAX) {
    throw new QueueConfigurationError("TEST_REDIS_URL must select an isolated Redis database from 1 through 15.", {
      code: "test_redis_database_unsafe",
    });
  }
  if (configuredHostSet(env).has(parsed.hostname.toLowerCase())) {
    throw new QueueConfigurationError("TEST_REDIS_URL targets a configured production or staging host.", {
      code: "test_redis_host_unsafe",
    });
  }
}

function parseNamespace(value, environment, isTest) {
  const namespace = textValue(value) || `ifixnow-${environment}`;
  if (!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(namespace)) {
    throw new QueueConfigurationError("QUEUE_NAMESPACE must contain only lowercase letters, numbers, dots, underscores, or hyphens.");
  }
  if (!namespace.includes(environment)) {
    throw new QueueConfigurationError("QUEUE_NAMESPACE must include the current environment name.");
  }
  if (isTest && !namespace.includes("test")) {
    throw new QueueConfigurationError("Test queue namespaces must include the test environment marker.");
  }
  return namespace;
}

function assertDefaultBackoffBound(config) {
  const multiplier = config.defaultBackoffType === "exponential"
    ? 2 ** Math.max(config.defaultAttempts - 1, 0)
    : 1;
  if (!Number.isSafeInteger(config.defaultBackoffDelayMs * multiplier)
    || config.defaultBackoffDelayMs * multiplier > config.maxBackoffDelayMs) {
    throw new QueueConfigurationError("Default queue backoff would exceed QUEUE_MAX_BACKOFF_DELAY_MS.");
  }
}

export function resolveQueueConfig({ env = process.env } = {}) {
  const productionLike = isProductionLikeEnvironment(env);
  const isTest = isTestEnvironment(env);
  const environment = environmentName(env);
  const enabled = parseBoolean(env.QUEUE_ENABLED, "QUEUE_ENABLED", productionLike && !isTest);
  if (productionLike && !enabled) {
    throw new QueueConfigurationError("QUEUE_ENABLED cannot be disabled in production-like environments.");
  }

  const namespace = parseNamespace(env.QUEUE_NAMESPACE, environment, isTest);
  const base = {
    enabled,
    isTest,
    productionLike,
    environment,
    namespace,
    queueNames: QUEUE_NAMES,
    connectionTimeoutMs: parseBoundedInteger(env.QUEUE_CONNECTION_TIMEOUT_MS, "QUEUE_CONNECTION_TIMEOUT_MS", DEFAULTS.connectionTimeoutMs, 100, 30_000),
    commandTimeoutMs: parseBoundedInteger(env.QUEUE_COMMAND_TIMEOUT_MS, "QUEUE_COMMAND_TIMEOUT_MS", DEFAULTS.commandTimeoutMs, 100, 30_000),
    shutdownTimeoutMs: parseBoundedInteger(env.QUEUE_SHUTDOWN_TIMEOUT_MS, "QUEUE_SHUTDOWN_TIMEOUT_MS", DEFAULTS.shutdownTimeoutMs, 1_000, 60_000),
    maxReconnectAttempts: parseBoundedInteger(env.QUEUE_MAX_RECONNECT_ATTEMPTS, "QUEUE_MAX_RECONNECT_ATTEMPTS", DEFAULTS.maxReconnectAttempts, 0, 10),
    maxRetriesPerRequest: parseBoundedInteger(env.QUEUE_MAX_RETRIES_PER_REQUEST, "QUEUE_MAX_RETRIES_PER_REQUEST", DEFAULTS.maxRetriesPerRequest, 0, 10),
    defaultAttempts: parseBoundedInteger(env.QUEUE_DEFAULT_ATTEMPTS, "QUEUE_DEFAULT_ATTEMPTS", DEFAULTS.defaultAttempts, 1, 10),
    defaultBackoffDelayMs: parseBoundedInteger(env.QUEUE_DEFAULT_BACKOFF_DELAY_MS, "QUEUE_DEFAULT_BACKOFF_DELAY_MS", DEFAULTS.defaultBackoffDelayMs, 100, 60_000),
    defaultBackoffType: parseBackoffType(env.QUEUE_DEFAULT_BACKOFF_TYPE),
    maxBackoffDelayMs: parseBoundedInteger(env.QUEUE_MAX_BACKOFF_DELAY_MS, "QUEUE_MAX_BACKOFF_DELAY_MS", DEFAULTS.maxBackoffDelayMs, 100, 600_000),
    failedJobRetentionAgeSeconds: parseBoundedInteger(env.QUEUE_FAILED_JOB_RETENTION_AGE_SECONDS, "QUEUE_FAILED_JOB_RETENTION_AGE_SECONDS", DEFAULTS.failedJobRetentionAgeSeconds, 60, 31 * 24 * 60 * 60),
    failedJobRetentionCount: parseBoundedInteger(env.QUEUE_FAILED_JOB_RETENTION_COUNT, "QUEUE_FAILED_JOB_RETENTION_COUNT", DEFAULTS.failedJobRetentionCount, 1, 100_000),
    completedJobRetentionAgeSeconds: parseBoundedInteger(env.QUEUE_COMPLETED_JOB_RETENTION_AGE_SECONDS, "QUEUE_COMPLETED_JOB_RETENTION_AGE_SECONDS", DEFAULTS.completedJobRetentionAgeSeconds, 60, 7 * 24 * 60 * 60),
    completedJobRetentionCount: parseBoundedInteger(env.QUEUE_COMPLETED_JOB_RETENTION_COUNT, "QUEUE_COMPLETED_JOB_RETENTION_COUNT", DEFAULTS.completedJobRetentionCount, 1, 100_000),
  };
  assertDefaultBackoffBound(base);

  if (!enabled) return Object.freeze({ ...base, redis: Object.freeze({ configured: false, tls: false, database: null, endpoint: null }) });

  const variableName = isTest ? "TEST_REDIS_URL" : "QUEUE_REDIS_URL";
  const rawUrl = env[variableName];
  const parsedUrl = parseRedisUrl(rawUrl, variableName);
  if (isTest) assertSafeTestRedisTarget(parsedUrl, env);
  const explicitTls = env.QUEUE_REDIS_TLS !== undefined && textValue(env.QUEUE_REDIS_TLS) !== "";
  const tls = parseBoolean(env.QUEUE_REDIS_TLS, "QUEUE_REDIS_TLS", parsedUrl.protocol === "rediss:");
  if (productionLike && parsedUrl.protocol !== "rediss:" && !tls) {
    throw new QueueConfigurationError("Production-like Redis configuration must use TLS (rediss:// or QUEUE_REDIS_TLS=true).");
  }

  const config = {
    ...base,
    redis: Object.freeze({
      configured: true,
      tls,
      explicitTls,
      database: redisDatabaseIndex(parsedUrl),
      endpoint: redactRedisUrl(rawUrl),
    }),
  };
  Object.defineProperty(config, "redisUrl", { value: String(rawUrl).trim(), enumerable: false });
  return Object.freeze(config);
}

export { DEFAULTS as QUEUE_CONFIG_DEFAULTS };
