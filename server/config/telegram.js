import { isProductionLikeEnvironment } from "./environment.js";

const TELEGRAM_API_ORIGIN = "https://api.telegram.org";
const TELEGRAM_ID_MIN = -(2n ** 63n);
const TELEGRAM_ID_MAX = (2n ** 63n) - 1n;
const TELEGRAM_USER_ID_MIN = 1n;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SECRET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;
const DECIMAL_ID_PATTERN = /^-?[0-9]+$/;
const DEFAULTS = Object.freeze({
  requestTimeoutMs: 5_000,
  webhookBodyLimitBytes: 256 * 1024,
  webhookRateLimitWindowMs: 60 * 1000,
  webhookRateLimitMax: 300,
  notificationMaxAttempts: 3,
  notificationRetryBaseDelayMs: 1_000,
  notificationLeaseDurationMs: 45_000,
  notificationShutdownGraceMs: 10_000,
  notificationWorkerConcurrency: 1,
});

export const TELEGRAM_ALLOWED_UPDATES = Object.freeze(["message"]);
export const TELEGRAM_TEST_MESSAGE = "iFixNow Telegram admin channel connectivity test.";
export { TELEGRAM_API_ORIGIN };

export class TelegramConfigurationError extends Error {
  constructor(message, { cause, code = "invalid_configuration" } = {}) {
    super(message, { cause });
    this.name = "TelegramConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isTestEnvironment(env = process.env) {
  return textValue(env.NODE_ENV).toLowerCase() === "test";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  if (value === true || value === false) return value;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new TelegramConfigurationError(`${name} must be true or false.`);
}

function boundedInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new TelegramConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function normalizeSecret(value, name, { minimum = 1, maximum = 4_096, productionLike = false } = {}) {
  const normalized = textValue(value);
  if (!normalized) throw new TelegramConfigurationError(`${name} is required.`);
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new TelegramConfigurationError(`${name} must contain between ${minimum} and ${maximum} characters.`);
  }
  if (/\p{Cc}/u.test(normalized) || /\s/.test(normalized)) {
    throw new TelegramConfigurationError(`${name} contains invalid characters.`);
  }
  if (productionLike && /^(?:change[-_]?me|example|test|fixture|dummy|demo|placeholder|secret|password)$/i.test(normalized)) {
    throw new TelegramConfigurationError(`${name} contains a placeholder value.`);
  }
  return normalized;
}

function normalizeWebhookSecret(value, productionLike) {
  const normalized = normalizeSecret(value, "TELEGRAM_WEBHOOK_SECRET_TOKEN", {
    minimum: 1,
    maximum: 256,
    productionLike,
  });
  if (!SECRET_TOKEN_PATTERN.test(normalized)) {
    throw new TelegramConfigurationError("TELEGRAM_WEBHOOK_SECRET_TOKEN must use only letters, numbers, underscores, or hyphens.");
  }
  return normalized;
}

function normalizeBotToken(value, productionLike) {
  const normalized = normalizeSecret(value, "TELEGRAM_ADMIN_BOT_TOKEN", { productionLike });
  if (!/^[A-Za-z0-9:_-]+$/.test(normalized)) {
    throw new TelegramConfigurationError("TELEGRAM_ADMIN_BOT_TOKEN contains invalid characters.");
  }
  return normalized;
}

function canonicalDecimalId(value, label, { user = false, allowNumber = true } = {}) {
  let raw;
  if (typeof value === "number") {
    if (!allowNumber || !Number.isSafeInteger(value)) {
      throw new TelegramConfigurationError(`${label} must be an exact decimal identifier.`);
    }
    raw = String(value);
  } else if (typeof value === "string") {
    raw = value.trim();
  } else {
    throw new TelegramConfigurationError(`${label} must be a decimal identifier.`);
  }
  if (!DECIMAL_ID_PATTERN.test(raw)) throw new TelegramConfigurationError(`${label} must be a decimal identifier.`);
  let parsed;
  try {
    parsed = BigInt(raw);
  } catch (error) {
    throw new TelegramConfigurationError(`${label} must be a decimal identifier.`, { cause: error });
  }
  if (parsed < TELEGRAM_ID_MIN || parsed > TELEGRAM_ID_MAX || (user && parsed < TELEGRAM_USER_ID_MIN)) {
    throw new TelegramConfigurationError(`${label} is outside the supported Telegram identifier range.`);
  }
  return parsed.toString(10);
}

export function canonicalTelegramId(value, label = "Telegram ID", options = {}) {
  try {
    return canonicalDecimalId(value, label, options);
  } catch (error) {
    if (error instanceof TelegramConfigurationError) throw error;
    throw new TelegramConfigurationError(`${label} is invalid.`, { cause: error });
  }
}

function parseIdList(value, name, { user = false } = {}) {
  const entries = String(value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) throw new TelegramConfigurationError(`${name} must contain at least one Telegram ID.`);
  const ids = [...new Set(entries.map((entry) => canonicalTelegramId(entry, name, { user, allowNumber: false })))]
    .sort((left, right) => (BigInt(left) < BigInt(right) ? -1 : BigInt(left) > BigInt(right) ? 1 : 0));
  return Object.freeze(ids);
}

function normalizeWebhookUrl(value, { productionLike, allowLocalHttp }) {
  const raw = textValue(value);
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    throw new TelegramConfigurationError("TELEGRAM_WEBHOOK_PUBLIC_URL must be a valid absolute URL.", { cause: error });
  }
  if (!parsed.hostname || !["http:", "https:"].includes(parsed.protocol)) {
    throw new TelegramConfigurationError("TELEGRAM_WEBHOOK_PUBLIC_URL must use HTTP or HTTPS.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TelegramConfigurationError("TELEGRAM_WEBHOOK_PUBLIC_URL must not contain credentials, a query, or a fragment.");
  }
  const local = LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  if (parsed.protocol === "http:" && !(allowLocalHttp && !productionLike && local)) {
    throw new TelegramConfigurationError("TELEGRAM_WEBHOOK_PUBLIC_URL must use HTTPS outside an explicitly enabled local fixture.");
  }
  return parsed.toString();
}

/**
 * Resolve process-local Telegram configuration. Secrets and exact allow-list
 * values are deliberately non-enumerable so routine diagnostics cannot print them.
 */
export function resolveTelegramAdminConfig({ env = process.env, productionLike = isProductionLikeEnvironment(env) } = {}) {
  const enabled = parseBoolean(env.TELEGRAM_ADMIN_BOT_ENABLED, "TELEGRAM_ADMIN_BOT_ENABLED", false);
  const escalationNotificationsEnabled = parseBoolean(
    env.TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED,
    "TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED",
    false,
  );
  const isTest = isTestEnvironment(env);
  const allowLocalHttp = parseBoolean(env.TELEGRAM_WEBHOOK_ALLOW_LOCAL_HTTP, "TELEGRAM_WEBHOOK_ALLOW_LOCAL_HTTP", false);
  const base = {
    enabled,
    productionLike: Boolean(productionLike),
    isTest,
    requestTimeoutMs: boundedInteger(env.TELEGRAM_REQUEST_TIMEOUT_MS, "TELEGRAM_REQUEST_TIMEOUT_MS", DEFAULTS.requestTimeoutMs, 250, 30_000),
    webhookBodyLimitBytes: boundedInteger(env.TELEGRAM_WEBHOOK_BODY_LIMIT_BYTES, "TELEGRAM_WEBHOOK_BODY_LIMIT_BYTES", DEFAULTS.webhookBodyLimitBytes, 1_024, 2 * 1024 * 1024),
    webhookRateLimit: Object.freeze({
      limit: boundedInteger(env.TELEGRAM_WEBHOOK_RATE_LIMIT_MAX, "TELEGRAM_WEBHOOK_RATE_LIMIT_MAX", DEFAULTS.webhookRateLimitMax, 1, 1_000_000),
      windowMs: boundedInteger(env.TELEGRAM_WEBHOOK_RATE_LIMIT_WINDOW_MS, "TELEGRAM_WEBHOOK_RATE_LIMIT_WINDOW_MS", DEFAULTS.webhookRateLimitWindowMs, 1_000, 24 * 60 * 60 * 1000),
    }),
    allowedUpdates: TELEGRAM_ALLOWED_UPDATES,
    webhookAllowLocalHttp: allowLocalHttp,
    escalationNotificationsEnabled,
    notificationMaxAttempts: boundedInteger(env.TELEGRAM_ESCALATION_MAX_ATTEMPTS, "TELEGRAM_ESCALATION_MAX_ATTEMPTS", DEFAULTS.notificationMaxAttempts, 1, 5),
    notificationRetryBaseDelayMs: boundedInteger(env.TELEGRAM_ESCALATION_RETRY_BASE_DELAY_MS, "TELEGRAM_ESCALATION_RETRY_BASE_DELAY_MS", DEFAULTS.notificationRetryBaseDelayMs, 100, 60_000),
    notificationLeaseDurationMs: boundedInteger(env.TELEGRAM_ESCALATION_LEASE_DURATION_MS, "TELEGRAM_ESCALATION_LEASE_DURATION_MS", DEFAULTS.notificationLeaseDurationMs, 30_000, 120_000),
    notificationShutdownGraceMs: boundedInteger(env.TELEGRAM_ESCALATION_SHUTDOWN_GRACE_MS, "TELEGRAM_ESCALATION_SHUTDOWN_GRACE_MS", DEFAULTS.notificationShutdownGraceMs, 1_000, 60_000),
    notificationWorkerConcurrency: boundedInteger(env.TELEGRAM_ESCALATION_WORKER_CONCURRENCY, "TELEGRAM_ESCALATION_WORKER_CONCURRENCY", DEFAULTS.notificationWorkerConcurrency, 1, 10),
  };

  if (!enabled) {
    if (escalationNotificationsEnabled) {
      throw new TelegramConfigurationError("Telegram escalation notifications require TELEGRAM_ADMIN_BOT_ENABLED=true.");
    }
    return Object.freeze({
      ...base,
      webhookPublicUrl: null,
      allowedUserIds: Object.freeze([]),
      allowedChatIds: Object.freeze([]),
      testChatId: null,
      escalationChatId: null,
    });
  }

  const token = normalizeBotToken(env.TELEGRAM_ADMIN_BOT_TOKEN, productionLike);
  const webhookSecret = normalizeWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET_TOKEN, productionLike);
  const allowedUserIds = parseIdList(env.TELEGRAM_ALLOWED_USER_IDS, "TELEGRAM_ALLOWED_USER_IDS", { user: true });
  const allowedChatIds = parseIdList(env.TELEGRAM_ALLOWED_CHAT_IDS, "TELEGRAM_ALLOWED_CHAT_IDS");
  const testChatId = canonicalTelegramId(env.TELEGRAM_TEST_CHAT_ID, "TELEGRAM_TEST_CHAT_ID", { allowNumber: false });
  if (!allowedChatIds.includes(testChatId)) {
    throw new TelegramConfigurationError("TELEGRAM_TEST_CHAT_ID must be included in TELEGRAM_ALLOWED_CHAT_IDS.");
  }
  let escalationChatId = null;
  if (escalationNotificationsEnabled) {
    escalationChatId = canonicalTelegramId(env.TELEGRAM_ESCALATION_CHAT_ID, "TELEGRAM_ESCALATION_CHAT_ID", { allowNumber: false });
    if (!allowedChatIds.includes(escalationChatId)) {
      throw new TelegramConfigurationError("TELEGRAM_ESCALATION_CHAT_ID must be included in TELEGRAM_ALLOWED_CHAT_IDS.");
    }
  }
  const webhookPublicUrl = normalizeWebhookUrl(env.TELEGRAM_WEBHOOK_PUBLIC_URL, { productionLike, allowLocalHttp });
  const config = {
    ...base,
    webhookPublicUrl,
  };
  Object.defineProperty(config, "botToken", { value: token, enumerable: false, writable: false, configurable: false });
  Object.defineProperty(config, "webhookSecretToken", { value: webhookSecret, enumerable: false, writable: false, configurable: false });
  Object.defineProperty(config, "allowedUserIds", { value: allowedUserIds, enumerable: false, writable: false, configurable: false });
  Object.defineProperty(config, "allowedChatIds", { value: allowedChatIds, enumerable: false, writable: false, configurable: false });
  Object.defineProperty(config, "testChatId", { value: testChatId, enumerable: false, writable: false, configurable: false });
  Object.defineProperty(config, "escalationChatId", { value: escalationChatId, enumerable: false, writable: false, configurable: false });
  return Object.freeze(config);
}

export function isTelegramConfigurationEnabled(config) {
  return Boolean(config?.enabled);
}
