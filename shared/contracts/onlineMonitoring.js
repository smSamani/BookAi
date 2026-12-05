import { z } from "zod";
import { isoTimestamp } from "./common.js";

export const ONLINE_MONITORING_SNAPSHOT_VERSION = "online-monitoring-snapshot-v1";
export const ONLINE_ALERT_EVENT_VERSION = "online-alert-event-v1";

export const ONLINE_MONITORING_COMPONENTS = Object.freeze([
  "monitoring",
  "whatsapp",
  "queue",
  "outbox",
  "agent",
  "telegram",
  "escalation",
  "langsmith",
  "evaluator",
]);

export const ONLINE_MONITORING_METRIC_NAMES = Object.freeze([
  "channel.whatsapp.inbound_events",
  "channel.whatsapp.outbound_messages",
  "channel.whatsapp.duplicate_events",
  "channel.whatsapp.reconnect_attempts",
  "channel.whatsapp.latency_ms",
  "channel.whatsapp.dead_letter_count",
  "queue.pending_jobs",
  "queue.failed_jobs",
  "queue.ready_workers",
  "outbox.pending",
  "outbox.eligible",
  "outbox.processing",
  "outbox.stale_pre_send",
  "outbox.outcome_unknown",
  "outbox.dead_letter",
  "outbox.oldest_age_seconds",
  "agent.runs",
  "agent.workflow_runs",
  "agent.booking_completions",
  "agent.missing_field_loops",
  "agent.escalations",
  "agent.tool_calls",
  "agent.tool_errors",
  "agent.latency_ms",
  "agent.local_run_latency_ms",
  "agent.customer_response_latency_ms",
  "agent.model_input_tokens",
  "agent.model_output_tokens",
  "agent.model_total_tokens",
  "outbox.delivery_latency_ms",
  "telegram.notification_delay_ms",
  "telegram.notification_failures",
  "telegram.notification_pending",
  "escalation.pending_tickets",
  "escalation.human_takeovers",
  "langsmith.queued",
  "langsmith.exported",
  "langsmith.sampled_out",
  "langsmith.failed",
  "langsmith.timed_out",
  "langsmith.privacy_rejections",
  "langsmith.queue_depth",
  "langsmith.provider_outage",
  "evaluator.runs",
  "evaluator.failures",
  "evaluator.unavailable",
  "evaluator.critical_failures",
  "evaluator.pii_redaction_failures",
  "booking.duplicate_prevention",
  "budget.latency_breaches",
  "budget.cost_breaches",
  "budget.evidence_unavailable",
  "monitoring.events_dropped",
]);

export const ONLINE_MONITORING_ALERT_RULES = Object.freeze([
  "whatsapp_outage",
  "outbox_backlog",
  "booking_tool_error_rate",
  "critical_evaluator_failure",
  "pii_redaction_failure",
  "telegram_notification_delay",
  "telegram_notification_failure",
  "duplicate_booking_prevention_surge",
  "langsmith_degraded",
]);

export const ONLINE_MONITORING_METRIC_TYPES = Object.freeze(["counter", "gauge", "duration"]);
export const ONLINE_MONITORING_AGGREGATIONS = Object.freeze(["sum", "last", "median", "p95"]);
export const ONLINE_MONITORING_ALERT_SEVERITIES = Object.freeze(["info", "warning", "critical"]);
export const ONLINE_MONITORING_ALERT_STATUSES = Object.freeze(["active", "resolved", "suppressed", "unconfigured"]);
export const ONLINE_MONITORING_DELIVERY_STATUSES = Object.freeze(["accepted", "failed", "unconfigured", "disabled"]);
export const ONLINE_MONITORING_STATUSES = Object.freeze(["healthy", "degraded", "unhealthy", "disabled", "unknown"]);

const SAFE_CODE = z.string().regex(/^[a-z][a-z0-9_.:-]{0,95}$/);
const SAFE_ENVIRONMENT = z.string().regex(/^[a-z][a-z0-9_.-]{0,31}$/);
const SAFE_RELEASE = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/);
const SAFE_LABEL_KEY = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const SAFE_LABEL_VALUE = z.string().regex(/^[a-z][a-z0-9_.:-]{0,31}$/);
const SAFE_METRIC = z.enum(ONLINE_MONITORING_METRIC_NAMES);
const SAFE_COMPONENT = z.enum(ONLINE_MONITORING_COMPONENTS);

const LABEL_KEYS = new Set([
  "environment",
  "component",
  "workflow",
  "intent",
  "locale",
  "channel",
  "outcome",
  "error_category",
  "provider",
  "status",
  "direction",
]);
const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

const labelsSchema = z.record(SAFE_LABEL_KEY, SAFE_LABEL_VALUE).default({}).superRefine((value, context) => {
  if (Object.keys(value).length > 6) context.addIssue({ code: "custom", message: "Monitoring labels are too numerous." });
  for (const key of Object.keys(value)) {
    if (RESERVED_KEYS.has(key) || !LABEL_KEYS.has(key)) {
      context.addIssue({ code: "custom", path: [key], message: "Monitoring label is not allow-listed." });
    }
  }
});

export const onlineMonitoringMetricSchema = z.strictObject({
  name: SAFE_METRIC,
  type: z.enum(ONLINE_MONITORING_METRIC_TYPES),
  unit: z.enum(["count", "milliseconds", "seconds", "ratio"]),
  value: z.number().finite().nonnegative().max(1_000_000_000),
  sampleCount: z.number().int().nonnegative().max(100_000),
  aggregation: z.enum(ONLINE_MONITORING_AGGREGATIONS),
  labels: labelsSchema,
  source: SAFE_CODE,
});

const nullableNumber = z.number().finite().nonnegative().max(1_000_000_000).nullable().default(null);

export const onlineAlertEventSchema = z.strictObject({
  contractVersion: z.literal(ONLINE_ALERT_EVENT_VERSION),
  alertId: SAFE_CODE,
  ruleId: z.enum(ONLINE_MONITORING_ALERT_RULES),
  severity: z.enum(ONLINE_MONITORING_ALERT_SEVERITIES),
  status: z.enum(ONLINE_MONITORING_ALERT_STATUSES),
  component: SAFE_COMPONENT,
  environment: SAFE_ENVIRONMENT,
  dedupeKey: SAFE_CODE,
  reasonCode: z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/),
  metricName: SAFE_METRIC.nullable().default(null),
  observedValue: nullableNumber,
  threshold: nullableNumber,
  firstSeenAt: isoTimestamp,
  lastSeenAt: isoTimestamp,
  resolvedAt: isoTimestamp.nullable().default(null),
  deliveryStatus: z.enum(ONLINE_MONITORING_DELIVERY_STATUSES),
});

const componentSnapshotSchema = z.strictObject({
  component: SAFE_COMPONENT,
  status: z.enum(ONLINE_MONITORING_STATUSES),
  observedAt: isoTimestamp,
  metricNames: z.array(SAFE_METRIC).max(32).default([]),
});

const sinkSnapshotSchema = z.strictObject({
  mode: z.enum(["internal", "disabled"]),
  status: z.enum(["ready", "unconfigured", "disabled", "failed"]),
});

export const onlineMonitoringSnapshotSchema = z.strictObject({
  contractVersion: z.literal(ONLINE_MONITORING_SNAPSHOT_VERSION),
  observedAt: isoTimestamp,
  environment: SAFE_ENVIRONMENT,
  releaseVersion: SAFE_RELEASE.nullable().default(null),
  status: z.enum(ONLINE_MONITORING_STATUSES),
  metrics: z.array(onlineMonitoringMetricSchema).max(256),
  components: z.array(componentSnapshotSchema).max(32),
  activeAlerts: z.array(onlineAlertEventSchema).max(64),
  sink: sinkSnapshotSchema,
  metricCount: z.number().int().nonnegative().max(256),
  activeAlertCount: z.number().int().nonnegative().max(64),
  eventCount: z.number().int().nonnegative().max(512),
  droppedEventCount: z.number().int().nonnegative().max(1_000_000),
  lastEventAt: isoTimestamp.nullable().default(null),
});

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  return value;
}

export function validateOnlineMonitoringMetric(value) {
  return deepFreeze(onlineMonitoringMetricSchema.parse(value));
}

export function validateOnlineAlertEvent(value) {
  return deepFreeze(onlineAlertEventSchema.parse(value));
}

export function validateOnlineMonitoringSnapshot(value) {
  return deepFreeze(onlineMonitoringSnapshotSchema.parse(value));
}

export function serializeOnlineMonitoring(value) {
  const parsed = value?.contractVersion === ONLINE_ALERT_EVENT_VERSION
    ? validateOnlineAlertEvent(value)
    : validateOnlineMonitoringSnapshot(value);
  return JSON.stringify(sortKeys(parsed));
}
