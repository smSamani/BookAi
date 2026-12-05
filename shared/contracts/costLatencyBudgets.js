import { z } from "zod";
import { currencyCode, isoTimestamp } from "./common.js";

export const LATENCY_BUDGET_POLICY_VERSION = "latency-budget-policy-v1";
export const COST_BUDGET_POLICY_VERSION = "cost-budget-policy-v1";
export const BUDGET_RESULT_CONTRACT_VERSION = "budget-evaluation-result-v1";
export const LATENCY_OBSERVATION_VERSION = "latency-observation-v1";
export const COST_OBSERVATION_VERSION = "cost-observation-v1";

export const LATENCY_BUDGET_SCOPES = Object.freeze(["local_run", "customer_response", "outbox_delivery", "agent_run"]);
export const COST_BUDGET_SCOPES = Object.freeze(["local_run", "customer_response", "agent_run", "resolved_conversation"]);
export const LATENCY_MEASUREMENTS = Object.freeze(["average", "median", "p95", "maximum"]);
export const COST_MEASUREMENTS = Object.freeze(["sum", "average", "maximum"]);
export const COST_UNITS = Object.freeze(["per_run", "per_response", "per_conversation", "per_resolved_conversation", "per_1k_tokens", "window_total"]);
export const BUDGET_RESULT_STATUSES = Object.freeze(["within_budget", "exceeded", "unavailable", "not_applicable", "invalid"]);
export const BUDGET_EVIDENCE_STATUSES = Object.freeze(["authoritative", "unavailable", "not_applicable", "invalid"]);

const MAX_NUMBER = 1_000_000_000;
const MAX_INTEGER = 100_000_000;
const MAX_SAMPLES = 512;
const SAFE_REASON = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_SOURCE = z.string().regex(/^[a-z][a-z0-9_.:-]{0,95}$/);
const SAFE_OBSERVATION_ID = z.string().regex(/^obs-[a-z0-9][a-z0-9._:-]{0,63}$/);
const boundedNumber = z.number().finite().nonnegative().max(MAX_NUMBER);
const signedNumber = z.number().finite().min(-MAX_NUMBER).max(MAX_NUMBER);
const boundedInteger = z.number().int().nonnegative().max(MAX_INTEGER);
const signedInteger = z.number().int().min(-MAX_INTEGER).max(MAX_INTEGER);

const budgetWindowSchema = z.strictObject({
  startAt: isoTimestamp,
  endAt: isoTimestamp,
}).superRefine((value, context) => {
  if (new Date(value.endAt).getTime() <= new Date(value.startAt).getTime()) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "Budget windows must be non-empty and end after they start." });
  }
}).transform((value) => ({
  startAt: new Date(value.startAt).toISOString(),
  endAt: new Date(value.endAt).toISOString(),
}));

const moneySchema = z.strictObject({
  currency: currencyCode,
  minorUnits: boundedInteger,
});

const latencyPolicySchema = z.strictObject({
  policyVersion: z.literal(LATENCY_BUDGET_POLICY_VERSION),
  scope: z.enum(LATENCY_BUDGET_SCOPES),
  measurement: z.enum(LATENCY_MEASUREMENTS),
  unit: z.literal("milliseconds"),
  window: budgetWindowSchema,
  budget: boundedNumber,
  minimumSampleCount: z.number().int().positive().max(512),
  enabled: z.boolean().default(true),
});

const costPolicySchema = z.strictObject({
  policyVersion: z.literal(COST_BUDGET_POLICY_VERSION),
  scope: z.enum(COST_BUDGET_SCOPES),
  measurement: z.enum(COST_MEASUREMENTS),
  unit: z.enum(COST_UNITS),
  window: budgetWindowSchema,
  budget: moneySchema,
  minimumSampleCount: z.number().int().positive().max(512),
  enabled: z.boolean().default(true),
});

export const latencyBudgetPolicySchema = latencyPolicySchema;
export const costBudgetPolicySchema = costPolicySchema;

const latencyObservationInputSchema = z.strictObject({
  observationVersion: z.literal(LATENCY_OBSERVATION_VERSION),
  observationId: SAFE_OBSERVATION_ID.nullable().default(null),
  scope: z.enum(LATENCY_BUDGET_SCOPES),
  source: SAFE_SOURCE,
  observedAt: isoTimestamp,
  startedAt: isoTimestamp.nullable().default(null),
  completedAt: isoTimestamp.nullable().default(null),
  durationMs: signedNumber.nullable().default(null),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES).default("authoritative"),
  reasonCode: SAFE_REASON.nullable().default(null),
});

const latencyObservationSchema = z.strictObject({
  observationVersion: z.literal(LATENCY_OBSERVATION_VERSION),
  observationId: SAFE_OBSERVATION_ID.nullable(),
  scope: z.enum(LATENCY_BUDGET_SCOPES),
  source: SAFE_SOURCE,
  observedAt: isoTimestamp,
  startedAt: isoTimestamp.nullable(),
  completedAt: isoTimestamp.nullable(),
  durationMs: boundedNumber.nullable(),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES),
  reasonCode: SAFE_REASON.nullable(),
}).superRefine((value, context) => {
  if (value.evidenceStatus === "authoritative" && value.durationMs === null) {
    context.addIssue({ code: "custom", path: ["durationMs"], message: "Authoritative latency evidence requires a duration." });
  }
  if (value.evidenceStatus !== "authoritative" && value.durationMs !== null) {
    context.addIssue({ code: "custom", path: ["durationMs"], message: "Non-authoritative latency evidence cannot contain a duration." });
  }
});

export const latencyObservationInput = latencyObservationInputSchema;
export const latencyObservation = latencyObservationSchema;

const costObservationInputSchema = z.strictObject({
  observationVersion: z.literal(COST_OBSERVATION_VERSION),
  observationId: SAFE_OBSERVATION_ID.nullable().default(null),
  scope: z.enum(COST_BUDGET_SCOPES),
  source: z.enum(["provider_usage", "local_run", "deterministic_response", "unavailable"]),
  observedAt: isoTimestamp,
  provider: SAFE_SOURCE.nullable().default(null),
  configuredModel: SAFE_SOURCE.nullable().default(null),
  resolvedModel: SAFE_SOURCE.nullable().default(null),
  pricingIdentity: SAFE_SOURCE.nullable().default(null),
  pricingSourceVersion: SAFE_SOURCE.nullable().default(null),
  inputTokens: signedInteger.nullable().default(null),
  outputTokens: signedInteger.nullable().default(null),
  totalTokens: signedInteger.nullable().default(null),
  currency: currencyCode.nullable().default(null),
  costMinorUnits: signedInteger.nullable().default(null),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES).default("authoritative"),
  reasonCode: SAFE_REASON.nullable().default(null),
});

const costObservationSchema = z.strictObject({
  observationVersion: z.literal(COST_OBSERVATION_VERSION),
  observationId: SAFE_OBSERVATION_ID.nullable(),
  scope: z.enum(COST_BUDGET_SCOPES),
  source: z.enum(["provider_usage", "local_run", "deterministic_response", "unavailable"]),
  observedAt: isoTimestamp,
  provider: SAFE_SOURCE.nullable(),
  configuredModel: SAFE_SOURCE.nullable(),
  resolvedModel: SAFE_SOURCE.nullable(),
  pricingIdentity: SAFE_SOURCE.nullable(),
  pricingSourceVersion: SAFE_SOURCE.nullable(),
  inputTokens: boundedInteger.nullable(),
  outputTokens: boundedInteger.nullable(),
  totalTokens: boundedInteger.nullable(),
  currency: currencyCode.nullable(),
  costMinorUnits: boundedInteger.nullable(),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES),
  reasonCode: SAFE_REASON.nullable(),
}).superRefine((value, context) => {
  if (value.evidenceStatus === "authoritative") {
    if (value.costMinorUnits === null || !value.currency || !value.resolvedModel || !value.pricingIdentity || !value.pricingSourceVersion) {
      context.addIssue({ code: "custom", path: ["costMinorUnits"], message: "Authoritative cost evidence requires cost, currency, resolved model, and pricing identity." });
    }
  } else if (value.costMinorUnits !== null || value.currency !== null) {
    context.addIssue({ code: "custom", path: ["costMinorUnits"], message: "Non-authoritative cost evidence cannot contain monetary values." });
  }
});

export const costObservationInput = costObservationInputSchema;
export const costObservation = costObservationSchema;

const latencyBudgetResultSchema = z.strictObject({
  contractVersion: z.literal(BUDGET_RESULT_CONTRACT_VERSION),
  budgetType: z.literal("latency"),
  policyVersion: z.literal(LATENCY_BUDGET_POLICY_VERSION),
  scope: z.enum(LATENCY_BUDGET_SCOPES),
  measurement: z.enum(LATENCY_MEASUREMENTS),
  unit: z.literal("milliseconds"),
  window: budgetWindowSchema,
  budget: boundedNumber,
  observed: boundedNumber.nullable(),
  status: z.enum(BUDGET_RESULT_STATUSES),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES),
  sampleCount: z.number().int().nonnegative().max(512),
  reasonCode: SAFE_REASON,
}).superRefine((value, context) => {
  if (["within_budget", "exceeded"].includes(value.status) && (value.observed === null || value.evidenceStatus !== "authoritative" || value.sampleCount < 1)) {
    context.addIssue({ code: "custom", path: ["status"], message: "A measured latency result requires authoritative observed evidence." });
  }
  if (value.status === "unavailable" && value.evidenceStatus !== "unavailable") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Unavailable latency results require unavailable evidence." });
  if (value.status === "not_applicable" && value.evidenceStatus !== "not_applicable") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Not-applicable latency results require not-applicable evidence." });
  if (value.status === "invalid" && value.evidenceStatus !== "invalid") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Invalid latency results require invalid evidence." });
});

const costBudgetResultSchema = z.strictObject({
  contractVersion: z.literal(BUDGET_RESULT_CONTRACT_VERSION),
  budgetType: z.literal("cost"),
  policyVersion: z.literal(COST_BUDGET_POLICY_VERSION),
  scope: z.enum(COST_BUDGET_SCOPES),
  measurement: z.enum(COST_MEASUREMENTS),
  unit: z.enum(COST_UNITS),
  window: budgetWindowSchema,
  budget: moneySchema,
  observed: moneySchema.nullable(),
  currency: currencyCode,
  source: SAFE_SOURCE.nullable(),
  status: z.enum(BUDGET_RESULT_STATUSES),
  evidenceStatus: z.enum(BUDGET_EVIDENCE_STATUSES),
  sampleCount: z.number().int().nonnegative().max(512),
  reasonCode: SAFE_REASON,
}).superRefine((value, context) => {
  if (value.budget.currency !== value.currency || (value.observed && value.observed.currency !== value.currency)) {
    context.addIssue({ code: "custom", path: ["currency"], message: "Cost result currencies must agree." });
  }
  if (["within_budget", "exceeded"].includes(value.status) && (value.observed === null || value.evidenceStatus !== "authoritative" || value.sampleCount < 1)) {
    context.addIssue({ code: "custom", path: ["status"], message: "A measured cost result requires authoritative observed evidence." });
  }
  if (value.status === "unavailable" && value.evidenceStatus !== "unavailable") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Unavailable cost results require unavailable evidence." });
  if (value.status === "not_applicable" && value.evidenceStatus !== "not_applicable") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Not-applicable cost results require not-applicable evidence." });
  if (value.status === "invalid" && value.evidenceStatus !== "invalid") context.addIssue({ code: "custom", path: ["evidenceStatus"], message: "Invalid cost results require invalid evidence." });
});

export const latencyBudgetResult = latencyBudgetResultSchema;
export const costBudgetResult = costBudgetResultSchema;
export const budgetResultSchema = z.discriminatedUnion("budgetType", [latencyBudgetResultSchema, costBudgetResultSchema]);

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function parseFrozen(schema, value) {
  return deepFreeze(schema.parse(value));
}

function invalidLatencyObservation(value, reasonCode) {
  return parseFrozen(latencyObservationSchema, {
    ...value,
    durationMs: null,
    evidenceStatus: "invalid",
    reasonCode,
  });
}

function unavailableLatencyObservation(value, reasonCode) {
  return parseFrozen(latencyObservationSchema, {
    ...value,
    durationMs: null,
    evidenceStatus: "unavailable",
    reasonCode,
  });
}

function canonicalizeTimestamp(value) {
  return value === null ? null : new Date(value).toISOString();
}

function canonicalizeLatencyInput(value) {
  return {
    ...value,
    observedAt: canonicalizeTimestamp(value.observedAt),
    startedAt: canonicalizeTimestamp(value.startedAt),
    completedAt: canonicalizeTimestamp(value.completedAt),
  };
}

export function validateLatencyBudgetPolicy(value) {
  return parseFrozen(latencyPolicySchema, value);
}

export function validateCostBudgetPolicy(value) {
  return parseFrozen(costPolicySchema, value);
}

export function validateLatencyObservation(value) {
  return parseFrozen(latencyObservationSchema, value);
}

export function normalizeLatencyObservation(value) {
  const input = canonicalizeLatencyInput(latencyObservationInputSchema.parse(value));
  if (input.evidenceStatus !== "authoritative") {
    return parseFrozen(latencyObservationSchema, { ...input, durationMs: null });
  }
  if (input.durationMs !== null && input.durationMs < 0) return invalidLatencyObservation(input, "NEGATIVE_DURATION");
  const started = input.startedAt ? new Date(input.startedAt).getTime() : null;
  const completed = input.completedAt ? new Date(input.completedAt).getTime() : null;
  if (started !== null && completed !== null) {
    if (completed < started) return invalidLatencyObservation(input, "CLOCK_REGRESSION");
    const measured = completed - started;
    if (input.durationMs !== null && input.durationMs !== measured) return invalidLatencyObservation(input, "DURATION_MISMATCH");
    return parseFrozen(latencyObservationSchema, { ...input, durationMs: measured, evidenceStatus: "authoritative", reasonCode: null });
  }
  if (started !== null || completed !== null) return unavailableLatencyObservation(input, "MISSING_TERMINAL_TIMESTAMP");
  if (input.durationMs === null) return unavailableLatencyObservation(input, "MISSING_DURATION");
  return parseFrozen(latencyObservationSchema, { ...input, evidenceStatus: "authoritative", reasonCode: null });
}

function invalidCostObservation(value, reasonCode) {
  return parseFrozen(costObservationSchema, {
    ...value,
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
    currency: null,
    costMinorUnits: null,
    evidenceStatus: "invalid",
    reasonCode,
  });
}

function unavailableCostObservation(value, reasonCode) {
  return parseFrozen(costObservationSchema, {
    ...value,
    currency: null,
    costMinorUnits: null,
    evidenceStatus: "unavailable",
    reasonCode,
  });
}

function canonicalizeCostInput(value) {
  return { ...value, observedAt: canonicalizeTimestamp(value.observedAt) };
}

export function validateCostObservation(value) {
  return parseFrozen(costObservationSchema, value);
}

export function normalizeCostObservation(value) {
  const input = canonicalizeCostInput(costObservationInputSchema.parse(value));
  if (input.evidenceStatus !== "authoritative") {
    return parseFrozen(costObservationSchema, { ...input, costMinorUnits: null, currency: null });
  }
  if ([input.inputTokens, input.outputTokens, input.totalTokens, input.costMinorUnits].some((value) => value !== null && value < 0)) {
    return invalidCostObservation(input, "NEGATIVE_USAGE_OR_COST");
  }
  if (input.inputTokens !== null && input.outputTokens !== null && input.totalTokens !== null
    && input.totalTokens !== input.inputTokens + input.outputTokens) {
    return invalidCostObservation(input, "TOKEN_TOTAL_MISMATCH");
  }
  const totalTokens = input.totalTokens === null && input.inputTokens !== null && input.outputTokens !== null
    ? input.inputTokens + input.outputTokens
    : input.totalTokens;
  const normalized = { ...input, totalTokens };
  const hasPricingIdentity = Boolean(input.resolvedModel && input.pricingIdentity && input.pricingSourceVersion);
  if (!hasPricingIdentity) return unavailableCostObservation(normalized, "PRICING_IDENTITY_UNRESOLVED");
  if (!input.currency || input.costMinorUnits === null) return unavailableCostObservation(normalized, "COST_EVIDENCE_UNAVAILABLE");
  return parseFrozen(costObservationSchema, { ...normalized, evidenceStatus: "authoritative", reasonCode: null });
}

export function validateLatencyBudgetResult(value) {
  return parseFrozen(latencyBudgetResultSchema, value);
}

export function validateCostBudgetResult(value) {
  return parseFrozen(costBudgetResultSchema, value);
}

export function validateBudgetResult(value) {
  return parseFrozen(budgetResultSchema, value);
}

function sortValues(values) {
  return [...values].sort((left, right) => left - right);
}

function percentile(values, percentileValue) {
  const sorted = sortValues(values);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentileValue / 100) * sorted.length) - 1));
  return sorted[index];
}

function aggregate(values, measurement) {
  if (measurement === "average") return values.reduce((sum, value) => sum + value, 0) / values.length;
  if (measurement === "median") return percentile(values, 50);
  if (measurement === "p95") return percentile(values, 95);
  if (measurement === "maximum") return Math.max(...values);
  if (measurement === "sum") return values.reduce((sum, value) => sum + value, 0);
  throw new TypeError("The budget measurement is unsupported.");
}

function inWindow(observedAt, window) {
  const value = new Date(observedAt).getTime();
  return value >= new Date(window.startAt).getTime() && value < new Date(window.endAt).getTime();
}

function uniqueObservations(observations) {
  const seen = new Set();
  return observations.filter((observation) => {
    if (!observation.observationId) return true;
    if (seen.has(observation.observationId)) return false;
    seen.add(observation.observationId);
    return true;
  });
}

function resolveMaxSamples(value) {
  const maxSamples = value === undefined ? MAX_SAMPLES : value;
  if (!Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > MAX_SAMPLES) {
    throw new TypeError(`maxSamples must be an integer between 1 and ${MAX_SAMPLES}.`);
  }
  return maxSamples;
}

function latencyResult(policy, fields) {
  return validateLatencyBudgetResult({
    contractVersion: BUDGET_RESULT_CONTRACT_VERSION,
    budgetType: "latency",
    policyVersion: policy.policyVersion,
    scope: policy.scope,
    measurement: policy.measurement,
    unit: policy.unit,
    window: policy.window,
    budget: policy.budget,
    ...fields,
  });
}

function costResult(policy, fields) {
  return validateCostBudgetResult({
    contractVersion: BUDGET_RESULT_CONTRACT_VERSION,
    budgetType: "cost",
    policyVersion: policy.policyVersion,
    scope: policy.scope,
    measurement: policy.measurement,
    unit: policy.unit,
    window: policy.window,
    budget: policy.budget,
    currency: policy.budget.currency,
    ...fields,
  });
}

export function evaluateLatencyBudget({ policy, observations = [], maxSamples = undefined } = {}) {
  const parsedPolicy = validateLatencyBudgetPolicy(policy);
  if (!parsedPolicy.enabled) {
    return latencyResult(parsedPolicy, { observed: null, status: "not_applicable", evidenceStatus: "not_applicable", sampleCount: 0, reasonCode: "BUDGET_DISABLED" });
  }
  const sampleLimit = resolveMaxSamples(maxSamples);
  if (!Array.isArray(observations)) throw new TypeError("Latency observations must be an array.");
  if (observations.length > sampleLimit) {
    return latencyResult(parsedPolicy, { observed: null, status: "invalid", evidenceStatus: "invalid", sampleCount: 0, reasonCode: "SAMPLE_LIMIT_EXCEEDED" });
  }
  const normalized = observations.map(normalizeLatencyObservation).filter((observation) => observation.scope === parsedPolicy.scope && inWindow(observation.observedAt, parsedPolicy.window));
  const unique = uniqueObservations(normalized);
  const invalid = unique.find((observation) => observation.evidenceStatus === "invalid");
  if (invalid) return latencyResult(parsedPolicy, { observed: null, status: "invalid", evidenceStatus: "invalid", sampleCount: 0, reasonCode: invalid.reasonCode || "INVALID_LATENCY_EVIDENCE" });
  const usable = unique.filter((observation) => observation.evidenceStatus === "authoritative" && observation.durationMs !== null);
  if (usable.length === 0) {
    const notApplicable = unique.length > 0 && unique.every((observation) => observation.evidenceStatus === "not_applicable");
    return latencyResult(parsedPolicy, { observed: null, status: notApplicable ? "not_applicable" : "unavailable", evidenceStatus: notApplicable ? "not_applicable" : "unavailable", sampleCount: 0, reasonCode: notApplicable ? "LATENCY_NOT_APPLICABLE" : "LATENCY_EVIDENCE_UNAVAILABLE" });
  }
  if (usable.length < parsedPolicy.minimumSampleCount) {
    return latencyResult(parsedPolicy, { observed: null, status: "unavailable", evidenceStatus: "unavailable", sampleCount: usable.length, reasonCode: "INSUFFICIENT_LATENCY_SAMPLES" });
  }
  const observed = aggregate(usable.map(({ durationMs }) => durationMs), parsedPolicy.measurement);
  return latencyResult(parsedPolicy, {
    observed,
    status: observed <= parsedPolicy.budget ? "within_budget" : "exceeded",
    evidenceStatus: "authoritative",
    sampleCount: usable.length,
    reasonCode: observed <= parsedPolicy.budget ? "LATENCY_WITHIN_BUDGET" : "LATENCY_BUDGET_EXCEEDED",
  });
}

export function evaluateCostBudget({ policy, observations = [], maxSamples = undefined } = {}) {
  const parsedPolicy = validateCostBudgetPolicy(policy);
  if (!parsedPolicy.enabled) {
    return costResult(parsedPolicy, { observed: null, source: null, status: "not_applicable", evidenceStatus: "not_applicable", sampleCount: 0, reasonCode: "BUDGET_DISABLED" });
  }
  const sampleLimit = resolveMaxSamples(maxSamples);
  if (!Array.isArray(observations)) throw new TypeError("Cost observations must be an array.");
  if (observations.length > sampleLimit) {
    return costResult(parsedPolicy, { observed: null, source: null, status: "invalid", evidenceStatus: "invalid", sampleCount: 0, reasonCode: "SAMPLE_LIMIT_EXCEEDED" });
  }
  const normalized = observations.map(normalizeCostObservation).filter((observation) => observation.scope === parsedPolicy.scope && inWindow(observation.observedAt, parsedPolicy.window));
  const unique = uniqueObservations(normalized);
  const invalid = unique.find((observation) => observation.evidenceStatus === "invalid");
  if (invalid) return costResult(parsedPolicy, { observed: null, source: null, status: "invalid", evidenceStatus: "invalid", sampleCount: 0, reasonCode: invalid.reasonCode || "INVALID_COST_EVIDENCE" });
  const usable = unique.filter((observation) => observation.evidenceStatus === "authoritative" && observation.costMinorUnits !== null);
  if (usable.length === 0) {
    const notApplicable = unique.length > 0 && unique.every((observation) => observation.evidenceStatus === "not_applicable");
    const reasonCode = notApplicable
      ? "COST_NOT_APPLICABLE"
      : unique.some((observation) => observation.reasonCode === "PRICING_IDENTITY_UNRESOLVED")
        ? "PRICING_IDENTITY_UNRESOLVED"
        : "COST_EVIDENCE_UNAVAILABLE";
    return costResult(parsedPolicy, { observed: null, source: null, status: notApplicable ? "not_applicable" : "unavailable", evidenceStatus: notApplicable ? "not_applicable" : "unavailable", sampleCount: 0, reasonCode });
  }
  if (usable.some(({ currency }) => currency !== parsedPolicy.budget.currency)) {
    return costResult(parsedPolicy, { observed: null, source: null, status: "invalid", evidenceStatus: "invalid", sampleCount: usable.length, reasonCode: "CURRENCY_MISMATCH" });
  }
  const identities = new Set(usable.map(({ pricingIdentity }) => pricingIdentity));
  const providers = new Set(usable.map(({ provider }) => provider));
  if (identities.size > 1 || providers.size > 1) {
    return costResult(parsedPolicy, { observed: null, source: null, status: "invalid", evidenceStatus: "invalid", sampleCount: usable.length, reasonCode: "MIXED_PRICING_IDENTITY" });
  }
  if (usable.length < parsedPolicy.minimumSampleCount) {
    return costResult(parsedPolicy, { observed: null, source: null, status: "unavailable", evidenceStatus: "unavailable", sampleCount: usable.length, reasonCode: "INSUFFICIENT_COST_SAMPLES" });
  }
  const minorUnits = aggregate(usable.map(({ costMinorUnits }) => costMinorUnits), parsedPolicy.measurement);
  const observed = { currency: parsedPolicy.budget.currency, minorUnits };
  return costResult(parsedPolicy, {
    observed,
    source: usable[0].source,
    status: minorUnits <= parsedPolicy.budget.minorUnits ? "within_budget" : "exceeded",
    evidenceStatus: "authoritative",
    sampleCount: usable.length,
    reasonCode: minorUnits <= parsedPolicy.budget.minorUnits ? "COST_WITHIN_BUDGET" : "COST_BUDGET_EXCEEDED",
  });
}

export function serializeBudgetResult(value) {
  const parsed = validateBudgetResult(value);
  const sort = (entry) => {
    if (Array.isArray(entry)) return entry.map(sort);
    if (entry && typeof entry === "object") return Object.fromEntries(Object.keys(entry).sort().map((key) => [key, sort(entry[key])]));
    return entry;
  };
  return JSON.stringify(sort(parsed));
}
