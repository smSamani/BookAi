import { FoundationGraphError } from "../graph/errors.js";
import { CUSTOMER_RESPONSE_FLOW_VERSION } from "../../../shared/contracts/customerResponse.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  flowVersion: CUSTOMER_RESPONSE_FLOW_VERSION,
  defaultLocale: "en",
  supportedLocales: ["en", "tr"],
  maxTextChars: 4_096,
  maxLines: 24,
  maxChoices: 10,
  maxGuidanceSteps: 8,
  outboxTimeoutMs: 10_000,
  staleCheckEnabled: true,
});

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function boolean(value, field, fallback) {
  if (value === undefined || text(value) === "") return fallback;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${field} must be true or false.`);
}

function integer(value, field, fallback, minimum, maximum) {
  if (value === undefined || text(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${field} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function version(value, field, fallback) {
  const candidate = text(value) || fallback;
  if (!/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/.test(candidate)) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${field} must be a bounded version identifier.`);
  }
  return candidate;
}

function locales(value) {
  if (value === undefined || text(value) === "") return [...DEFAULTS.supportedLocales];
  const values = String(value).split(",").map((item) => item.trim()).filter(Boolean);
  if (values.length < 1 || values.length > 2 || values.some((item) => !["en", "tr"].includes(item)) || new Set(values).size !== values.length) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", "CUSTOMER_RESPONSE_SUPPORTED_LOCALES must contain unique en/tr locales.");
  }
  return values;
}

export function resolveCustomerResponseConfig({ env = process.env } = {}) {
  const supportedLocales = locales(env.CUSTOMER_RESPONSE_SUPPORTED_LOCALES);
  const defaultLocale = text(env.CUSTOMER_RESPONSE_DEFAULT_LOCALE) || DEFAULTS.defaultLocale;
  if (!supportedLocales.includes(defaultLocale)) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", "CUSTOMER_RESPONSE_DEFAULT_LOCALE must be supported.");
  }
  return Object.freeze({
    enabled: boolean(env.CUSTOMER_RESPONSE_FLOW_ENABLED, "CUSTOMER_RESPONSE_FLOW_ENABLED", DEFAULTS.enabled),
    flowVersion: version(env.CUSTOMER_RESPONSE_FLOW_VERSION, "CUSTOMER_RESPONSE_FLOW_VERSION", DEFAULTS.flowVersion),
    defaultLocale,
    supportedLocales: Object.freeze(supportedLocales),
    maxTextChars: integer(env.CUSTOMER_RESPONSE_MAX_TEXT_CHARS, "CUSTOMER_RESPONSE_MAX_TEXT_CHARS", DEFAULTS.maxTextChars, 256, 4_096),
    maxLines: integer(env.CUSTOMER_RESPONSE_MAX_LINES, "CUSTOMER_RESPONSE_MAX_LINES", DEFAULTS.maxLines, 1, 24),
    maxChoices: integer(env.CUSTOMER_RESPONSE_MAX_CHOICES, "CUSTOMER_RESPONSE_MAX_CHOICES", DEFAULTS.maxChoices, 1, 10),
    maxGuidanceSteps: integer(env.CUSTOMER_RESPONSE_MAX_GUIDANCE_STEPS, "CUSTOMER_RESPONSE_MAX_GUIDANCE_STEPS", DEFAULTS.maxGuidanceSteps, 1, 8),
    outboxTimeoutMs: integer(env.CUSTOMER_RESPONSE_OUTBOX_TIMEOUT_MS, "CUSTOMER_RESPONSE_OUTBOX_TIMEOUT_MS", DEFAULTS.outboxTimeoutMs, 100, 60_000),
    staleCheckEnabled: boolean(env.CUSTOMER_RESPONSE_STALE_CHECK_ENABLED, "CUSTOMER_RESPONSE_STALE_CHECK_ENABLED", DEFAULTS.staleCheckEnabled),
  });
}

export { DEFAULTS as CUSTOMER_RESPONSE_DEFAULTS };
