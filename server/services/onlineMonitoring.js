import {
  ONLINE_ALERT_EVENT_VERSION,
  ONLINE_MONITORING_COMPONENTS,
  ONLINE_MONITORING_METRIC_NAMES,
  ONLINE_MONITORING_SNAPSHOT_VERSION,
  onlineMonitoringMetricSchema,
  validateOnlineAlertEvent,
  validateOnlineMonitoringSnapshot,
} from "../../shared/contracts/onlineMonitoring.js";
import { validateAgentEvaluationResult } from "../../shared/contracts/agentEvaluation.js";
import { validateBudgetResult } from "../../shared/contracts/costLatencyBudgets.js";

const COMPONENT_SET = new Set(ONLINE_MONITORING_COMPONENTS);
const METRIC_SET = new Set(ONLINE_MONITORING_METRIC_NAMES);
const STATUS_VALUES = new Set(["healthy", "degraded", "unhealthy", "disabled", "unknown"]);
const UNAVAILABLE_WHATSAPP_STATUSES = new Set(["failed", "stopped", "action_required", "unknown", "unhealthy"]);
const SAFE_VALUE = /^[a-z][a-z0-9_.:-]{0,31}$/;
const SAFE_SOURCE = /^[a-z][a-z0-9_.:-]{0,95}$/;
const SAFE_LABEL_VALUE = /^[a-z][a-z0-9_.:-]{0,31}$/;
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
const SAFE_WORKFLOW = new Set(["booking", "status", "repair_guidance", "escalation_follow_up", "conversation", "unknown"]);
const SAFE_OUTCOMES = new Set(["success", "failed", "rejected", "unknown", "completed", "unavailable"]);

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function nowDate(clock, value) {
  const candidate = value === undefined ? clock() : value;
  const date = candidate instanceof Date ? new Date(candidate.getTime()) : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The monitoring clock must return a valid timestamp.");
  return date;
}

function iso(clock, value) {
  return nowDate(clock, value).toISOString();
}

function safeText(value, fallback = "unknown") {
  const normalized = String(value || "").trim().toLowerCase();
  return SAFE_VALUE.test(normalized) ? normalized : fallback;
}

function safeSource(value) {
  const normalized = String(value || "runtime").trim().toLowerCase();
  if (!SAFE_SOURCE.test(normalized)) throw new TypeError("The monitoring source is invalid.");
  return normalized;
}

function numeric(value, fallback = null) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function integer(value, fallback = 0) {
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function normalizeStatus(health) {
  if (health?.enabled === false) return "disabled";
  const status = String(health?.status || "").trim().toLowerCase();
  if (status === "open") return "degraded";
  if (status === "closed") return "unhealthy";
  if (status === "ready") return "healthy";
  if (STATUS_VALUES.has(status)) return status;
  if (health?.ok === true) return "healthy";
  if (health?.ok === false) return "degraded";
  return "unknown";
}

function sortedLabels(labels = {}) {
  return Object.fromEntries(Object.entries(labels).sort(([left], [right]) => left.localeCompare(right)));
}

function safeLabels(labels = {}) {
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) {
    throw new TypeError("Monitoring labels must be an object.");
  }
  const entries = Object.entries(labels);
  if (entries.length > 6 || entries.some(([key, value]) => !LABEL_KEYS.has(key) || typeof value !== "string" || !SAFE_LABEL_VALUE.test(value))) {
    const error = new TypeError("Monitoring labels are not allow-listed.");
    error.code = "ONLINE_MONITORING_LABELS_INVALID";
    throw error;
  }
  return sortedLabels(labels);
}

function labelKey(labels) {
  return JSON.stringify(sortedLabels(labels));
}

function percentile(values, percentileValue) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil((percentileValue / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function metricUnit(name, type) {
  if (type === "duration" || /(?:latency|delay)_ms$/u.test(name)) return "milliseconds";
  if (/_age_seconds$/u.test(name)) return "seconds";
  return "count";
}

function metricAggregation(type) {
  if (type === "duration") return "p95";
  if (type === "gauge") return "last";
  return "sum";
}

function componentForMetric(name) {
  if (name.startsWith("channel.whatsapp")) return "whatsapp";
  if (name.startsWith("queue.")) return "queue";
  if (name.startsWith("outbox.")) return "outbox";
  if (name.startsWith("agent.")) return "agent";
  if (name.startsWith("telegram.")) return "telegram";
  if (name.startsWith("escalation.")) return "escalation";
  if (name.startsWith("langsmith.")) return "langsmith";
  if (name.startsWith("evaluator.")) return "evaluator";
  if (name.startsWith("booking.")) return "agent";
  if (name.startsWith("budget.")) return "monitoring";
  return "monitoring";
}

function safeMetricValue(value) {
  const result = numeric(value);
  if (result === null || result > 1_000_000_000) throw new TypeError("The monitoring metric value is invalid.");
  return result;
}

function noOpResult() {
  return Object.freeze({ action: "ignored", reasonCode: "MONITORING_DISABLED" });
}

export function createOnlineMonitoringService({
  config,
  clock = () => new Date(),
  logger,
  releaseVersion = null,
  sink,
} = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Online monitoring configuration is required.");
  const enabled = config.enabled === true;
  const metrics = new Map();
  const components = new Map();
  const alerts = new Map();
  const alertHistory = [];
  const events = [];
  const durationSamples = new Map();
  const bookingToolSamples = [];
  const whatsappState = { status: "unknown", unavailableSince: null };
  const langsmithState = { status: null, stats: null };
  let running = false;
  let closed = false;
  let lastObservationAt = null;
  let lastEventAt = null;
  let droppedMetricCount = 0;
  let droppedEventCount = 0;
  let lastFailureCategory = null;

  function log(level, eventName, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, eventName, details);
  }

  function metricState(name, type, labels, source) {
    const key = `${name}|${labelKey(labels)}`;
    let state = metrics.get(key);
    if (!state) {
      if (metrics.size >= config.maxMetrics) {
        droppedMetricCount += 1;
        return null;
      }
      state = {
        name,
        type,
        unit: metricUnit(name, type),
        aggregation: metricAggregation(type),
        labels: sortedLabels(labels),
        source,
        value: 0,
        sampleCount: 0,
        samples: [],
      };
      metrics.set(key, state);
    }
    return state;
  }

  function recordMetric(name, value, { type = "counter", labels = {}, source = "runtime" } = {}) {
    if (!enabled) return noOpResult();
    if (!METRIC_SET.has(name)) {
      const error = new TypeError("The monitoring metric is not allow-listed.");
      error.code = "ONLINE_MONITORING_METRIC_INVALID";
      throw error;
    }
    if (!["counter", "gauge", "duration"].includes(type)) throw new TypeError("The monitoring metric type is invalid.");
    const normalizedValue = safeMetricValue(value);
    const normalizedSource = safeSource(source);
    const normalizedLabels = safeLabels(labels);
    const state = metricState(name, type, normalizedLabels, normalizedSource);
    if (!state) return Object.freeze({ action: "dropped", reasonCode: "METRIC_LIMIT_REACHED" });
    if (state.type !== type) throw new TypeError("A monitoring metric cannot change type.");
    state.sampleCount = Math.min(100_000, state.sampleCount + 1);
    if (type === "counter") state.value = Math.min(1_000_000_000, state.value + normalizedValue);
    else if (type === "gauge") state.value = normalizedValue;
    else {
      const samples = durationSamples.get(`${name}|${labelKey(normalizedLabels)}`) || [];
      samples.push(normalizedValue);
      while (samples.length > config.maxDurationSamples) samples.shift();
      durationSamples.set(`${name}|${labelKey(normalizedLabels)}`, samples);
      state.samples = samples;
      state.value = percentile(samples, 95);
    }
    return Object.freeze({ action: "recorded", name, value: normalizedValue });
  }

  function recordCounter(name, value = 1, options = {}) {
    return recordMetric(name, value, { ...options, type: "counter" });
  }

  function setGauge(name, value, options = {}) {
    return recordMetric(name, value, { ...options, type: "gauge" });
  }

  function observeDuration(name, value, options = {}) {
    return recordMetric(name, value, { ...options, type: "duration" });
  }

  function markComponent(component, health, observedAt) {
    if (!COMPONENT_SET.has(component)) throw new TypeError("The monitoring component is not allow-listed.");
    const at = iso(clock, observedAt);
    const status = normalizeStatus(health);
    const metricNames = [...metrics.values()]
      .filter((metric) => componentForMetric(metric.name) === component)
      .map((metric) => metric.name)
      .sort();
    components.set(component, { component, status, observedAt: at, metricNames: [...new Set(metricNames)] });
    lastObservationAt = at;
    return components.get(component);
  }

  function observeComponent(component, health, { observedAt = undefined, source = "runtime_health" } = {}) {
    if (!enabled) return noOpResult();
    const at = observedAt === undefined ? nowDate(clock) : nowDate(clock, observedAt);
    markComponent(component, health, at);
    const values = health?.metrics && typeof health.metrics === "object" ? health.metrics : {};
    if (component === "queue") {
      const depth = numeric(values.queueDepth) ?? sumQueueDepth(health);
      if (depth !== null) setGauge("queue.pending_jobs", depth, { source });
      if (numeric(values.failureCount) !== null) setGauge("queue.failed_jobs", values.failureCount, { source });
      if (numeric(values.readyWorkers) !== null) setGauge("queue.ready_workers", values.readyWorkers, { source });
    } else if (component === "outbox") {
      for (const [key, metric] of [
        ["pending", "outbox.pending"],
        ["eligible", "outbox.eligible"],
        ["processing", "outbox.processing"],
        ["stalePreSend", "outbox.stale_pre_send"],
        ["outcomeUnknown", "outbox.outcome_unknown"],
        ["deadLetter", "outbox.dead_letter"],
      ]) {
        if (numeric(values[key]) !== null) setGauge(metric, values[key], { source });
      }
      if (numeric(values.oldestAgeSeconds) !== null) setGauge("outbox.oldest_age_seconds", values.oldestAgeSeconds, { source });
    } else if (component === "agent") {
      if (numeric(values.runs) !== null) setGauge("agent.runs", values.runs, { source });
      if (numeric(values.workflowRuns) !== null) setGauge("agent.workflow_runs", values.workflowRuns, { source });
      if (numeric(values.bookingCompletions) !== null) setGauge("agent.booking_completions", values.bookingCompletions, { source });
      if (numeric(values.toolErrors) !== null) setGauge("agent.tool_errors", values.toolErrors, { source });
      if (numeric(values.latencyMs) !== null) observeDuration("agent.latency_ms", values.latencyMs, { source });
    } else if (component === "telegram" || component === "escalation") {
      if (numeric(values.pending) !== null) setGauge("telegram.notification_pending", values.pending, { source });
      if (numeric(values.pendingTickets) !== null) setGauge("escalation.pending_tickets", values.pendingTickets, { source });
    }
    markComponent(component, health, at);
    return Object.freeze({ action: "observed", component, status: normalizeStatus(health) });
  }

  function sumQueueDepth(health) {
    const queues = Array.isArray(health?.queues) ? health.queues : [];
    return queues.reduce((sum, queue) => {
      const counts = queue?.counts || {};
      return sum + ["waiting", "active", "delayed", "failed"].reduce((total, key) => total + integer(counts[key]), 0);
    }, 0);
  }

  function recordWhatsAppObservation({ status, observedAt = undefined } = {}) {
    if (!enabled) return noOpResult();
    const normalized = safeText(status);
    if (!["operational", "healthy", "degraded", "unhealthy", "failed", "stopped", "action_required", "unknown", "disabled"].includes(normalized)) {
      throw new TypeError("The WhatsApp monitoring status is invalid.");
    }
    const at = iso(clock, observedAt);
    if (UNAVAILABLE_WHATSAPP_STATUSES.has(normalized)) {
      whatsappState.unavailableSince ||= at;
    } else {
      whatsappState.unavailableSince = null;
    }
    whatsappState.status = normalized;
    markComponent("whatsapp", { status: normalized === "operational" ? "healthy" : normalized }, at);
    lastObservationAt = at;
    return Object.freeze({ action: "observed", component: "whatsapp", status: normalized });
  }

  function recordAgentRun({ workflowType = "unknown", outcome = "unknown", durationMs = null } = {}) {
    if (!enabled) return noOpResult();
    const workflow = String(workflowType).trim().toLowerCase();
    const result = String(outcome).trim().toLowerCase();
    if (!SAFE_WORKFLOW.has(workflow) || !SAFE_OUTCOMES.has(result)) throw new TypeError("The Agent monitoring event is invalid.");
    recordCounter("agent.runs", 1, { labels: { workflow }, source: "agent_event" });
    recordCounter("agent.workflow_runs", 1, { labels: { workflow }, source: "agent_event" });
    if (workflow === "booking" && result === "completed") recordCounter("agent.booking_completions", 1, { source: "agent_event" });
    if (durationMs !== null) observeDuration("agent.latency_ms", durationMs, { labels: { workflow }, source: "agent_event" });
    return Object.freeze({ action: "recorded", workflowType: workflow, outcome: result });
  }

  function recordToolOutcome({ workflowType = "unknown", outcome = "unknown" } = {}) {
    if (!enabled) return noOpResult();
    const workflow = String(workflowType).trim().toLowerCase();
    const result = String(outcome).trim().toLowerCase();
    if (!SAFE_WORKFLOW.has(workflow) || !SAFE_OUTCOMES.has(result)) throw new TypeError("The Agent tool monitoring event is invalid.");
    recordCounter("agent.tool_calls", 1, { labels: { workflow }, source: "agent_tool" });
    if (result === "failed") recordCounter("agent.tool_errors", 1, { labels: { workflow }, source: "agent_tool" });
    if (workflow === "booking") {
      bookingToolSamples.push(result === "failed");
      while (bookingToolSamples.length > config.sampleWindowSize) bookingToolSamples.shift();
    }
    return Object.freeze({ action: "recorded", workflowType: workflow, outcome: result });
  }

  function recordEvaluatorResult(value) {
    if (!enabled) return noOpResult();
    const result = validateAgentEvaluationResult(value);
    recordCounter("evaluator.runs", 1, { source: "agent_evaluator" });
    if (result.status === "failed") recordCounter("evaluator.failures", 1, { source: "agent_evaluator" });
    if (result.status === "unavailable") recordCounter("evaluator.unavailable", 1, { source: "agent_evaluator" });
    if (result.status === "failed" && result.severity === "critical") recordCounter("evaluator.critical_failures", 1, { source: "agent_evaluator" });
    if (result.evaluatorId === "privacy.no_pii_in_trace" && result.status === "failed") recordPiiRedactionFailure();
    return Object.freeze({ action: "recorded", status: result.status, severity: result.severity });
  }

  function recordPiiRedactionFailure() {
    if (!enabled) return noOpResult();
    recordCounter("evaluator.pii_redaction_failures", 1, { source: "privacy_boundary" });
    return Object.freeze({ action: "recorded", metric: "evaluator.pii_redaction_failures" });
  }

  function recordTelegramNotification({ outcome = "unknown", delayMs = null, pending = null } = {}) {
    if (!enabled) return noOpResult();
    const normalized = String(outcome).trim().toLowerCase();
    if (!SAFE_OUTCOMES.has(normalized)) throw new TypeError("The Telegram monitoring event is invalid.");
    if (normalized === "failed") recordCounter("telegram.notification_failures", 1, { source: "telegram_event" });
    if (delayMs !== null) observeDuration("telegram.notification_delay_ms", delayMs, { source: "telegram_event" });
    if (pending !== null) setGauge("telegram.notification_pending", pending, { source: "telegram_event" });
    return Object.freeze({ action: "recorded", outcome: normalized });
  }

  function recordBookingDuplicatePrevention(count = 1) {
    if (!enabled) return noOpResult();
    return recordCounter("booking.duplicate_prevention", count, { source: "booking_guard" });
  }

  function recordBudgetResult(result) {
    if (!enabled) return noOpResult();
    const parsed = validateBudgetResult(result);
    if (parsed.status === "exceeded") {
      recordCounter(parsed.budgetType === "latency" ? "budget.latency_breaches" : "budget.cost_breaches", 1, { source: "budget_evaluator" });
    } else if (parsed.status === "unavailable") {
      recordCounter("budget.evidence_unavailable", 1, { source: "budget_evaluator" });
    }
    return Object.freeze({ action: "recorded", budgetType: parsed.budgetType, status: parsed.status });
  }

  function recordBudgetObservation({ budgetType, scope, observation, result } = {}) {
    if (!enabled) return noOpResult();
    const parsed = validateBudgetResult(result);
    if (budgetType === "latency" && observation?.evidenceStatus === "authoritative" && typeof observation.durationMs === "number") {
      const metric = {
        local_run: "agent.local_run_latency_ms",
        customer_response: "agent.customer_response_latency_ms",
        outbox_delivery: "outbox.delivery_latency_ms",
        agent_run: "agent.latency_ms",
      }[scope];
      if (metric) observeDuration(metric, observation.durationMs, { source: "budget_observation" });
    }
    if (budgetType === "cost" && observation?.source === "provider_usage" && !["invalid", "not_applicable"].includes(observation?.evidenceStatus)) {
      for (const [field, metric] of [
        ["inputTokens", "agent.model_input_tokens"],
        ["outputTokens", "agent.model_output_tokens"],
        ["totalTokens", "agent.model_total_tokens"],
      ]) {
        if (Number.isInteger(observation[field]) && observation[field] >= 0) recordCounter(metric, observation[field], { source: "budget_observation" });
      }
    }
    recordBudgetResult(parsed);
    return Object.freeze({ action: "recorded", budgetType: parsed.budgetType, status: parsed.status });
  }

  function recordLangSmithStats({ stats = {}, health = null } = {}) {
    if (!enabled) return noOpResult();
    langsmithState.status = normalizeStatus(health || stats);
    langsmithState.stats = {
      queued: integer(stats.queued),
      exported: integer(stats.exported),
      sampledOut: integer(stats.sampledOut),
      failed: integer(stats.failed),
      timedOut: integer(stats.timedOut),
      privacyRejections: integer(stats.privacyRejections),
      queueDepth: integer(stats.queueDepth ?? stats.inFlight),
    };
    for (const [key, metric] of [
      ["queued", "langsmith.queued"],
      ["exported", "langsmith.exported"],
      ["sampledOut", "langsmith.sampled_out"],
      ["failed", "langsmith.failed"],
      ["timedOut", "langsmith.timed_out"],
      ["privacyRejections", "langsmith.privacy_rejections"],
      ["queueDepth", "langsmith.queue_depth"],
    ]) setGauge(metric, langsmithState.stats[key], { source: "langsmith_health" });
    if (["degraded", "unhealthy"].includes(langsmithState.status)) setGauge("langsmith.provider_outage", 1, { source: "langsmith_health" });
    return Object.freeze({ action: "observed", status: langsmithState.status });
  }

  function observeRuntimeHealth({ queue, dispatcher, conversationProcessing, escalationTimePolicy, telegram, langsmithTracing, turnAssembly, mediaProcessing, tracingStats } = {}) {
    if (!enabled) return noOpResult();
    const sources = [
      ["queue", queue],
      ["outbox", dispatcher],
      ["agent", conversationProcessing],
      ["escalation", escalationTimePolicy],
      ["telegram", telegram],
      ["langsmith", langsmithTracing],
      ["agent", turnAssembly],
      ["agent", mediaProcessing],
    ];
    const seen = new Set();
    for (const [component, health] of sources) {
      if (!health || seen.has(component)) continue;
      seen.add(component);
      observeComponent(component, health);
    }
    if (langsmithTracing || tracingStats) recordLangSmithStats({ stats: tracingStats || {}, health: langsmithTracing });
    const evaluated = evaluate();
    return Object.freeze({ action: "observed", activeAlertCount: evaluated.activeAlertCount });
  }

  function metricAggregate(name) {
    return [...metrics.values()].filter((metric) => metric.name === name).reduce((sum, metric) => sum + metric.value, 0);
  }

  function makeCondition(ruleId, { severity, component, reasonCode, metricName = null, observedValue = null, threshold = null, status = "active" }) {
    return { ruleId, severity, component, reasonCode, metricName, observedValue, threshold, status };
  }

  function conditions(now) {
    const threshold = config.alertThresholds;
    const output = [];
    if (whatsappState.unavailableSince && now.getTime() - new Date(whatsappState.unavailableSince).getTime() >= threshold.whatsappOutageAfterMs) {
      output.push(makeCondition("whatsapp_outage", { severity: "critical", component: "whatsapp", reasonCode: "WHATSAPP_OUTAGE_DURATION_EXCEEDED", observedValue: now.getTime() - new Date(whatsappState.unavailableSince).getTime(), threshold: threshold.whatsappOutageAfterMs }));
    }
    const pending = metricAggregate("outbox.pending");
    const oldestAge = metricAggregate("outbox.oldest_age_seconds");
    if (pending >= threshold.outboxPendingThreshold || oldestAge >= threshold.outboxOldestAgeSeconds) {
      output.push(makeCondition("outbox_backlog", { severity: "warning", component: "outbox", reasonCode: "OUTBOX_BACKLOG_THRESHOLD_EXCEEDED", metricName: pending >= threshold.outboxPendingThreshold ? "outbox.pending" : "outbox.oldest_age_seconds", observedValue: pending >= threshold.outboxPendingThreshold ? pending : oldestAge, threshold: pending >= threshold.outboxPendingThreshold ? threshold.outboxPendingThreshold : threshold.outboxOldestAgeSeconds }));
    }
    const bookingSamples = bookingToolSamples.length;
    const bookingErrors = bookingToolSamples.filter(Boolean).length;
    const bookingRate = bookingSamples ? bookingErrors / bookingSamples : 0;
    if (bookingSamples >= threshold.bookingToolMinSamples && bookingRate > threshold.bookingToolErrorRate) {
      output.push(makeCondition("booking_tool_error_rate", { severity: "critical", component: "agent", reasonCode: "BOOKING_TOOL_ERROR_RATE_EXCEEDED", metricName: "agent.tool_errors", observedValue: bookingRate, threshold: threshold.bookingToolErrorRate }));
    }
    const criticalFailures = metricAggregate("evaluator.critical_failures");
    if (criticalFailures >= threshold.criticalEvaluatorFailureThreshold) {
      output.push(makeCondition("critical_evaluator_failure", { severity: "critical", component: "evaluator", reasonCode: "CRITICAL_EVALUATOR_FAILURE", metricName: "evaluator.critical_failures", observedValue: criticalFailures, threshold: threshold.criticalEvaluatorFailureThreshold }));
    }
    const piiFailures = metricAggregate("evaluator.pii_redaction_failures");
    if (piiFailures > 0) {
      output.push(makeCondition("pii_redaction_failure", { severity: "critical", component: "evaluator", reasonCode: "PII_REDACTION_FAILURE", metricName: "evaluator.pii_redaction_failures", observedValue: piiFailures, threshold: 1 }));
    }
    const telegramFailures = metricAggregate("telegram.notification_failures");
    const telegramDelay = metricAggregate("telegram.notification_delay_ms");
    if (telegramFailures >= threshold.telegramNotificationFailureThreshold) {
      output.push(makeCondition("telegram_notification_failure", { severity: "warning", component: "telegram", reasonCode: "TELEGRAM_NOTIFICATION_FAILURE", metricName: "telegram.notification_failures", observedValue: telegramFailures, threshold: threshold.telegramNotificationFailureThreshold }));
    } else if (telegramDelay >= threshold.telegramNotificationDelayMs) {
      output.push(makeCondition("telegram_notification_delay", { severity: "warning", component: "telegram", reasonCode: "TELEGRAM_NOTIFICATION_DELAY_EXCEEDED", metricName: "telegram.notification_delay_ms", observedValue: telegramDelay, threshold: threshold.telegramNotificationDelayMs }));
    }
    const duplicatePrevention = metricAggregate("booking.duplicate_prevention");
    if (duplicatePrevention >= threshold.duplicateBookingThreshold) {
      output.push(makeCondition("duplicate_booking_prevention_surge", { severity: "warning", component: "agent", reasonCode: "DUPLICATE_BOOKING_PREVENTION_SURGE", metricName: "booking.duplicate_prevention", observedValue: duplicatePrevention, threshold: threshold.duplicateBookingThreshold }));
    }
    if (langsmithState.status === "disabled" || langsmithState.status === "unknown" || langsmithState.status === null) {
      if (langsmithState.status !== null) output.push(makeCondition("langsmith_degraded", { severity: "info", component: "langsmith", reasonCode: "LANGSMITH_UNCONFIGURED", status: "unconfigured" }));
    } else if (["degraded", "unhealthy"].includes(langsmithState.status)) {
      output.push(makeCondition("langsmith_degraded", { severity: "warning", component: "langsmith", reasonCode: "LANGSMITH_DEGRADED" }));
    }
    return output;
  }

  function sinkDeliveryStatus() {
    if (!enabled || config.sink === "disabled") return "disabled";
    if (sink?.configured !== true || typeof sink.emit !== "function") return "unconfigured";
    return "accepted";
  }

  function emitEvent(condition, now, previous, statusOverride = null) {
    const dedupeKey = `${condition.ruleId}:${condition.component}:${config.environment || "unknown"}`;
    let deliveryStatus = sinkDeliveryStatus();
    const event = validateOnlineAlertEvent({
      contractVersion: ONLINE_ALERT_EVENT_VERSION,
      alertId: dedupeKey,
      ruleId: condition.ruleId,
      severity: condition.severity,
      status: statusOverride || condition.status || "active",
      component: condition.component,
      environment: config.environment || "unknown",
      dedupeKey,
      reasonCode: condition.reasonCode,
      metricName: condition.metricName,
      observedValue: condition.observedValue,
      threshold: condition.threshold,
      firstSeenAt: previous?.firstSeenAt || now.toISOString(),
      lastSeenAt: now.toISOString(),
      resolvedAt: statusOverride === "resolved" ? now.toISOString() : null,
      deliveryStatus,
    });
    if (sinkDeliveryStatus() === "accepted") {
      try {
        const returned = sink.emit(event);
        if (returned && typeof returned.then === "function") void returned.catch(() => undefined);
      } catch {
        deliveryStatus = "failed";
        lastFailureCategory = "alert_sink_failed";
        const failed = validateOnlineAlertEvent({ ...event, deliveryStatus });
        alertHistory.push(failed);
        log("warn", "online_alert_sink_failed", { ruleId: failed.ruleId, component: failed.component });
        return failed;
      }
    }
    if (events.length >= config.maxEventHistory) {
      events.shift();
      droppedEventCount += 1;
    }
    events.push(event);
    lastEventAt = event.lastSeenAt;
    alertHistory.push(event);
    while (alertHistory.length > config.maxAlertHistory) alertHistory.shift();
    log(event.status === "resolved" ? "info" : "warn", "online_alert_event", {
      ruleId: event.ruleId,
      component: event.component,
      severity: event.severity,
      status: event.status,
      deliveryStatus: event.deliveryStatus,
    });
    return event;
  }

  function evaluate(value = undefined) {
    if (!enabled) return Object.freeze({ activeAlertCount: 0, events: [] });
    const now = nowDate(clock, value);
    const seen = new Set();
    for (const condition of conditions(now)) {
      seen.add(condition.ruleId);
      const previous = alerts.get(condition.ruleId);
      if (previous && previous.status === (condition.status || "active")) {
        previous.lastSeenAt = now.toISOString();
        previous.observedValue = condition.observedValue;
        previous.threshold = condition.threshold;
        continue;
      }
      const activeAlertCount = [...alerts.values()].filter((alert) => alert.status === "active").length;
      if (previous?.status === "suppressed" && activeAlertCount >= config.maxActiveAlerts && condition.status !== "unconfigured") {
        previous.lastSeenAt = now.toISOString();
        continue;
      }
      if (!previous && activeAlertCount >= config.maxActiveAlerts && condition.status !== "unconfigured") {
        const suppressed = emitEvent(condition, now, null, "suppressed");
        alerts.set(condition.ruleId, {
          ...condition,
          status: suppressed.status,
          firstSeenAt: suppressed.firstSeenAt,
          lastSeenAt: suppressed.lastSeenAt,
          observedValue: suppressed.observedValue,
          threshold: suppressed.threshold,
        });
        continue;
      }
      const event = emitEvent(condition, now, previous, condition.status || "active");
      alerts.set(condition.ruleId, {
        ...condition,
        status: event.status,
        firstSeenAt: event.firstSeenAt,
        lastSeenAt: event.lastSeenAt,
        observedValue: event.observedValue,
        threshold: event.threshold,
      });
    }
    for (const [ruleId, previous] of alerts) {
      if (seen.has(ruleId)) continue;
      emitEvent({ ...previous, status: "resolved" }, now, previous, "resolved");
      alerts.delete(ruleId);
    }
    return Object.freeze({
      activeAlertCount: [...alerts.values()].filter((alert) => alert.status === "active").length,
      events: events.slice(-config.maxEventHistory),
    });
  }

  function snapshot(value = undefined) {
    const observedAt = iso(clock, value);
    const metricList = [...metrics.values()].map((state) => onlineMonitoringMetricSchema.parse({
      name: state.name,
      type: state.type,
      unit: state.unit,
      value: state.value,
      sampleCount: state.sampleCount,
      aggregation: state.aggregation,
      labels: state.labels,
      source: state.source,
    })).sort((left, right) => `${left.name}:${JSON.stringify(left.labels)}`.localeCompare(`${right.name}:${JSON.stringify(right.labels)}`));
    const activeAlerts = [...alerts.values()]
      .filter((alert) => ["active", "unconfigured"].includes(alert.status))
      .map((alert) => emitSafeAlert(alert, observedAt));
    const activeCritical = activeAlerts.some((alert) => alert.status === "active" && alert.severity === "critical");
    const activeWarning = activeAlerts.some((alert) => alert.status === "active" && alert.severity === "warning");
    const status = !enabled ? "disabled" : activeCritical ? "unhealthy" : activeWarning || lastFailureCategory ? "degraded" : running ? "healthy" : "unknown";
    return validateOnlineMonitoringSnapshot({
      contractVersion: ONLINE_MONITORING_SNAPSHOT_VERSION,
      observedAt,
      environment: config.environment || "unknown",
      releaseVersion: releaseVersion || null,
      status,
      metrics: metricList.slice(0, config.maxMetrics),
      components: [...components.values()].sort((left, right) => left.component.localeCompare(right.component)),
      activeAlerts,
      sink: { mode: config.sink, status: config.sink === "disabled" ? "disabled" : sink?.configured === true ? "ready" : "unconfigured" },
      metricCount: metricList.length,
      activeAlertCount: activeAlerts.filter((alert) => alert.status === "active").length,
      eventCount: events.length,
      droppedEventCount: droppedEventCount + droppedMetricCount,
      lastEventAt,
    });
  }

  function emitSafeAlert(alert, observedAt) {
    return validateOnlineAlertEvent({
      contractVersion: ONLINE_ALERT_EVENT_VERSION,
      alertId: `${alert.ruleId}:${alert.component}:${config.environment || "unknown"}`,
      ruleId: alert.ruleId,
      severity: alert.severity,
      status: alert.status,
      component: alert.component,
      environment: config.environment || "unknown",
      dedupeKey: `${alert.ruleId}:${alert.component}:${config.environment || "unknown"}`,
      reasonCode: alert.reasonCode,
      metricName: alert.metricName || null,
      observedValue: alert.observedValue ?? null,
      threshold: alert.threshold ?? null,
      firstSeenAt: alert.firstSeenAt || observedAt,
      lastSeenAt: alert.lastSeenAt || observedAt,
      resolvedAt: null,
      deliveryStatus: sinkDeliveryStatus(),
    });
  }

  async function start() {
    if (!enabled) return false;
    if (closed) throw new Error("The online monitoring service is closed.");
    if (running) return true;
    running = true;
    return true;
  }

  async function close() {
    if (closed) return;
    closed = true;
    running = false;
  }

  const api = {
    enabled,
    contractVersion: ONLINE_MONITORING_SNAPSHOT_VERSION,
    alertContractVersion: ONLINE_ALERT_EVENT_VERSION,
    start,
    close,
    recordCounter,
    setGauge,
    observeDuration,
    observeComponent,
    recordWhatsAppObservation,
    recordAgentRun,
    recordToolOutcome,
    recordEvaluatorResult,
    recordPiiRedactionFailure,
    recordTelegramNotification,
    recordBookingDuplicatePrevention,
    recordBudgetResult,
    recordBudgetObservation,
    recordLangSmithStats,
    observeRuntimeHealth,
    evaluate,
    snapshot,
    getRecentEvents: () => deepFreeze(events.slice()),
    getAlertHistory: () => deepFreeze(alertHistory.slice()),
    health: async () => ({
      status: !enabled ? "disabled" : running && !lastFailureCategory ? "healthy" : running ? "degraded" : "unknown",
      enabled,
      running,
      contractVersion: ONLINE_MONITORING_SNAPSHOT_VERSION,
      sink: { mode: config.sink, status: config.sink === "disabled" ? "disabled" : sink?.configured === true ? "ready" : "unconfigured" },
      metrics: {
        metricCount: metrics.size,
        activeAlertCount: [...alerts.values()].filter((alert) => alert.status === "active").length,
        eventCount: events.length,
        droppedEventCount: droppedEventCount + droppedMetricCount,
        lastObservationAt,
        lastEventAt,
      },
      lastFailureCategory,
    }),
  };
  return Object.freeze(api);
}
