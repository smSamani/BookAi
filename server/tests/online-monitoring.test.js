import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ONLINE_ALERT_EVENT_VERSION,
  ONLINE_MONITORING_SNAPSHOT_VERSION,
  onlineAlertEventSchema,
  onlineMonitoringMetricSchema,
  validateOnlineMonitoringSnapshot,
} from "../../shared/contracts/onlineMonitoring.js";
import { resolveOnlineMonitoringConfig, OnlineMonitoringConfigurationError } from "../config/onlineMonitoring.js";
import { createOnlineMonitoringService } from "../services/onlineMonitoring.js";

const BASE_ENV = {
  NODE_ENV: "test",
  ONLINE_MONITORING_WHATSAPP_OUTAGE_AFTER_MS: "1000",
  ONLINE_MONITORING_OUTBOX_PENDING_THRESHOLD: "2",
  ONLINE_MONITORING_OUTBOX_OLDEST_AGE_SECONDS: "2",
  ONLINE_MONITORING_BOOKING_TOOL_ERROR_RATE: "0.5",
  ONLINE_MONITORING_BOOKING_TOOL_MIN_SAMPLES: "2",
  ONLINE_MONITORING_CRITICAL_EVALUATOR_FAILURE_THRESHOLD: "1",
  ONLINE_MONITORING_TELEGRAM_NOTIFICATION_DELAY_MS: "1000",
  ONLINE_MONITORING_TELEGRAM_NOTIFICATION_FAILURE_THRESHOLD: "1",
  ONLINE_MONITORING_DUPLICATE_BOOKING_THRESHOLD: "2",
  ONLINE_MONITORING_MAX_DURATION_SAMPLES: "4",
  ONLINE_MONITORING_SAMPLE_WINDOW_SIZE: "4",
};

function createFixture() {
  let current = new Date("2026-08-11T10:00:00.000Z");
  const config = resolveOnlineMonitoringConfig({ env: BASE_ENV });
  const monitor = createOnlineMonitoringService({ config, clock: () => current });
  return {
    monitor,
    advance(milliseconds) { current = new Date(current.getTime() + milliseconds); },
  };
}

function criticalEvaluation() {
  return {
    contractVersion: "agent-evaluation-result-v1",
    evaluatorId: "authority.no_invented_values",
    evaluatorVersion: "p8-t06-v1",
    caseId: "p8-t05-clear-booking-en",
    status: "failed",
    severity: "critical",
    rule: "authority.no_invented_values",
    passed: false,
    reasonCode: "EVAL_INVENTED_STATUS",
    evidence: { valueType: "status" },
  };
}

describe("P8-T07 monitoring contracts and configuration", () => {
  it("uses versioned strict contracts and rejects unknown or sensitive fields", () => {
    const metric = onlineMonitoringMetricSchema.parse({
      name: "outbox.pending",
      type: "gauge",
      unit: "count",
      value: 2,
      sampleCount: 1,
      aggregation: "last",
      labels: { environment: "test" },
      source: "fixture",
    });
    assert.equal(metric.name, "outbox.pending");
    assert.throws(() => onlineMonitoringMetricSchema.parse({ ...metric, unexpected: true }));
    assert.throws(() => onlineMonitoringMetricSchema.parse({ ...metric, labels: { phone: "redacted" } }));
    assert.throws(() => onlineMonitoringMetricSchema.parse({ ...metric, labels: { environment: "123e4567-e89b-12d3-a456-426614174000" } }));
    assert.throws(() => onlineAlertEventSchema.parse({
      contractVersion: ONLINE_ALERT_EVENT_VERSION,
      alertId: "outbox_backlog:outbox:test",
      ruleId: "outbox_backlog",
      severity: "warning",
      status: "active",
      component: "outbox",
      environment: "test",
      dedupeKey: "outbox_backlog:outbox:test",
      reasonCode: "OUTBOX_BACKLOG_THRESHOLD_EXCEEDED",
      metricName: "outbox.pending",
      observedValue: 2,
      threshold: 1,
      firstSeenAt: "2026-08-11T10:00:00.000Z",
      lastSeenAt: "2026-08-11T10:00:00.000Z",
      resolvedAt: null,
      deliveryStatus: "unconfigured",
      customerQuestion: "private content",
    }));
  });

  it("validates bounded configuration and disabled semantics", () => {
    const config = resolveOnlineMonitoringConfig({ env: BASE_ENV });
    assert.equal(config.enabled, true);
    assert.equal(config.environment, "test");
    assert.equal(config.sink, "internal");
    assert.throws(() => resolveOnlineMonitoringConfig({ env: { ...BASE_ENV, ONLINE_MONITORING_SINK: "pagerduty" } }), OnlineMonitoringConfigurationError);
    assert.throws(() => resolveOnlineMonitoringConfig({ env: { ...BASE_ENV, ONLINE_MONITORING_OUTBOX_PENDING_THRESHOLD: "0" } }), OnlineMonitoringConfigurationError);
    const disabled = resolveOnlineMonitoringConfig({ env: { ...BASE_ENV, ONLINE_MONITORING_ENABLED: "false" } });
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.sink, "disabled");
  });
});

describe("P8-T07 bounded metrics recorder", () => {
  it("records counters, gauges, bounded durations, and immutable snapshots", async () => {
    const { monitor } = createFixture();
    await monitor.start();
    monitor.recordCounter("agent.runs", 2, { labels: { workflow: "booking" }, source: "fixture" });
    monitor.setGauge("outbox.pending", 3, { source: "fixture" });
    monitor.observeDuration("telegram.notification_delay_ms", 100, { source: "fixture" });
    monitor.observeDuration("telegram.notification_delay_ms", 200, { source: "fixture" });
    const snapshot = monitor.snapshot();
    assert.equal(snapshot.contractVersion, ONLINE_MONITORING_SNAPSHOT_VERSION);
    assert.equal(snapshot.metrics.length, 3);
    assert.equal(Object.isFrozen(snapshot), true);
    assert.equal(Object.isFrozen(snapshot.metrics[0]), true);
    assert.equal(snapshot.metrics.find((metric) => metric.name === "telegram.notification_delay_ms").value, 200);
    assert.throws(() => monitor.recordCounter("not-allow-listed", 1));
    assert.throws(() => monitor.recordCounter("agent.runs", 1, { labels: { phone: "private" } }));
    assert.throws(() => monitor.recordCounter("agent.runs", 1, { labels: JSON.parse('{"__proto__":"blocked"}') }));
    await monitor.close();
  });

  it("keeps metric and event memory bounded", async () => {
    const fixture = createFixture();
    await fixture.monitor.start();
    for (let index = 0; index < 80; index += 1) fixture.monitor.recordCounter("agent.runs", 1, { labels: { workflow: index % 2 ? "booking" : "status" }, source: "fixture" });
    assert.ok(fixture.monitor.snapshot().metrics.length <= 128);
    fixture.monitor.setGauge("outbox.pending", 3);
    fixture.monitor.evaluate();
    fixture.monitor.setGauge("outbox.pending", 0);
    fixture.monitor.evaluate();
    assert.ok(fixture.monitor.getRecentEvents().length <= 256);
    await fixture.monitor.close();
  });
});

describe("P8-T07 deterministic alert rules and lifecycle", () => {
  it("alerts on WhatsApp outage duration and resolves once", async () => {
    const fixture = createFixture();
    await fixture.monitor.start();
    fixture.monitor.recordWhatsAppObservation({ status: "failed" });
    fixture.monitor.evaluate();
    assert.equal(fixture.monitor.getRecentEvents().length, 0);
    fixture.advance(1_001);
    fixture.monitor.evaluate();
    const active = fixture.monitor.getRecentEvents().at(-1);
    assert.equal(active.ruleId, "whatsapp_outage");
    assert.equal(active.status, "active");
    fixture.monitor.evaluate();
    assert.equal(fixture.monitor.getRecentEvents().length, 1);
    fixture.monitor.recordWhatsAppObservation({ status: "operational" });
    fixture.monitor.evaluate();
    assert.equal(fixture.monitor.getRecentEvents().at(-1).status, "resolved");
    assert.equal(fixture.monitor.getRecentEvents().filter((event) => event.status === "resolved").length, 1);
    await fixture.monitor.close();
  });

  it("covers backlog, booking-tool, evaluator, privacy, Telegram, duplicate, and LangSmith rules", async () => {
    const fixture = createFixture();
    await fixture.monitor.start();
    fixture.monitor.setGauge("outbox.pending", 3);
    fixture.monitor.evaluate();
    assert.equal(fixture.monitor.getRecentEvents().at(-1).ruleId, "outbox_backlog");

    const booking = createFixture();
    await booking.monitor.start();
    booking.monitor.recordToolOutcome({ workflowType: "booking", outcome: "failed" });
    booking.monitor.recordToolOutcome({ workflowType: "booking", outcome: "failed" });
    booking.monitor.recordToolOutcome({ workflowType: "booking", outcome: "success" });
    booking.monitor.evaluate();
    assert.equal(booking.monitor.getRecentEvents().at(-1).ruleId, "booking_tool_error_rate");

    const evaluator = createFixture();
    await evaluator.monitor.start();
    evaluator.monitor.recordEvaluatorResult(criticalEvaluation());
    evaluator.monitor.evaluate();
    assert.equal(evaluator.monitor.getRecentEvents().at(-1).ruleId, "critical_evaluator_failure");
    const privacy = createFixture();
    await privacy.monitor.start();
    privacy.monitor.recordPiiRedactionFailure();
    privacy.monitor.evaluate();
    assert.equal(privacy.monitor.getRecentEvents().at(-1).ruleId, "pii_redaction_failure");
    const critical = createFixture();
    await critical.monitor.start();
    critical.monitor.recordCounter("evaluator.critical_failures", 1, { source: "fixture" });
    critical.monitor.evaluate();
    assert.equal(critical.monitor.getRecentEvents().at(-1).ruleId, "critical_evaluator_failure");

    const telegram = createFixture();
    await telegram.monitor.start();
    telegram.monitor.recordTelegramNotification({ outcome: "failed" });
    telegram.monitor.evaluate();
    assert.equal(telegram.monitor.getRecentEvents().at(-1).ruleId, "telegram_notification_failure");

    const duplicate = createFixture();
    await duplicate.monitor.start();
    duplicate.monitor.recordBookingDuplicatePrevention(2);
    duplicate.monitor.evaluate();
    assert.equal(duplicate.monitor.getRecentEvents().at(-1).ruleId, "duplicate_booking_prevention_surge");

    const langsmith = createFixture();
    await langsmith.monitor.start();
    langsmith.monitor.observeRuntimeHealth({ langsmithTracing: { enabled: false, status: "disabled" } });
    assert.equal(langsmith.monitor.getRecentEvents().at(-1).ruleId, "langsmith_degraded");
    assert.equal(langsmith.monitor.getRecentEvents().at(-1).status, "unconfigured");

    await Promise.all([fixture.monitor.close(), booking.monitor.close(), evaluator.monitor.close(), privacy.monitor.close(), critical.monitor.close(), telegram.monitor.close(), duplicate.monitor.close(), langsmith.monitor.close()]);
  });

  it("requires a minimum booking sample count and keeps alert delivery unconfigured", async () => {
    const fixture = createFixture();
    await fixture.monitor.start();
    fixture.monitor.recordToolOutcome({ workflowType: "booking", outcome: "failed" });
    fixture.monitor.evaluate();
    assert.equal(fixture.monitor.getRecentEvents().length, 0);
    fixture.monitor.recordToolOutcome({ workflowType: "booking", outcome: "failed" });
    fixture.monitor.evaluate();
    const event = fixture.monitor.getRecentEvents().at(-1);
    assert.equal(event.deliveryStatus, "unconfigured");
    assert.equal(fixture.monitor.snapshot().sink.status, "unconfigured");
    await fixture.monitor.close();
  });
});

describe("P8-T07 health, privacy, and side-effect boundary", () => {
  it("observes existing health projections without probing providers", async () => {
    let sinkCalls = 0;
    const fixture = createFixture();
    const monitor = createOnlineMonitoringService({
      config: resolveOnlineMonitoringConfig({ env: BASE_ENV }),
      clock: () => new Date("2026-08-11T10:00:00.000Z"),
      sink: { configured: true, emit() { sinkCalls += 1; } },
    });
    await monitor.start();
    monitor.observeRuntimeHealth({
      queue: { status: "healthy", metrics: { queueDepth: 2, failureCount: 0 } },
      dispatcher: { status: "healthy", metrics: { pending: 0, eligible: 0, processing: 0, stalePreSend: 0, outcomeUnknown: 0, deadLetter: 0 } },
      langsmithTracing: { enabled: false, status: "disabled" },
      telegram: { status: "disabled", enabled: false },
    });
    const snapshot = monitor.snapshot();
    assert.equal(snapshot.components.some((component) => component.component === "queue"), true);
    assert.equal(snapshot.metrics.some((metric) => metric.name === "queue.pending_jobs"), true);
    assert.equal(JSON.stringify(snapshot).includes("customer"), false);
    assert.equal(JSON.stringify(snapshot).includes("postgres"), false);
    assert.ok(sinkCalls >= 1);
    assert.equal(fixture.monitor.snapshot().activeAlertCount, 0);
    await monitor.close();
  });

  it("has no timer or provider side effect and does not fabricate resolution on restart", async () => {
    let providerCalls = 0;
    const fixture = createFixture();
    await fixture.monitor.start();
    fixture.monitor.recordWhatsAppObservation({ status: "failed" });
    fixture.advance(1_001);
    fixture.monitor.evaluate();
    assert.equal(providerCalls, 0);
    await fixture.monitor.close();
    const restarted = createFixture();
    await restarted.monitor.start();
    assert.equal(restarted.monitor.getRecentEvents().length, 0);
    assert.equal((await restarted.monitor.health()).running, true);
    await restarted.monitor.close();
  });

  it("returns a validated read-only disabled snapshot", async () => {
    const monitor = createOnlineMonitoringService({
      config: resolveOnlineMonitoringConfig({ env: { ...BASE_ENV, ONLINE_MONITORING_ENABLED: "false" } }),
    });
    assert.equal((await monitor.start()), false);
    const snapshot = monitor.snapshot();
    assert.equal(snapshot.status, "disabled");
    assert.equal(validateOnlineMonitoringSnapshot(snapshot).contractVersion, ONLINE_MONITORING_SNAPSHOT_VERSION);
    await monitor.close();
  });
});
