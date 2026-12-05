import { z } from "zod";
import {
  COST_BUDGET_POLICY_VERSION,
  COST_BUDGET_SCOPES,
  COST_MEASUREMENTS,
  COST_UNITS,
  LATENCY_BUDGET_POLICY_VERSION,
  LATENCY_BUDGET_SCOPES,
  LATENCY_MEASUREMENTS,
} from "../../shared/contracts/costLatencyBudgets.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  maxSamples: 128,
  minimumSampleCount: 1,
  maxWindowMs: 7 * 24 * 60 * 60 * 1_000,
});

export class CostLatencyBudgetsConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "CostLatencyBudgetsConfigurationError";
    this.code = "cost_latency_budgets_configuration_invalid";
  }
}

const latencyDefinitionSchema = z.strictObject({
  scope: z.enum(LATENCY_BUDGET_SCOPES),
  measurement: z.enum(LATENCY_MEASUREMENTS),
  unit: z.literal("milliseconds"),
  budgetMs: z.number().finite().nonnegative().max(1_000_000_000),
  windowMs: z.number().int().positive().max(DEFAULTS.maxWindowMs),
  minimumSampleCount: z.number().int().positive().max(512),
  enabled: z.boolean().default(true),
});

const costDefinitionSchema = z.strictObject({
  scope: z.enum(COST_BUDGET_SCOPES),
  measurement: z.enum(COST_MEASUREMENTS),
  unit: z.enum(COST_UNITS),
  currency: z.string().regex(/^[A-Z]{3}$/),
  budgetMinorUnits: z.number().int().nonnegative().max(100_000_000),
  windowMs: z.number().int().positive().max(DEFAULTS.maxWindowMs),
  minimumSampleCount: z.number().int().positive().max(512),
  enabled: z.boolean().default(true),
});

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function boolean(value, name, fallback) {
  if (value === undefined || text(value) === "") return fallback;
  if (value === true || value === false) return value;
  const normalized = text(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new CostLatencyBudgetsConfigurationError(`${name} must be true or false.`);
}

function integer(value, name, fallback, minimum, maximum) {
  if (value === undefined || text(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new CostLatencyBudgetsConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseDefinitions(schema, values, name) {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new CostLatencyBudgetsConfigurationError(`${name} must be an array.`);
  try {
    const parsed = values.map((value) => schema.parse(value));
    const scopes = parsed.map(({ scope }) => scope);
    if (new Set(scopes).size !== scopes.length) throw new Error(`${name} cannot contain duplicate scopes.`);
    return parsed;
  } catch (error) {
    throw new CostLatencyBudgetsConfigurationError(`${name} contains an invalid budget definition.`, { cause: error });
  }
}

export function resolveCostLatencyBudgetsConfig({ env = process.env, latencyPolicies, costPolicies } = {}) {
  const enabled = boolean(env.COST_LATENCY_BUDGETS_ENABLED, "COST_LATENCY_BUDGETS_ENABLED", DEFAULTS.enabled);
  const maxSamples = integer(env.COST_LATENCY_BUDGETS_MAX_SAMPLES, "COST_LATENCY_BUDGETS_MAX_SAMPLES", DEFAULTS.maxSamples, 4, 512);
  const minimumSampleCount = integer(env.COST_LATENCY_BUDGETS_MINIMUM_SAMPLE_COUNT, "COST_LATENCY_BUDGETS_MINIMUM_SAMPLE_COUNT", DEFAULTS.minimumSampleCount, 1, 512);
  const resolvedLatencyPolicies = parseDefinitions(latencyDefinitionSchema, latencyPolicies, "latencyPolicies");
  const resolvedCostPolicies = parseDefinitions(costDefinitionSchema, costPolicies, "costPolicies");
  if ([...resolvedLatencyPolicies, ...resolvedCostPolicies].some((policy) => policy.minimumSampleCount > maxSamples)) {
    throw new CostLatencyBudgetsConfigurationError("A budget minimum sample count cannot exceed the configured sample bound.");
  }
  return Object.freeze({
    enabled,
    maxSamples,
    minimumSampleCount,
    latencyPolicies: Object.freeze(resolvedLatencyPolicies.map((policy) => Object.freeze({ ...policy, policyVersion: LATENCY_BUDGET_POLICY_VERSION }))),
    costPolicies: Object.freeze(resolvedCostPolicies.map((policy) => Object.freeze({ ...policy, policyVersion: COST_BUDGET_POLICY_VERSION }))),
  });
}

export { DEFAULTS as COST_LATENCY_BUDGET_DEFAULTS, latencyDefinitionSchema, costDefinitionSchema };
