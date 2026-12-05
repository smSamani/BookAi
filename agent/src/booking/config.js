import { BOOKING_FLOW_VERSION } from "../../../shared/contracts/bookingConversation.js";
import { BookingFlowError } from "./errors.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  flowVersion: BOOKING_FLOW_VERSION,
  maxSourceTurns: 64,
  maxDeviceCandidates: 20,
  maxIssues: 32,
  maxCorrections: 16,
  timeoutMs: 30_000,
  inactivityTtlMs: 24 * 60 * 60 * 1_000,
  confirmationMaxAgeMs: 30 * 60 * 1_000,
});

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  if (["true", "1", "yes", "on"].includes(textValue(value).toLowerCase())) return true;
  if (["false", "0", "no", "off"].includes(textValue(value).toLowerCase())) return false;
  throw new BookingFlowError("BOOKING_FLOW_CONFIG_INVALID", `${name} must be a boolean.`, { category: "configuration" });
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new BookingFlowError("BOOKING_FLOW_CONFIG_INVALID", `${name} must be an integer within its configured bounds.`, { category: "configuration" });
  }
  return parsed;
}

function parseVersion(value) {
  const version = textValue(value) || DEFAULTS.flowVersion;
  if (!/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/.test(version)) {
    throw new BookingFlowError("BOOKING_FLOW_CONFIG_INVALID", "BOOKING_FLOW_VERSION is invalid.", { category: "configuration" });
  }
  return version;
}

export function resolveBookingFlowConfig({ env = process.env } = {}) {
  return Object.freeze({
    enabled: parseBoolean(env.BOOKING_FLOW_ENABLED, "BOOKING_FLOW_ENABLED", DEFAULTS.enabled),
    flowVersion: parseVersion(env.BOOKING_FLOW_VERSION),
    maxSourceTurns: parseInteger(env.BOOKING_FLOW_MAX_SOURCE_TURNS, "BOOKING_FLOW_MAX_SOURCE_TURNS", DEFAULTS.maxSourceTurns, 1, 64),
    maxDeviceCandidates: parseInteger(env.BOOKING_FLOW_MAX_DEVICE_CANDIDATES, "BOOKING_FLOW_MAX_DEVICE_CANDIDATES", DEFAULTS.maxDeviceCandidates, 1, 20),
    maxIssues: parseInteger(env.BOOKING_FLOW_MAX_ISSUES, "BOOKING_FLOW_MAX_ISSUES", DEFAULTS.maxIssues, 1, 32),
    maxCorrections: parseInteger(env.BOOKING_FLOW_MAX_CORRECTIONS, "BOOKING_FLOW_MAX_CORRECTIONS", DEFAULTS.maxCorrections, 0, 32),
    timeoutMs: parseInteger(env.BOOKING_FLOW_TIMEOUT_MS, "BOOKING_FLOW_TIMEOUT_MS", DEFAULTS.timeoutMs, 1_000, 60_000),
    inactivityTtlMs: parseInteger(env.BOOKING_FLOW_INACTIVITY_TTL_MS, "BOOKING_FLOW_INACTIVITY_TTL_MS", DEFAULTS.inactivityTtlMs, 60_000, 7 * 24 * 60 * 60 * 1_000),
    confirmationMaxAgeMs: parseInteger(env.BOOKING_CONFIRMATION_MAX_AGE_MS, "BOOKING_CONFIRMATION_MAX_AGE_MS", DEFAULTS.confirmationMaxAgeMs, 60_000, 7 * 24 * 60 * 60 * 1_000),
  });
}

export { DEFAULTS as BOOKING_FLOW_DEFAULTS };
