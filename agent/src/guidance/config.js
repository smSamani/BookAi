import { KNOWLEDGE_LOCALES } from "../../../shared/contracts/knowledge.js";
import { REPAIR_GUIDANCE_FLOW_VERSION } from "../../../shared/contracts/repairGuidance.js";
import { RepairGuidanceError } from "./errors.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  flowVersion: REPAIR_GUIDANCE_FLOW_VERSION,
  defaultLocale: KNOWLEDGE_LOCALES[0],
  maxSourceTurns: 64,
  maxClarifications: 3,
  maxCorrections: 8,
  timeoutMs: 30_000,
  inactivityTtlMs: 24 * 60 * 60 * 1_000,
  maxInputChars: 4_000,
});

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new RepairGuidanceError("REPAIR_GUIDANCE_CONFIG_INVALID", `${name} must be a boolean.`, { category: "configuration" });
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_CONFIG_INVALID", `${name} must be an integer within its configured bounds.`, { category: "configuration" });
  }
  return parsed;
}

function parseVersion(value) {
  const version = textValue(value) || DEFAULTS.flowVersion;
  if (!/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/.test(version)) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_CONFIG_INVALID", "REPAIR_GUIDANCE_FLOW_VERSION is invalid.", { category: "configuration" });
  }
  return version;
}

function parseLocale(value) {
  const locale = textValue(value) || DEFAULTS.defaultLocale;
  if (!KNOWLEDGE_LOCALES.includes(locale)) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_CONFIG_INVALID", "REPAIR_GUIDANCE_DEFAULT_LOCALE is unsupported.", { category: "configuration" });
  }
  return locale;
}

export function resolveRepairGuidanceConfig({ env = process.env } = {}) {
  return Object.freeze({
    enabled: parseBoolean(env.REPAIR_GUIDANCE_ENABLED, "REPAIR_GUIDANCE_ENABLED", DEFAULTS.enabled),
    flowVersion: parseVersion(env.REPAIR_GUIDANCE_FLOW_VERSION),
    defaultLocale: parseLocale(env.REPAIR_GUIDANCE_DEFAULT_LOCALE),
    maxSourceTurns: parseInteger(env.REPAIR_GUIDANCE_MAX_SOURCE_TURNS, "REPAIR_GUIDANCE_MAX_SOURCE_TURNS", DEFAULTS.maxSourceTurns, 1, 64),
    maxClarifications: parseInteger(env.REPAIR_GUIDANCE_MAX_CLARIFICATIONS, "REPAIR_GUIDANCE_MAX_CLARIFICATIONS", DEFAULTS.maxClarifications, 1, 8),
    maxCorrections: parseInteger(env.REPAIR_GUIDANCE_MAX_CORRECTIONS, "REPAIR_GUIDANCE_MAX_CORRECTIONS", DEFAULTS.maxCorrections, 0, 8),
    timeoutMs: parseInteger(env.REPAIR_GUIDANCE_TIMEOUT_MS, "REPAIR_GUIDANCE_TIMEOUT_MS", DEFAULTS.timeoutMs, 1_000, 60_000),
    inactivityTtlMs: parseInteger(env.REPAIR_GUIDANCE_INACTIVITY_TTL_MS, "REPAIR_GUIDANCE_INACTIVITY_TTL_MS", DEFAULTS.inactivityTtlMs, 60_000, 7 * 24 * 60 * 60 * 1_000),
    maxInputChars: parseInteger(env.REPAIR_GUIDANCE_MAX_INPUT_CHARS, "REPAIR_GUIDANCE_MAX_INPUT_CHARS", DEFAULTS.maxInputChars, 256, 20_000),
  });
}

export { DEFAULTS as REPAIR_GUIDANCE_DEFAULTS };
