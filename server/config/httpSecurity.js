import { URL } from "node:url";

const DEFAULT_DEV_ORIGINS = Object.freeze([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

const DEFAULT_ALLOWED_METHODS = Object.freeze(["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"]);
const DEFAULT_ALLOWED_HEADERS = Object.freeze([
  "Content-Type",
  "Authorization",
  "Idempotency-Key",
  "X-Request-ID",
  "X-CSRF-Token",
]);

const DEFAULT_BODY_LIMITS = Object.freeze({
  general: 1 * 1024 * 1024,
  login: 32 * 1024,
  booking: 256 * 1024,
  chat: 64 * 1024,
  estimate: 64 * 1024,
  serviceArea: 64 * 1024,
  voice: 15 * 1024 * 1024,
  settings: 128 * 1024,
  administration: 128 * 1024,
  whatsappWebhook: 256 * 1024,
});

const PRODUCTION_RATE_LIMITS = Object.freeze({
  staffLogin: Object.freeze({ limit: 10, windowMs: 15 * 60 * 1000 }),
  serviceAuthFailures: Object.freeze({ limit: 20, windowMs: 5 * 60 * 1000 }),
  staffAdministration: Object.freeze({ limit: 60, windowMs: 60 * 1000 }),
  serviceIdentity: Object.freeze({ limit: 120, windowMs: 60 * 1000 }),
  booking: Object.freeze({ limit: 15, windowMs: 10 * 60 * 1000 }),
  estimate: Object.freeze({ limit: 45, windowMs: 60 * 1000 }),
  repairChat: Object.freeze({ limit: 30, windowMs: 60 * 1000 }),
  voice: Object.freeze({ limit: 10, windowMs: 10 * 60 * 1000 }),
  whatsappWebhook: Object.freeze({ limit: 300, windowMs: 60 * 1000 }),
  general: Object.freeze({ limit: 300, windowMs: 60 * 1000 }),
});

const TEST_RATE_LIMITS = Object.freeze({
  staffLogin: Object.freeze({ limit: 250, windowMs: 15 * 60 * 1000 }),
  serviceAuthFailures: Object.freeze({ limit: 250, windowMs: 5 * 60 * 1000 }),
  staffAdministration: Object.freeze({ limit: 500, windowMs: 60 * 1000 }),
  serviceIdentity: Object.freeze({ limit: 500, windowMs: 60 * 1000 }),
  booking: Object.freeze({ limit: 500, windowMs: 10 * 60 * 1000 }),
  estimate: Object.freeze({ limit: 500, windowMs: 60 * 1000 }),
  repairChat: Object.freeze({ limit: 500, windowMs: 60 * 1000 }),
  voice: Object.freeze({ limit: 250, windowMs: 10 * 60 * 1000 }),
  whatsappWebhook: Object.freeze({ limit: 1_000, windowMs: 60 * 1000 }),
  general: Object.freeze({ limit: 1_000, windowMs: 60 * 1000 }),
});

const CATEGORY_ENV_NAMES = Object.freeze({
  staffLogin: "STAFF_LOGIN",
  serviceAuthFailures: "SERVICE_AUTH_FAILURES",
  staffAdministration: "STAFF_ADMINISTRATION",
  serviceIdentity: "SERVICE_IDENTITY",
  booking: "BOOKING",
  estimate: "ESTIMATE",
  repairChat: "REPAIR_CHAT",
  voice: "VOICE",
  whatsappWebhook: "WHATSAPP_WEBHOOK",
  general: "GENERAL",
});

export class HttpSecurityConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "HttpSecurityConfigurationError";
    this.code = "security_configuration_invalid";
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || value === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new HttpSecurityConfigurationError(`${name} must be a boolean.`);
}

function parseBoundedInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new HttpSecurityConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function splitValues(value) {
  return String(value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function rejectWildcard(value, name) {
  if (value.includes("*")) throw new HttpSecurityConfigurationError(`${name} must not contain wildcards.`);
}

export function normalizeOrigin(value, { allowWildcard = false } = {}) {
  const raw = textValue(value);
  if (!raw) throw new HttpSecurityConfigurationError("An allowed origin cannot be empty.");
  if (raw === "*") {
    if (!allowWildcard) throw new HttpSecurityConfigurationError("Wildcard origins are not allowed for this security profile.");
    return "*";
  }
  rejectWildcard(raw, "Origin");
  if (/\s/.test(raw) || raw === "null") throw new HttpSecurityConfigurationError("Origin contains invalid characters.");

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new HttpSecurityConfigurationError("Origin must be a valid absolute HTTP or HTTPS origin.");
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new HttpSecurityConfigurationError("Origin must use HTTP or HTTPS.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || !["", "/"].includes(parsed.pathname)) {
    throw new HttpSecurityConfigurationError("Origin must not contain credentials, a path, a query, or a fragment.");
  }
  if (!parsed.hostname || parsed.hostname.includes("*")) {
    throw new HttpSecurityConfigurationError("Origin must contain a concrete hostname.");
  }
  return parsed.origin;
}

function parseOrigins(rawValue, { name, productionLike, isTest }) {
  const rawValues = splitValues(rawValue);
  if (rawValues.length === 0) {
    if (productionLike) throw new HttpSecurityConfigurationError(`${name} must be explicitly configured in production-like environments.`);
    return { origins: [...DEFAULT_DEV_ORIGINS], wildcard: false };
  }
  const allowWildcard = isTest && rawValues.length === 1 && rawValues[0] === "*";
  const origins = rawValues.map((value) => normalizeOrigin(value, { allowWildcard }));
  const wildcard = origins.includes("*");
  if (wildcard && (productionLike || origins.length !== 1)) {
    throw new HttpSecurityConfigurationError("Wildcard CORS is allowed only for non-credentialed test compatibility and never in production-like environments.");
  }
  return { origins: origins.filter((origin) => origin !== "*"), wildcard };
}

function normalizeHost(value, name = "Host") {
  const raw = textValue(value);
  if (!raw || /[\s\\/@?#]/.test(raw) || raw.includes("*")) {
    throw new HttpSecurityConfigurationError(`${name} contains an invalid host value.`);
  }
  let parsed;
  try {
    parsed = new URL(`http://${raw}`);
  } catch {
    throw new HttpSecurityConfigurationError(`${name} contains an invalid host value.`);
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new HttpSecurityConfigurationError(`${name} contains an invalid host value.`);
  }
  return parsed.host.toLowerCase();
}

function parseHosts(value) {
  return splitValues(value).map((host) => normalizeHost(host, "ALLOWED_HOSTS"));
}

function requestBodyLimits(env, productionLike) {
  const limit = (name, fallback) => parseBoundedInteger(env[name], name, fallback, 1_024, 20 * 1024 * 1024);
  return Object.freeze({
    general: limit("REQUEST_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.general),
    login: limit("LOGIN_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.login),
    booking: limit("BOOKING_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.booking),
    chat: limit("CHAT_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.chat),
    estimate: limit("ESTIMATE_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.estimate),
    serviceArea: limit("SERVICE_AREA_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.serviceArea),
    voice: limit("VOICE_BODY_LIMIT_BYTES", productionLike ? DEFAULT_BODY_LIMITS.voice : DEFAULT_BODY_LIMITS.voice),
    settings: limit("SETTINGS_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.settings),
    administration: limit("ADMINISTRATION_BODY_LIMIT_BYTES", DEFAULT_BODY_LIMITS.administration),
    whatsappWebhook: limit("WHATSAPP_WEBHOOK_MAX_BODY_BYTES", DEFAULT_BODY_LIMITS.whatsappWebhook),
  });
}

function rateLimitRules(env, isTest) {
  const defaults = isTest ? TEST_RATE_LIMITS : PRODUCTION_RATE_LIMITS;
  const result = {};
  for (const [category, envName] of Object.entries(CATEGORY_ENV_NAMES)) {
    const defaultRule = defaults[category];
    const aliases = category === "staffLogin" ? ["LOGIN"] : [];
    const maxNames = [`RATE_LIMIT_${envName}_MAX`, ...aliases.map((alias) => `RATE_LIMIT_${alias}_MAX`)];
    const windowNames = [`RATE_LIMIT_${envName}_WINDOW_MS`, ...aliases.map((alias) => `RATE_LIMIT_${alias}_WINDOW_MS`)];
    const maxName = maxNames.find((name) => env[name] !== undefined) || maxNames[0];
    const windowName = windowNames.find((name) => env[name] !== undefined) || windowNames[0];
    result[category] = Object.freeze({
      limit: parseBoundedInteger(env[maxName], maxName, defaultRule.limit, 1, 1_000_000),
      windowMs: parseBoundedInteger(env[windowName], windowName, defaultRule.windowMs, 1_000, 24 * 60 * 60 * 1000),
    });
  }
  return Object.freeze(result);
}

function cspFor({ productionLike }) {
  if (productionLike) {
    return [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "style-src-attr 'unsafe-inline'",
      "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://maps.google.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "connect-src 'self' https://maps.googleapis.com https://maps.google.com",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
    ].join("; ");
  }
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' 'unsafe-inline' http://localhost:* http://127.0.0.1:* https://maps.googleapis.com https://maps.gstatic.com",
    "style-src 'self' 'unsafe-inline' http://localhost:* http://127.0.0.1:* https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob: http://localhost:* http://127.0.0.1:* https://maps.googleapis.com https://maps.gstatic.com https://maps.google.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://maps.googleapis.com https://maps.google.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join("; ");
}

export function resolveHttpSecurityConfig({ env = process.env, productionLike = false, isTest = false } = {}) {
  const explicitAppOrigins = [env.PUBLIC_APP_ORIGIN, env.STAFF_APP_ORIGIN].filter((value) => value !== undefined && value !== "").join(",");
  const rawOrigins = env.ALLOWED_ORIGINS ?? env.CORS_ORIGIN ?? explicitAppOrigins;
  const parsedOrigins = parseOrigins(rawOrigins, {
    name: "ALLOWED_ORIGINS",
    productionLike,
    isTest,
  });
  const staffOriginValues = splitValues(env.STAFF_APP_ORIGIN);
  const credentialedOrigins = staffOriginValues.length
    ? staffOriginValues.map((origin) => normalizeOrigin(origin))
    : parsedOrigins.origins;
  if (credentialedOrigins.some((origin) => !parsedOrigins.origins.includes(origin))) {
    throw new HttpSecurityConfigurationError("STAFF_APP_ORIGIN must be included in the approved origin allow-list.");
  }
  const credentialedSet = new Set(credentialedOrigins);
  const requireHttps = parseBoolean(env.REQUIRE_HTTPS, "REQUIRE_HTTPS", productionLike);
  if (productionLike && !requireHttps) throw new HttpSecurityConfigurationError("REQUIRE_HTTPS cannot be disabled in production-like environments.");
  const trustedProxyHops = parseBoundedInteger(env.TRUSTED_PROXY_HOPS, "TRUSTED_PROXY_HOPS", 0, 0, 5);
  const enableHsts = parseBoolean(env.ENABLE_HSTS, "ENABLE_HSTS", false);
  if (enableHsts && (!productionLike || !requireHttps || trustedProxyHops < 1)) {
    throw new HttpSecurityConfigurationError("HSTS requires production HTTPS with an explicitly trusted TLS proxy.");
  }
  const hstsMaxAge = parseBoundedInteger(env.HSTS_MAX_AGE, "HSTS_MAX_AGE", 31_536_000, 60, 63_072_000);
  const includeSubDomains = parseBoolean(env.HSTS_INCLUDE_SUBDOMAINS, "HSTS_INCLUDE_SUBDOMAINS", false);
  const preload = parseBoolean(env.HSTS_PRELOAD, "HSTS_PRELOAD", false);
  if (preload) throw new HttpSecurityConfigurationError("HSTS preload is not enabled by this application decision.");
  const rateLimitMode = textValue(env.RATE_LIMIT_MODE || "enforce").toLowerCase();
  if (!["enforce", "disabled"].includes(rateLimitMode)) throw new HttpSecurityConfigurationError("RATE_LIMIT_MODE must be enforce or disabled.");
  if (productionLike && rateLimitMode !== "enforce") throw new HttpSecurityConfigurationError("Critical rate limits cannot be disabled in production-like environments.");
  const maxTrackedRateLimitKeys = parseBoundedInteger(env.RATE_LIMIT_MAX_KEYS, "RATE_LIMIT_MAX_KEYS", 10_000, 100, 100_000);
  const preflightMaxAgeSeconds = parseBoundedInteger(env.CORS_PREFLIGHT_MAX_AGE_SECONDS, "CORS_PREFLIGHT_MAX_AGE_SECONDS", 600, 0, 86_400);
  const allowedHosts = parseHosts(env.ALLOWED_HOSTS);
  const headerLimits = Object.freeze({
    origin: parseBoundedInteger(env.ORIGIN_HEADER_LIMIT_BYTES, "ORIGIN_HEADER_LIMIT_BYTES", 2_048, 128, 16_384),
    authorization: parseBoundedInteger(env.AUTHORIZATION_HEADER_LIMIT_BYTES, "AUTHORIZATION_HEADER_LIMIT_BYTES", 1_024, 128, 16_384),
    idempotencyKey: parseBoundedInteger(env.IDEMPOTENCY_KEY_HEADER_LIMIT_BYTES, "IDEMPOTENCY_KEY_HEADER_LIMIT_BYTES", 256, 32, 2_048),
    requestId: parseBoundedInteger(env.REQUEST_ID_HEADER_LIMIT_BYTES, "REQUEST_ID_HEADER_LIMIT_BYTES", 128, 32, 1_024),
    cookie: parseBoundedInteger(env.COOKIE_HEADER_LIMIT_BYTES, "COOKIE_HEADER_LIMIT_BYTES", 8_192, 256, 64 * 1024),
    forwarding: parseBoundedInteger(env.FORWARDING_HEADER_LIMIT_BYTES, "FORWARDING_HEADER_LIMIT_BYTES", 4_096, 128, 16_384),
    host: parseBoundedInteger(env.HOST_HEADER_LIMIT_BYTES, "HOST_HEADER_LIMIT_BYTES", 512, 64, 4_096),
    webhookHmac: parseBoundedInteger(env.WEBHOOK_HMAC_HEADER_LIMIT_BYTES, "WEBHOOK_HMAC_HEADER_LIMIT_BYTES", 1_024, 128, 2_048),
    webhookAlgorithm: parseBoundedInteger(env.WEBHOOK_ALGORITHM_HEADER_LIMIT_BYTES, "WEBHOOK_ALGORITHM_HEADER_LIMIT_BYTES", 32, 8, 128),
    telegramWebhookSecret: parseBoundedInteger(env.TELEGRAM_WEBHOOK_SECRET_HEADER_LIMIT_BYTES, "TELEGRAM_WEBHOOK_SECRET_HEADER_LIMIT_BYTES", 512, 128, 2_048),
  });
  const allowedOriginSet = new Set(parsedOrigins.origins);
  return Object.freeze({
    allowedOrigins: Object.freeze(parsedOrigins.origins),
    allowedOriginSet,
    credentialedOrigins: Object.freeze([...credentialedSet]),
    credentialedOriginSet: credentialedSet,
    wildcardNonCredentialed: parsedOrigins.wildcard,
    allowedMethods: DEFAULT_ALLOWED_METHODS,
    allowedHeaders: DEFAULT_ALLOWED_HEADERS,
    allowedHeaderSet: new Set(DEFAULT_ALLOWED_HEADERS.map((header) => header.toLowerCase())),
    preflightMaxAgeSeconds,
    trustedProxyHops,
    requireHttps,
    enableHsts,
    hstsMaxAge,
    hstsIncludeSubDomains: includeSubDomains,
    hstsPreload: false,
    allowedHosts: Object.freeze(allowedHosts),
    allowedHostSet: new Set(allowedHosts),
    requestBodyLimits: requestBodyLimits(env, productionLike),
    headerLimits,
    rateLimitMode,
    rateLimits: rateLimitRules(env, isTest),
    maxTrackedRateLimitKeys,
    productionLike,
    isTest,
    enforceOriginlessStaffMutations: parseBoolean(
      env.ENFORCE_ORIGINLESS_STAFF_MUTATIONS,
      "ENFORCE_ORIGINLESS_STAFF_MUTATIONS",
      productionLike,
    ),
    allowRefererCsrfFallback: parseBoolean(
      env.ALLOW_REFERER_CSRF_FALLBACK,
      "ALLOW_REFERER_CSRF_FALLBACK",
      false,
    ),
    contentSecurityPolicy: cspFor({ productionLike }),
  });
}

export { DEFAULT_BODY_LIMITS, DEFAULT_DEV_ORIGINS, DEFAULT_ALLOWED_HEADERS, DEFAULT_ALLOWED_METHODS, normalizeHost };
