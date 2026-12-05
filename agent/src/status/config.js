import { STATUS_FLOW_VERSION } from "../../../shared/contracts/statusConversation.js";
import { StatusFlowError } from "./errors.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  flowVersion: STATUS_FLOW_VERSION,
  maxSourceTurns: 64,
  maxInvalidReferenceAttempts: 4,
  maxCorrections: 8,
  maxLookupAttempts: 3,
  timeoutMs: 30_000,
  inactivityTtlMs: 24 * 60 * 60 * 1_000,
});

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  if (["true", "1", "yes", "on"].includes(textValue(value).toLowerCase())) return true;
  if (["false", "0", "no", "off"].includes(textValue(value).toLowerCase())) return false;
  throw new StatusFlowError("STATUS_FLOW_CONFIG_INVALID", `${name} must be a boolean.`, { category: "configuration" });
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new StatusFlowError("STATUS_FLOW_CONFIG_INVALID", `${name} must be an integer within its configured bounds.`, { category: "configuration" });
  }
  return parsed;
}

function parseVersion(value) {
  const version = textValue(value) || DEFAULTS.flowVersion;
  if (!/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/.test(version)) {
    throw new StatusFlowError("STATUS_FLOW_CONFIG_INVALID", "STATUS_FLOW_VERSION is invalid.", { category: "configuration" });
  }
  return version;
}

export function resolveStatusFlowConfig({ env = process.env } = {}) {
  return Object.freeze({
    enabled: parseBoolean(env.STATUS_FLOW_ENABLED, "STATUS_FLOW_ENABLED", DEFAULTS.enabled),
    flowVersion: parseVersion(env.STATUS_FLOW_VERSION),
    maxSourceTurns: parseInteger(env.STATUS_FLOW_MAX_SOURCE_TURNS, "STATUS_FLOW_MAX_SOURCE_TURNS", DEFAULTS.maxSourceTurns, 1, 64),
    maxInvalidReferenceAttempts: parseInteger(env.STATUS_FLOW_MAX_INVALID_REFERENCE_ATTEMPTS, "STATUS_FLOW_MAX_INVALID_REFERENCE_ATTEMPTS", DEFAULTS.maxInvalidReferenceAttempts, 1, 8),
    maxCorrections: parseInteger(env.STATUS_FLOW_MAX_CORRECTIONS, "STATUS_FLOW_MAX_CORRECTIONS", DEFAULTS.maxCorrections, 0, 8),
    maxLookupAttempts: parseInteger(env.STATUS_FLOW_MAX_LOOKUP_ATTEMPTS, "STATUS_FLOW_MAX_LOOKUP_ATTEMPTS", DEFAULTS.maxLookupAttempts, 1, 8),
    timeoutMs: parseInteger(env.STATUS_FLOW_TIMEOUT_MS, "STATUS_FLOW_TIMEOUT_MS", DEFAULTS.timeoutMs, 1_000, 60_000),
    inactivityTtlMs: parseInteger(env.STATUS_FLOW_INACTIVITY_TTL_MS, "STATUS_FLOW_INACTIVITY_TTL_MS", DEFAULTS.inactivityTtlMs, 60_000, 7 * 24 * 60 * 60 * 1_000),
  });
}

export { DEFAULTS as STATUS_FLOW_DEFAULTS };
