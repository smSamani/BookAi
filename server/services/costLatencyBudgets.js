import {
  BUDGET_RESULT_CONTRACT_VERSION,
  COST_BUDGET_POLICY_VERSION,
  COST_OBSERVATION_VERSION,
  LATENCY_BUDGET_POLICY_VERSION,
  LATENCY_OBSERVATION_VERSION,
  evaluateCostBudget,
  evaluateLatencyBudget,
  normalizeCostObservation,
  normalizeLatencyObservation,
  validateCostBudgetPolicy,
  validateCostBudgetResult,
  validateLatencyBudgetPolicy,
  validateLatencyBudgetResult,
} from "../../shared/contracts/costLatencyBudgets.js";

function nowDate(clock, value) {
  const candidate = value === undefined ? clock() : value;
  const date = candidate instanceof Date ? new Date(candidate.getTime()) : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The budget clock must return a valid timestamp.");
  return date;
}

function safeLog(logger, eventName, details = {}) {
  const method = logger?.warn;
  if (typeof method === "function") method.call(logger, eventName, details);
}

function materializeWindow(end, windowMs) {
  const endAt = nowDate(() => end);
  return {
    startAt: new Date(endAt.getTime() - windowMs).toISOString(),
    endAt: endAt.toISOString(),
  };
}

function placeholderLatencyPolicy(scope, now, minimumSampleCount) {
  return validateLatencyBudgetPolicy({
    policyVersion: LATENCY_BUDGET_POLICY_VERSION,
    scope,
    measurement: "p95",
    unit: "milliseconds",
    window: materializeWindow(now, 60_000),
    budget: 0,
    minimumSampleCount,
    enabled: false,
  });
}

function placeholderCostPolicy(scope, now, minimumSampleCount) {
  return validateCostBudgetPolicy({
    policyVersion: COST_BUDGET_POLICY_VERSION,
    scope,
    measurement: "sum",
    unit: "window_total",
    window: materializeWindow(now, 60_000),
    budget: { currency: "USD", minorUnits: 0 },
    minimumSampleCount,
    enabled: false,
  });
}

function createLatencyPolicy(config, scope, now) {
  const definition = config.latencyPolicies.find((policy) => policy.scope === scope);
  if (!definition) return placeholderLatencyPolicy(scope, now, config.minimumSampleCount);
  return validateLatencyBudgetPolicy({
    policyVersion: LATENCY_BUDGET_POLICY_VERSION,
    scope: definition.scope,
    measurement: definition.measurement,
    unit: definition.unit,
    window: materializeWindow(now, definition.windowMs),
    budget: definition.budgetMs,
    minimumSampleCount: definition.minimumSampleCount,
    enabled: config.enabled && definition.enabled,
  });
}

function createCostPolicy(config, scope, now) {
  const definition = config.costPolicies.find((policy) => policy.scope === scope);
  if (!definition) return placeholderCostPolicy(scope, now, config.minimumSampleCount);
  return validateCostBudgetPolicy({
    policyVersion: COST_BUDGET_POLICY_VERSION,
    scope: definition.scope,
    measurement: definition.measurement,
    unit: definition.unit,
    window: materializeWindow(now, definition.windowMs),
    budget: { currency: definition.currency, minorUnits: definition.budgetMinorUnits },
    minimumSampleCount: definition.minimumSampleCount,
    enabled: config.enabled && definition.enabled,
  });
}

function withNoPolicyConfigured(result, configured) {
  if (configured) return result;
  const reasonCode = "NO_BUDGET_CONFIGURED";
  if (result.budgetType === "latency") return validateLatencyBudgetResult({ ...result, reasonCode });
  return validateCostBudgetResult({ ...result, reasonCode });
}

export function createCostLatencyBudgetsService({ config, monitoring, clock = () => new Date(), logger } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Cost and latency budget configuration is required.");
  const latencyScopes = new Set(config.latencyPolicies.map(({ scope }) => scope));
  const costScopes = new Set(config.costPolicies.map(({ scope }) => scope));
  let closed = false;

  function evaluateLatency({ scope, observations = [], now = undefined, policy = undefined } = {}) {
    if (closed) throw new Error("The cost and latency budget service is closed.");
    const end = nowDate(clock, now);
    const resolvedPolicy = policy ? validateLatencyBudgetPolicy(policy) : createLatencyPolicy(config, scope, end);
    const result = evaluateLatencyBudget({ policy: resolvedPolicy, observations, maxSamples: config.maxSamples });
    return withNoPolicyConfigured(result, Boolean(policy) || latencyScopes.has(scope));
  }

  function evaluateCost({ scope, observations = [], now = undefined, policy = undefined } = {}) {
    if (closed) throw new Error("The cost and latency budget service is closed.");
    const end = nowDate(clock, now);
    const resolvedPolicy = policy ? validateCostBudgetPolicy(policy) : createCostPolicy(config, scope, end);
    const result = evaluateCostBudget({ policy: resolvedPolicy, observations, maxSamples: config.maxSamples });
    return withNoPolicyConfigured(result, Boolean(policy) || costScopes.has(scope));
  }

  function observeLatency({ scope, observation, now = undefined, policy = undefined } = {}) {
    const normalized = normalizeLatencyObservation({
      ...observation,
      observationVersion: LATENCY_OBSERVATION_VERSION,
    });
    const result = evaluateLatency({ scope, observations: [normalized], now, policy });
    try {
      monitoring?.recordBudgetObservation?.({ budgetType: "latency", scope, observation: normalized, result });
    } catch {
      safeLog(logger, "budget_monitoring_observation_failed", { reasonCode: "MONITORING_OBSERVATION_FAILED" });
    }
    return result;
  }

  function observeCost({ scope, observation, now = undefined, policy = undefined } = {}) {
    const normalized = normalizeCostObservation({
      ...observation,
      observationVersion: COST_OBSERVATION_VERSION,
    });
    const result = evaluateCost({ scope, observations: [normalized], now, policy });
    try {
      monitoring?.recordBudgetObservation?.({ budgetType: "cost", scope, observation: normalized, result });
    } catch {
      safeLog(logger, "budget_monitoring_observation_failed", { reasonCode: "MONITORING_OBSERVATION_FAILED" });
    }
    return result;
  }

  function health() {
    return Promise.resolve(Object.freeze({
      enabled: config.enabled,
      status: config.enabled ? "ready" : "disabled",
      contractVersion: BUDGET_RESULT_CONTRACT_VERSION,
      policyVersions: Object.freeze({ latency: LATENCY_BUDGET_POLICY_VERSION, cost: COST_BUDGET_POLICY_VERSION }),
      latencyPolicyCount: config.latencyPolicies.length,
      costPolicyCount: config.costPolicies.length,
    }));
  }

  return Object.freeze({
    enabled: config.enabled,
    evaluateLatency,
    evaluateCost,
    observeLatency,
    observeCost,
    health,
    async close() { closed = true; },
  });
}
