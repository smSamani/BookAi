import { resolveEnvironmentName } from "./environment.js";

const DEFAULTS = Object.freeze({
  enabled: true,
  sink: "internal",
  maxMetrics: 128,
  maxActiveAlerts: 32,
  maxAlertHistory: 128,
  maxEventHistory: 256,
  maxDurationSamples: 128,
  sampleWindowSize: 64,
  whatsappOutageAfterMs: 5 * 60 * 1_000,
  outboxPendingThreshold: 100,
  outboxOldestAgeSeconds: 15 * 60,
  bookingToolErrorRate: 0.25,
  bookingToolMinSamples: 10,
  criticalEvaluatorFailureThreshold: 1,
  telegramNotificationDelayMs: 15 * 60 * 1_000,
  telegramNotificationFailureThreshold: 1,
  duplicateBookingThreshold: 5,
  langsmithFailureRate: 0.5,
});

export class OnlineMonitoringConfigurationError extends Error {
  constructor(message, { cause, code = "online_monitoring_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "OnlineMonitoringConfigurationError";
    this.code = code;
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
  throw new OnlineMonitoringConfigurationError(`${name} must be true or false.`);
}

function integer(value, name, fallback, minimum, maximum) {
  if (value === undefined || text(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new OnlineMonitoringConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function ratio(value, name, fallback) {
  if (value === undefined || text(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new OnlineMonitoringConfigurationError(`${name} must be a number between 0 and 1.`);
  }
  return parsed;
}

function sink(value) {
  const normalized = text(value).toLowerCase() || DEFAULTS.sink;
  if (![
    "internal",
    "disabled",
  ].includes(normalized)) {
    throw new OnlineMonitoringConfigurationError("ONLINE_MONITORING_SINK must be internal or disabled.");
  }
  return normalized;
}

export function resolveOnlineMonitoringConfig({ env = process.env } = {}) {
  const enabled = boolean(env.ONLINE_MONITORING_ENABLED, "ONLINE_MONITORING_ENABLED", DEFAULTS.enabled);
  const resolved = {
    enabled,
    environment: resolveEnvironmentName(env),
    sink: enabled ? sink(env.ONLINE_MONITORING_SINK) : "disabled",
    maxMetrics: integer(env.ONLINE_MONITORING_MAX_METRICS, "ONLINE_MONITORING_MAX_METRICS", DEFAULTS.maxMetrics, 16, 256),
    maxActiveAlerts: integer(env.ONLINE_MONITORING_MAX_ACTIVE_ALERTS, "ONLINE_MONITORING_MAX_ACTIVE_ALERTS", DEFAULTS.maxActiveAlerts, 1, 64),
    maxAlertHistory: integer(env.ONLINE_MONITORING_MAX_ALERT_HISTORY, "ONLINE_MONITORING_MAX_ALERT_HISTORY", DEFAULTS.maxAlertHistory, 1, 256),
    maxEventHistory: integer(env.ONLINE_MONITORING_MAX_EVENT_HISTORY, "ONLINE_MONITORING_MAX_EVENT_HISTORY", DEFAULTS.maxEventHistory, 1, 512),
    maxDurationSamples: integer(env.ONLINE_MONITORING_MAX_DURATION_SAMPLES, "ONLINE_MONITORING_MAX_DURATION_SAMPLES", DEFAULTS.maxDurationSamples, 4, 512),
    sampleWindowSize: integer(env.ONLINE_MONITORING_SAMPLE_WINDOW_SIZE, "ONLINE_MONITORING_SAMPLE_WINDOW_SIZE", DEFAULTS.sampleWindowSize, 4, 512),
    alertThresholds: Object.freeze({
      whatsappOutageAfterMs: integer(env.ONLINE_MONITORING_WHATSAPP_OUTAGE_AFTER_MS, "ONLINE_MONITORING_WHATSAPP_OUTAGE_AFTER_MS", DEFAULTS.whatsappOutageAfterMs, 1_000, 7 * 24 * 60 * 60 * 1_000),
      outboxPendingThreshold: integer(env.ONLINE_MONITORING_OUTBOX_PENDING_THRESHOLD, "ONLINE_MONITORING_OUTBOX_PENDING_THRESHOLD", DEFAULTS.outboxPendingThreshold, 1, 1_000_000),
      outboxOldestAgeSeconds: integer(env.ONLINE_MONITORING_OUTBOX_OLDEST_AGE_SECONDS, "ONLINE_MONITORING_OUTBOX_OLDEST_AGE_SECONDS", DEFAULTS.outboxOldestAgeSeconds, 1, 7 * 24 * 60 * 60),
      bookingToolErrorRate: ratio(env.ONLINE_MONITORING_BOOKING_TOOL_ERROR_RATE, "ONLINE_MONITORING_BOOKING_TOOL_ERROR_RATE", DEFAULTS.bookingToolErrorRate),
      bookingToolMinSamples: integer(env.ONLINE_MONITORING_BOOKING_TOOL_MIN_SAMPLES, "ONLINE_MONITORING_BOOKING_TOOL_MIN_SAMPLES", DEFAULTS.bookingToolMinSamples, 1, 10_000),
      criticalEvaluatorFailureThreshold: integer(env.ONLINE_MONITORING_CRITICAL_EVALUATOR_FAILURE_THRESHOLD, "ONLINE_MONITORING_CRITICAL_EVALUATOR_FAILURE_THRESHOLD", DEFAULTS.criticalEvaluatorFailureThreshold, 1, 10_000),
      telegramNotificationDelayMs: integer(env.ONLINE_MONITORING_TELEGRAM_NOTIFICATION_DELAY_MS, "ONLINE_MONITORING_TELEGRAM_NOTIFICATION_DELAY_MS", DEFAULTS.telegramNotificationDelayMs, 1_000, 7 * 24 * 60 * 60 * 1_000),
      telegramNotificationFailureThreshold: integer(env.ONLINE_MONITORING_TELEGRAM_NOTIFICATION_FAILURE_THRESHOLD, "ONLINE_MONITORING_TELEGRAM_NOTIFICATION_FAILURE_THRESHOLD", DEFAULTS.telegramNotificationFailureThreshold, 1, 10_000),
      duplicateBookingThreshold: integer(env.ONLINE_MONITORING_DUPLICATE_BOOKING_THRESHOLD, "ONLINE_MONITORING_DUPLICATE_BOOKING_THRESHOLD", DEFAULTS.duplicateBookingThreshold, 1, 10_000),
      langsmithFailureRate: ratio(env.ONLINE_MONITORING_LANGSMITH_FAILURE_RATE, "ONLINE_MONITORING_LANGSMITH_FAILURE_RATE", DEFAULTS.langsmithFailureRate),
    }),
  };
  return Object.freeze(resolved);
}

export { DEFAULTS as ONLINE_MONITORING_DEFAULTS };
