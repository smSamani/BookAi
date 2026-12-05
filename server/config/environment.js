const ENVIRONMENT_KEYS = Object.freeze(["NODE_ENV", "APP_ENV", "ENVIRONMENT", "DEPLOYMENT_ENV"]);
const PRODUCTION_VALUES = new Set(["production", "prod", "live"]);
const STAGING_VALUES = new Set(["staging", "stage", "preview"]);
const TEST_VALUES = new Set(["test", "testing"]);

function normalizedValues(env = process.env) {
  return ENVIRONMENT_KEYS
    .map((key) => String(env?.[key] ?? "").trim().toLowerCase())
    .filter(Boolean);
}

export function resolveEnvironmentName(env = process.env) {
  const values = normalizedValues(env);
  if (values.some((value) => PRODUCTION_VALUES.has(value))) return "production";
  if (values.some((value) => STAGING_VALUES.has(value))) return "staging";
  if (values.some((value) => TEST_VALUES.has(value))) return "test";
  return "development";
}

export function isProductionLikeEnvironment(env = process.env) {
  return ["production", "staging"].includes(resolveEnvironmentName(env));
}

export { ENVIRONMENT_KEYS };
