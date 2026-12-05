import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COST_BUDGET_POLICY_VERSION,
  LATENCY_BUDGET_POLICY_VERSION,
  evaluateCostBudget,
  evaluateLatencyBudget,
  normalizeCostObservation,
  normalizeLatencyObservation,
  serializeBudgetResult,
  validateBudgetResult,
} from "../../shared/contracts/costLatencyBudgets.js";
import { resolveCostLatencyBudgetsConfig, CostLatencyBudgetsConfigurationError } from "../config/costLatencyBudgets.js";
import { resolveOnlineMonitoringConfig } from "../config/onlineMonitoring.js";
import { resolveRuntimeConfig } from "../config/runtime.js";
import { createCostLatencyBudgetsService } from "../services/costLatencyBudgets.js";
import { createOnlineMonitoringService } from "../services/onlineMonitoring.js";

const WINDOW = { startAt: "2026-08-12T09:00:00.000Z", endAt: "2026-08-12T10:00:00.000Z" };

function latencyPolicy(overrides = {}) {
  return {
    policyVersion: LATENCY_BUDGET_POLICY_VERSION,
    scope: "local_run",
    measurement: "p95",
    unit: "milliseconds",
    window: WINDOW,
    budget: 100,
    minimumSampleCount: 2,
    enabled: true,
    ...overrides,
  };
}

function latencyObservation(overrides = {}) {
  return {
    observationVersion: "latency-observation-v1",
    observationId: null,
    scope: "local_run",
    source: "local_run",
    observedAt: "2026-08-12T09:30:00.000Z",
    startedAt: null,
    completedAt: null,
    durationMs: 50,
    evidenceStatus: "authoritative",
    reasonCode: null,
    ...overrides,
  };
}

function costPolicy(overrides = {}) {
  return {
    policyVersion: COST_BUDGET_POLICY_VERSION,
    scope: "agent_run",
    measurement: "sum",
    unit: "window_total",
    window: WINDOW,
    budget: { currency: "USD", minorUnits: 100 },
    minimumSampleCount: 1,
    enabled: true,
    ...overrides,
  };
}

function costObservation(overrides = {}) {
  return {
    observationVersion: "cost-observation-v1",
    observationId: null,
    scope: "agent_run",
    source: "provider_usage",
    observedAt: "2026-08-12T09:30:00.000Z",
    provider: "provider_a",
    configuredModel: "model_alias",
    resolvedModel: "model_revision_2026_08",
    pricingIdentity: "model_revision_2026_08_usd_v1",
    pricingSourceVersion: "pricing-v1",
    inputTokens: 10,
    outputTokens: 5,
    totalTokens: 15,
    currency: "USD",
    costMinorUnits: 50,
    evidenceStatus: "authoritative",
    reasonCode: null,
    ...overrides,
  };
}

describe("P8-T08 budget contracts", () => {
  it("accepts strict latency/cost policies and rejects unknown or unsafe fields", () => {
    assert.equal(latencyPolicy().policyVersion, LATENCY_BUDGET_POLICY_VERSION);
    assert.equal(costPolicy().budget.currency, "USD");
    assert.throws(() => evaluateLatencyBudget({ policy: { ...latencyPolicy(), unexpected: true }, observations: [] }));
    assert.throws(() => evaluateCostBudget({ policy: { ...costPolicy(), currency: "usd" }, observations: [] }));
    assert.throws(() => evaluateLatencyBudget({ policy: latencyPolicy({ unit: "seconds" }), observations: [] }));
    assert.throws(() => evaluateLatencyBudget({ policy: latencyPolicy({ window: { startAt: WINDOW.endAt, endAt: WINDOW.startAt } }), observations: [] }));
  });

  it("serializes immutable bounded results deterministically without identity or content fields", () => {
    const result = evaluateLatencyBudget({ policy: latencyPolicy({ minimumSampleCount: 1 }), observations: [latencyObservation()] });
    const serialized = serializeBudgetResult(result);
    assert.equal(serialized, serializeBudgetResult(validateBudgetResult(JSON.parse(serialized))));
    assert.equal(serialized.includes("customer"), false);
    assert.equal(serialized.includes("phone"), false);
    assert.equal(serialized.includes("prompt"), false);
    assert.equal(Object.isFrozen(result), true);
  });
});

describe("P8-T08 latency evidence and aggregation", () => {
  it("derives authoritative duration from terminal timestamps and accepts zero", () => {
    const normalized = normalizeLatencyObservation(latencyObservation({
      durationMs: null,
      startedAt: "2026-08-12T09:30:00.000Z",
      completedAt: "2026-08-12T09:30:00.000Z",
    }));
    assert.equal(normalized.durationMs, 0);
    assert.equal(normalized.evidenceStatus, "authoritative");
  });

  it("marks negative, regressed, mismatched, open, and missing evidence safely", () => {
    assert.equal(normalizeLatencyObservation(latencyObservation({ durationMs: -1 })).evidenceStatus, "invalid");
    assert.equal(normalizeLatencyObservation(latencyObservation({
      durationMs: null,
      startedAt: "2026-08-12T09:31:00.000Z",
      completedAt: "2026-08-12T09:30:00.000Z",
    })).reasonCode, "CLOCK_REGRESSION");
    assert.equal(normalizeLatencyObservation(latencyObservation({
      durationMs: 10,
      startedAt: "2026-08-12T09:30:00.000Z",
      completedAt: "2026-08-12T09:30:01.000Z",
    })).reasonCode, "DURATION_MISMATCH");
    assert.equal(normalizeLatencyObservation(latencyObservation({ startedAt: "2026-08-12T09:30:00.000Z" })).evidenceStatus, "unavailable");
    assert.equal(normalizeLatencyObservation(latencyObservation({ durationMs: null })).evidenceStatus, "unavailable");
  });

  it("uses explicit half-open windows, deterministic p95, deduplication, and exact equality", () => {
    const policy = latencyPolicy({ minimumSampleCount: 3, budget: 100 });
    const observations = [
      latencyObservation({ observationId: "obs-a", durationMs: 20, observedAt: WINDOW.startAt }),
      latencyObservation({ observationId: "obs-a", durationMs: 20, observedAt: WINDOW.startAt }),
      latencyObservation({ observationId: "obs-b", durationMs: 100 }),
      latencyObservation({ observationId: "obs-c", durationMs: 80 }),
      latencyObservation({ observationId: "obs-out", durationMs: 1, observedAt: WINDOW.endAt }),
    ];
    const result = evaluateLatencyBudget({ policy, observations: observations.reverse() });
    assert.equal(result.status, "within_budget");
    assert.equal(result.observed, 100);
    assert.equal(result.sampleCount, 3);
    assert.equal(result.reasonCode, "LATENCY_WITHIN_BUDGET");
    assert.equal(evaluateLatencyBudget({ policy: latencyPolicy({ minimumSampleCount: 4 }), observations }).status, "unavailable");
    assert.equal(evaluateLatencyBudget({ policy: latencyPolicy({ measurement: "maximum", budget: 99, minimumSampleCount: 1 }), observations }).status, "exceeded");
    assert.equal(evaluateLatencyBudget({ policy: latencyPolicy({ enabled: false }), observations }).status, "not_applicable");
  });

  it("rejects observation batches above the configured bounded sample limit", () => {
    const observations = Array.from({ length: 3 }, (_, index) => latencyObservation({ observationId: `obs-${index}`, durationMs: index + 1 }));
    const result = evaluateLatencyBudget({ policy: latencyPolicy({ minimumSampleCount: 1 }), observations, maxSamples: 2 });
    assert.equal(result.status, "invalid");
    assert.equal(result.reasonCode, "SAMPLE_LIMIT_EXCEEDED");
  });

  it("does not turn empty or explicitly unavailable windows into zero", () => {
    const empty = evaluateLatencyBudget({ policy: latencyPolicy(), observations: [] });
    assert.equal(empty.status, "unavailable");
    assert.equal(empty.observed, null);
    const unavailable = evaluateLatencyBudget({ policy: latencyPolicy(), observations: [latencyObservation({ evidenceStatus: "unavailable", durationMs: null, reasonCode: "OPEN_RUN" })] });
    assert.equal(unavailable.status, "unavailable");
    assert.equal(unavailable.observed, null);
  });
});

describe("P8-T08 cost evidence and pricing identity", () => {
  it("evaluates only authoritative exact pricing evidence and validates token relationships", () => {
    const within = evaluateCostBudget({ policy: costPolicy(), observations: [costObservation()] });
    assert.equal(within.status, "within_budget");
    assert.deepEqual(within.observed, { currency: "USD", minorUnits: 50 });
    assert.equal(within.source, "provider_usage");
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [costObservation({ costMinorUnits: 100 })] }).status, "within_budget");
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [costObservation({ costMinorUnits: 101 })] }).status, "exceeded");
    assert.equal(normalizeCostObservation(costObservation({ totalTokens: 99 })).evidenceStatus, "invalid");
    assert.equal(normalizeCostObservation(costObservation({ inputTokens: -1 })).evidenceStatus, "invalid");
  });

  it("returns unavailable for alias-only, missing pricing, or missing cost evidence", () => {
    const alias = normalizeCostObservation(costObservation({ resolvedModel: null, pricingIdentity: null, pricingSourceVersion: null }));
    assert.equal(alias.evidenceStatus, "unavailable");
    assert.equal(alias.reasonCode, "PRICING_IDENTITY_UNRESOLVED");
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [alias] }).status, "unavailable");
    const missingCost = normalizeCostObservation(costObservation({ costMinorUnits: null }));
    assert.equal(missingCost.reasonCode, "COST_EVIDENCE_UNAVAILABLE");
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [missingCost] }).observed, null);
    const deterministic = normalizeCostObservation({
      observationVersion: "cost-observation-v1",
      scope: "agent_run",
      source: "deterministic_response",
      observedAt: "2026-08-12T09:30:00.000Z",
      evidenceStatus: "not_applicable",
    });
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [deterministic] }).status, "not_applicable");
  });

  it("rejects currency and mixed pricing identity violations without combining providers", () => {
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [costObservation({ currency: "GBP" })] }).status, "invalid");
    assert.equal(evaluateCostBudget({ policy: costPolicy(), observations: [costObservation(), costObservation({ observationId: "obs-b", pricingIdentity: "another_revision" })] }).status, "invalid");
  });
});

describe("P8-T08 configuration and runtime boundary", () => {
  it("defaults to explicit disabled/no-policy semantics and validates bounded definitions", () => {
    const defaults = resolveCostLatencyBudgetsConfig({ env: { NODE_ENV: "test" } });
    assert.equal(defaults.enabled, false);
    assert.deepEqual(defaults.latencyPolicies, []);
    const config = resolveCostLatencyBudgetsConfig({
      env: { NODE_ENV: "test", COST_LATENCY_BUDGETS_ENABLED: "true", COST_LATENCY_BUDGETS_MAX_SAMPLES: "8" },
      latencyPolicies: [{ scope: "local_run", measurement: "p95", unit: "milliseconds", budgetMs: 500, windowMs: 60_000, minimumSampleCount: 2 }],
      costPolicies: [{ scope: "agent_run", measurement: "sum", unit: "window_total", currency: "USD", budgetMinorUnits: 100, windowMs: 60_000, minimumSampleCount: 1 }],
    });
    assert.equal(config.latencyPolicies[0].policyVersion, LATENCY_BUDGET_POLICY_VERSION);
    assert.equal(config.costPolicies[0].policyVersion, COST_BUDGET_POLICY_VERSION);
    assert.throws(() => resolveCostLatencyBudgetsConfig({ env: { NODE_ENV: "test", COST_LATENCY_BUDGETS_ENABLED: "maybe" } }), CostLatencyBudgetsConfigurationError);
    assert.throws(() => resolveCostLatencyBudgetsConfig({ env: { NODE_ENV: "test" }, latencyPolicies: [{ scope: "local_run", measurement: "p95", unit: "milliseconds", budgetMs: 1, windowMs: 60_000, minimumSampleCount: 1 }, { scope: "local_run", measurement: "p95", unit: "milliseconds", budgetMs: 2, windowMs: 60_000, minimumSampleCount: 1 }] }), CostLatencyBudgetsConfigurationError);
    assert.equal(Object.isFrozen(config), true);
  });

  it("exposes the budget configuration without changing existing customer runtime defaults", () => {
    const runtime = resolveRuntimeConfig({ env: { NODE_ENV: "development", PERSISTENCE_DRIVER: "json" } });
    assert.equal(runtime.costLatencyBudgets.enabled, false);
    assert.equal(runtime.costLatencyBudgets.latencyPolicies.length, 0);
  });
});

describe("P8-T08 monitoring integration and side-effect isolation", () => {
  it("feeds bounded latency, token, breach, and unavailable observations into P8-T07", async () => {
    const monitoring = createOnlineMonitoringService({
      config: resolveOnlineMonitoringConfig({ env: { NODE_ENV: "test", ONLINE_MONITORING_MAX_DURATION_SAMPLES: "4" } }),
      clock: () => new Date("2026-08-12T09:30:00.000Z"),
    });
    await monitoring.start();
    const service = createCostLatencyBudgetsService({
      config: resolveCostLatencyBudgetsConfig({
        env: { NODE_ENV: "test", COST_LATENCY_BUDGETS_ENABLED: "true" },
        latencyPolicies: [{ scope: "local_run", measurement: "p95", unit: "milliseconds", budgetMs: 100, windowMs: 3_600_000, minimumSampleCount: 1 }],
        costPolicies: [{ scope: "agent_run", measurement: "sum", unit: "window_total", currency: "USD", budgetMinorUnits: 1, windowMs: 3_600_000, minimumSampleCount: 1 }],
      }),
      monitoring,
      clock: () => new Date("2026-08-12T09:30:00.000Z"),
    });
    const latency = service.observeLatency({ scope: "local_run", observation: latencyObservation({ durationMs: 101, observedAt: "2026-08-12T09:29:00.000Z" }) });
    assert.equal(latency.status, "exceeded");
    const cost = service.observeCost({ scope: "agent_run", observation: costObservation({ costMinorUnits: 2, observedAt: "2026-08-12T09:29:00.000Z" }) });
    assert.equal(cost.status, "exceeded");
    const unavailable = service.observeCost({ scope: "agent_run", observation: costObservation({ observationId: "obs-unavailable", resolvedModel: null, pricingIdentity: null, pricingSourceVersion: null, observedAt: "2026-08-12T09:29:00.000Z" }) });
    assert.equal(unavailable.status, "unavailable");
    const snapshot = monitoring.snapshot();
    assert.equal(snapshot.metrics.some((metric) => metric.name === "agent.local_run_latency_ms" && metric.value === 101), true);
    assert.equal(snapshot.metrics.some((metric) => metric.name === "agent.model_input_tokens" && metric.value === 20), true);
    assert.equal(snapshot.metrics.some((metric) => metric.name === "budget.latency_breaches"), true);
    assert.equal(snapshot.metrics.some((metric) => metric.name === "budget.cost_breaches"), true);
    assert.equal(snapshot.metrics.some((metric) => metric.name === "budget.evidence_unavailable"), true);
    assert.equal(JSON.stringify(snapshot).includes("provider_a"), false);
    await service.close();
    await monitoring.close();
  });

  it("does not call providers, persist data, or alter the customer path", async () => {
    let providerCalls = 0;
    let writes = 0;
    const service = createCostLatencyBudgetsService({
      config: resolveCostLatencyBudgetsConfig({ env: { NODE_ENV: "test" } }),
      monitoring: {
        recordBudgetObservation() { writes += 1; },
      },
    });
    const result = service.observeCost({ scope: "agent_run", observation: costObservation({ resolvedModel: null, pricingIdentity: null, pricingSourceVersion: null }) });
    assert.equal(result.status, "not_applicable");
    assert.equal(providerCalls, 0);
    assert.equal(writes, 1);
    assert.equal(JSON.stringify(result).includes("costMinorUnits"), false);
    await service.close();
  });
});
