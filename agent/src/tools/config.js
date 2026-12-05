import { serviceCredentialTokenSchema } from "../../../shared/contracts/serviceIdentities.js";
import { ToolGatewayError } from "./errors.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  readTimeoutMs: 5_000,
  createBookingTimeoutMs: 10_000,
  maxResponseBytes: 512 * 1024,
  maxRequestBytes: 256 * 1024,
  readRetryCount: 1,
});

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new ToolGatewayError("TOOL_CONFIG_INVALID", `${name} must be a boolean.`, { category: "validation" });
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", `${name} must be an integer between ${minimum} and ${maximum}.`, { category: "validation" });
  }
  return parsed;
}

function isProductionLike(env) {
  return [env.NODE_ENV, env.APP_ENV, env.ENVIRONMENT, env.DEPLOYMENT_ENV]
    .some((value) => ["production", "prod", "staging", "stage", "preview", "live"].includes(textValue(value).toLowerCase()));
}

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname.toLowerCase());
}

function parseBaseUrl(value, env) {
  const raw = textValue(value);
  if (!raw) throw new ToolGatewayError("TOOL_CONFIG_INVALID", "CORE_API_BASE_URL is required when the Tool Gateway is enabled.", { category: "validation" });
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "CORE_API_BASE_URL must be a valid URL.", { category: "validation" });
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "CORE_API_BASE_URL must be an origin or controlled path without credentials, query, or hash.", { category: "validation" });
  }
  if (isProductionLike(env) && parsed.protocol !== "https:") {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "CORE_API_BASE_URL must use HTTPS outside local development.", { category: "validation" });
  }
  if (parsed.protocol !== "https:" && !isLocalHost(parsed.hostname)) {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "HTTP Core API URLs are allowed only for localhost development or tests.", { category: "validation" });
  }
  return raw.replace(/\/+$/, "");
}

export function resolveToolGatewayConfig({ env = process.env } = {}) {
  const enabled = parseBoolean(env.AGENT_TOOL_GATEWAY_ENABLED, "AGENT_TOOL_GATEWAY_ENABLED", DEFAULTS.enabled);
  const config = {
    enabled,
    coreApiBaseUrl: enabled ? parseBaseUrl(env.CORE_API_BASE_URL, env) : "",
    readTimeoutMs: parseInteger(env.AGENT_TOOL_TIMEOUT_MS, "AGENT_TOOL_TIMEOUT_MS", DEFAULTS.readTimeoutMs, 250, 30_000),
    createBookingTimeoutMs: parseInteger(env.AGENT_TOOL_CREATE_BOOKING_TIMEOUT_MS, "AGENT_TOOL_CREATE_BOOKING_TIMEOUT_MS", DEFAULTS.createBookingTimeoutMs, 500, 60_000),
    maxResponseBytes: parseInteger(env.AGENT_TOOL_MAX_RESPONSE_BYTES, "AGENT_TOOL_MAX_RESPONSE_BYTES", DEFAULTS.maxResponseBytes, 4_096, 4 * 1024 * 1024),
    maxRequestBytes: parseInteger(env.AGENT_TOOL_MAX_REQUEST_BYTES, "AGENT_TOOL_MAX_REQUEST_BYTES", DEFAULTS.maxRequestBytes, 1_024, 2 * 1024 * 1024),
    readRetryCount: parseInteger(env.AGENT_TOOL_READ_RETRY_COUNT, "AGENT_TOOL_READ_RETRY_COUNT", DEFAULTS.readRetryCount, 0, 2),
    serviceIdentityId: enabled ? textValue(env.AGENT_SERVICE_IDENTITY_ID) : "",
  };

  if (enabled && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(config.serviceIdentityId)) {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "AGENT_SERVICE_IDENTITY_ID must be a UUID when the Tool Gateway is enabled.", { category: "validation" });
  }

  const token = textValue(env.AGENT_SERVICE_TOKEN);
  if (enabled && !serviceCredentialTokenSchema.safeParse(token).success) {
    throw new ToolGatewayError("TOOL_CONFIG_INVALID", "AGENT_SERVICE_TOKEN must be a valid injected service credential.", { category: "validation" });
  }

  Object.defineProperty(config, "serviceToken", {
    value: token,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return Object.freeze(config);
}

export { DEFAULTS as TOOL_GATEWAY_DEFAULTS };
