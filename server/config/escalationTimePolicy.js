import {
  normalizeBusinessDays,
  parseClockTime,
  validateTimeZone,
} from "../../shared/contracts/escalationTimePolicy.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  timezone: "Europe/Istanbul",
  businessDays: Object.freeze([1, 2, 3, 4, 5]),
  opensAt: "09:00",
  closesAt: "18:00",
  reminderIntervalMinutes: 120,
  maxReminders: 1,
  expiryHours: 24,
  schedulerIntervalMs: 300_000,
  batchSize: 100,
});

export class EscalationTimePolicyConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "EscalationTimePolicyConfigurationError";
    this.code = "escalation_time_policy_config_invalid";
  }
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function boolean(value, name, fallback) {
  if (value === undefined || text(value) === "") return fallback;
  if (value === true || value === false) return value;
  const normalized = text(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new EscalationTimePolicyConfigurationError(`${name} must be true or false.`);
}

function integer(value, name, fallback, minimum, maximum) {
  if (value === undefined || text(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new EscalationTimePolicyConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseDays(value) {
  try {
    return normalizeBusinessDays(value === undefined || text(value) === "" ? DEFAULTS.businessDays : value);
  } catch (cause) {
    throw new EscalationTimePolicyConfigurationError("ESCALATION_BUSINESS_DAYS is invalid.", { cause });
  }
}

function parseTime(value, name, fallback) {
  try {
    return parseClockTime(value === undefined || text(value) === "" ? fallback : text(value), name).value;
  } catch (cause) {
    throw new EscalationTimePolicyConfigurationError(`${name} is invalid.`, { cause });
  }
}

export function resolveEscalationTimePolicyConfig({ env = process.env } = {}) {
  const enabled = boolean(env.ESCALATION_TIME_POLICY_ENABLED, "ESCALATION_TIME_POLICY_ENABLED", DEFAULTS.enabled);
  let timezone;
  try {
    timezone = validateTimeZone(text(env.ESCALATION_BUSINESS_TIMEZONE) || DEFAULTS.timezone);
  } catch (cause) {
    throw new EscalationTimePolicyConfigurationError("ESCALATION_BUSINESS_TIMEZONE is invalid.", { cause });
  }
  const businessDays = parseDays(env.ESCALATION_BUSINESS_DAYS);
  const opensAt = parseTime(env.ESCALATION_BUSINESS_OPEN, "ESCALATION_BUSINESS_OPEN", DEFAULTS.opensAt);
  const closesAt = parseTime(env.ESCALATION_BUSINESS_CLOSE, "ESCALATION_BUSINESS_CLOSE", DEFAULTS.closesAt);
  const openMinutes = Number(opensAt.slice(0, 2)) * 60 + Number(opensAt.slice(3));
  const closeMinutes = Number(closesAt.slice(0, 2)) * 60 + Number(closesAt.slice(3));
  if (openMinutes >= closeMinutes) throw new EscalationTimePolicyConfigurationError("Overnight or zero-length business hours are not supported.");
  const config = {
    enabled,
    timezone,
    businessDays,
    opensAt,
    closesAt,
    openMinutes,
    closeMinutes,
    reminderIntervalMinutes: integer(env.ESCALATION_REMINDER_INTERVAL_MINUTES, "ESCALATION_REMINDER_INTERVAL_MINUTES", DEFAULTS.reminderIntervalMinutes, 1, 7 * 24 * 60),
    maxReminders: integer(env.ESCALATION_MAX_REMINDERS, "ESCALATION_MAX_REMINDERS", DEFAULTS.maxReminders, 1, 10),
    expiryHours: integer(env.ESCALATION_EXPIRY_HOURS, "ESCALATION_EXPIRY_HOURS", DEFAULTS.expiryHours, 1, 30 * 24),
    schedulerIntervalMs: integer(env.ESCALATION_POLICY_SCHEDULER_INTERVAL_MS, "ESCALATION_POLICY_SCHEDULER_INTERVAL_MS", DEFAULTS.schedulerIntervalMs, 1_000, 24 * 60 * 60 * 1_000),
    batchSize: integer(env.ESCALATION_POLICY_BATCH_SIZE, "ESCALATION_POLICY_BATCH_SIZE", DEFAULTS.batchSize, 1, 1_000),
  };
  if (config.expiryHours * 60 <= config.reminderIntervalMinutes) {
    throw new EscalationTimePolicyConfigurationError("ESCALATION_EXPIRY_HOURS must exceed the reminder interval.");
  }
  return Object.freeze(config);
}

export { DEFAULTS as ESCALATION_TIME_POLICY_DEFAULTS };
