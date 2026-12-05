import { z } from "zod";
import { isProductionLikeEnvironment } from "./environment.js";

export const DEFAULT_WAHA_PROVIDER_VERSION =
  "arm-2026.7.2@sha256:16fd5a3b5d6ed9b34af081bef2db5878ee961e951b0429f2c915122dceeaa8fa";
export const MAX_WAHA_TEXT_LENGTH = 4_096;
export const MAX_WAHA_RESPONSE_BYTES = 64 * 1024;
export const DEFAULT_WHATSAPP_WEBHOOK_BODY_LIMIT_BYTES = 256 * 1024;
export const SUPPORTED_WAHA_WEBHOOK_EVENTS = Object.freeze(["message", "session.status", "presence.update"]);

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SESSION_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,199}$/;

export class WhatsAppConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "WhatsAppConfigurationError";
    this.code = "invalid_configuration";
  }
}

function parseBoolean(raw, name, fallback) {
  if (raw === undefined || raw === "") return fallback;
  if (raw === true || raw === false) return raw;
  const value = String(raw).trim().toLowerCase();
  if (value === "true") return true;
  if (value === "false") return false;
  throw new WhatsAppConfigurationError(`${name} must be true or false.`);
}

function boundedInteger(raw, name, fallback, minimum, maximum) {
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new WhatsAppConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function normalizeSecret(raw, name) {
  if (typeof raw !== "string" || !raw.trim()) throw new WhatsAppConfigurationError(`${name} is required.`);
  const value = raw.trim();
  if (value.length > 4_096) throw new WhatsAppConfigurationError(`${name} is too long.`);
  return value;
}

function normalizeWebhookSecret(raw, productionLike) {
  if (typeof raw !== "string" || !raw.trim()) throw new WhatsAppConfigurationError("WHATSAPP_HOOK_HMAC_KEY is required when webhook ingress is enabled.");
  const value = raw.trim();
  if (value.length < 32) throw new WhatsAppConfigurationError("WHATSAPP_HOOK_HMAC_KEY must contain at least 32 characters.");
  if (value.length > 4_096) throw new WhatsAppConfigurationError("WHATSAPP_HOOK_HMAC_KEY is too long.");
  if (productionLike && /^(?:change[-_]?me|example|test|fixture|dummy|demo|placeholder|secret|password)$/i.test(value)) {
    throw new WhatsAppConfigurationError("WHATSAPP_HOOK_HMAC_KEY contains a placeholder value.");
  }
  return value;
}

function normalizeUrl(raw, { productionLike, allowLocalHttp, trustedInternal }) {
  if (typeof raw !== "string" || !raw.trim()) throw new WhatsAppConfigurationError("WAHA_BASE_URL is required when the adapter is enabled.");

  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch (error) {
    throw new WhatsAppConfigurationError("WAHA_BASE_URL must be a valid absolute HTTP or HTTPS URL.", { cause: error });
  }

  if (!parsed.hostname || !["http:", "https:"].includes(parsed.protocol)) {
    throw new WhatsAppConfigurationError("WAHA_BASE_URL must use HTTP or HTTPS and include a hostname.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new WhatsAppConfigurationError("WAHA_BASE_URL must not contain credentials, a query, or a fragment.");
  }
  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    throw new WhatsAppConfigurationError("WAHA_BASE_URL must not contain an API path.");
  }

  const isLocal = LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  if (parsed.protocol === "http:" && !(trustedInternal || (!productionLike && isLocal && allowLocalHttp))) {
    throw new WhatsAppConfigurationError("WAHA_BASE_URL must use HTTPS outside an explicitly allowed local or trusted-internal boundary.");
  }

  parsed.pathname = "/";
  return parsed.toString().replace(/\/$/, "");
}

function normalizeSessionName(raw) {
  const value = String(raw || "default").trim();
  if (!SESSION_NAME_PATTERN.test(value)) {
    throw new WhatsAppConfigurationError("WAHA_SESSION_NAME must contain only bounded letters, numbers, dots, underscores, or hyphens.");
  }
  return value;
}

function normalizeProviderVersion(raw) {
  const value = String(raw || DEFAULT_WAHA_PROVIDER_VERSION).trim();
  if (!VERSION_PATTERN.test(value)) throw new WhatsAppConfigurationError("WAHA_PROVIDER_VERSION is invalid.");
  return value;
}

/**
 * Resolve the adapter's process-local configuration. The API key is deliberately
 * non-enumerable so accidental config inspection cannot print the credential.
 */
export function resolveWhatsAppAdapterConfig({ env = process.env, productionLike = isProductionLikeEnvironment(env) } = {}) {
  const enabled = parseBoolean(env.WHATSAPP_ADAPTER_ENABLED, "WHATSAPP_ADAPTER_ENABLED", false);
  const allowLocalHttp = parseBoolean(env.WAHA_ALLOW_LOCAL_HTTP, "WAHA_ALLOW_LOCAL_HTTP", false);
  const trustedInternal = parseBoolean(env.WAHA_TRUSTED_INTERNAL, "WAHA_TRUSTED_INTERNAL", false);

  const common = {
    enabled,
    productionLike: Boolean(productionLike),
    sessionName: normalizeSessionName(env.WAHA_SESSION_NAME),
    requestTimeoutMs: boundedInteger(env.WAHA_REQUEST_TIMEOUT_MS, "WAHA_REQUEST_TIMEOUT_MS", 5_000, 250, 30_000),
    healthTimeoutMs: boundedInteger(env.WAHA_HEALTH_TIMEOUT_MS, "WAHA_HEALTH_TIMEOUT_MS", 3_000, 250, 10_000),
    healthRetryCount: boundedInteger(env.WAHA_HEALTH_RETRY_COUNT, "WAHA_HEALTH_RETRY_COUNT", 1, 0, 3),
    healthRetryDelayMs: boundedInteger(env.WAHA_HEALTH_RETRY_DELAY_MS, "WAHA_HEALTH_RETRY_DELAY_MS", 100, 0, 1_000),
    maxResponseBytes: boundedInteger(env.WAHA_MAX_RESPONSE_BYTES, "WAHA_MAX_RESPONSE_BYTES", MAX_WAHA_RESPONSE_BYTES, 1_024, 262_144),
    providerVersion: normalizeProviderVersion(env.WAHA_PROVIDER_VERSION),
  };

  if (!enabled) {
    return Object.freeze({
      ...common,
      baseUrl: null,
      allowLocalHttp,
      trustedInternal,
    });
  }

  const baseUrl = normalizeUrl(env.WAHA_BASE_URL, { productionLike, allowLocalHttp, trustedInternal });
  const apiKey = normalizeSecret(env.WAHA_API_KEY, "WAHA_API_KEY");
  const config = {
    ...common,
    baseUrl,
    allowLocalHttp,
    trustedInternal,
  };
  Object.defineProperty(config, "apiKey", { value: apiKey, enumerable: false, writable: false, configurable: false });
  return Object.freeze(config);
}

export function resolveWhatsAppWebhookConfig({ env = process.env, productionLike = isProductionLikeEnvironment(env) } = {}) {
  const enabled = parseBoolean(env.WHATSAPP_INGRESS_ENABLED, "WHATSAPP_INGRESS_ENABLED", false);
  const maxBodyBytes = boundedInteger(
    env.WHATSAPP_WEBHOOK_MAX_BODY_BYTES,
    "WHATSAPP_WEBHOOK_MAX_BODY_BYTES",
    DEFAULT_WHATSAPP_WEBHOOK_BODY_LIMIT_BYTES,
    1_024,
    20 * 1024 * 1024,
  );
  const config = {
    enabled,
    maxBodyBytes,
    events: SUPPORTED_WAHA_WEBHOOK_EVENTS,
  };
  if (enabled) {
    Object.defineProperty(config, "hmacSecret", {
      value: normalizeWebhookSecret(env.WHATSAPP_HOOK_HMAC_KEY, productionLike),
      enumerable: false,
      writable: false,
      configurable: false,
    });
  } else {
    Object.defineProperty(config, "hmacSecret", {
      value: null,
      enumerable: false,
      writable: false,
      configurable: false,
    });
  }
  return Object.freeze(config);
}

export const whatsappSessionNameSchema = z.string().regex(SESSION_NAME_PATTERN);
export const whatsappProviderVersionSchema = z.string().regex(VERSION_PATTERN);
export const whatsappChatIdPattern = /^(?:\d+@(?:c\.us|g\.us|lid|newsletter)|status@broadcast)$/;
export const whatsappExternalIdPattern = /^(?!.*\p{Cc})(?!.*\s).{1,512}$/u;
