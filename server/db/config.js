import {
  DatabaseConfigError,
  databaseNameFromUrl,
  getTestDatabaseConfig,
  isClearlyTestDatabaseUrl,
} from "./testSafety.js";

export { DatabaseConfigError, databaseNameFromUrl, getTestDatabaseConfig, isClearlyTestDatabaseUrl };

const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"]);
const SSL_MODES = new Set(["disable", "require", "verify-full"]);

function isProductionEnvironment(env) {
  return [env.NODE_ENV, env.APP_ENV, env.ENVIRONMENT, env.DEPLOYMENT_ENV]
    .some((value) => ["production", "prod", "staging", "stage", "preview", "live"]
      .includes(String(value || "").trim().toLowerCase()));
}

function parseConnectionString(rawValue, variableName) {
  try {
    const parsed = new URL(rawValue);
    if (!POSTGRES_PROTOCOLS.has(parsed.protocol)) throw new Error("unsupported protocol");
    databaseNameFromUrl(rawValue);
    return parsed;
  } catch {
    throw new DatabaseConfigError(`${variableName} must be a valid PostgreSQL connection URL.`);
  }
}

function parsePoolSize(value) {
  if (value === undefined || value === "") return 5;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    throw new DatabaseConfigError("DATABASE_POOL_MAX must be an integer between 1 and 20.");
  }
  return parsed;
}

export function getDatabaseConfig({ purpose = "migration", env = process.env } = {}) {
  const isTest = purpose === "test";
  if (isTest) return getTestDatabaseConfig({ env });
  const variableName = "DATABASE_URL";
  const rawConnectionString = env[variableName];
  if (!rawConnectionString || !String(rawConnectionString).trim()) {
    throw new DatabaseConfigError(`${variableName} is required for ${isTest ? "database tests" : "migration commands"}.`);
  }

  parseConnectionString(rawConnectionString, variableName);
  const databaseName = databaseNameFromUrl(rawConnectionString);
  const production = isProductionEnvironment(env);
  const configuredSslMode = String(env.DATABASE_SSL || "").trim().toLowerCase();
  const sslMode = configuredSslMode || (production ? "" : "disable");
  if (!sslMode || !SSL_MODES.has(sslMode)) {
    throw new DatabaseConfigError("DATABASE_SSL must be disable, require, or verify-full.");
  }
  if (production && sslMode === "disable") {
    throw new DatabaseConfigError("DATABASE_SSL=disable is not allowed in production-like environments.");
  }

  const config = {
    databaseName,
    max: parsePoolSize(env.DATABASE_POOL_MAX),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    ssl: sslMode === "disable" ? false : { rejectUnauthorized: sslMode === "verify-full" },
    sslMode,
  };
  Object.defineProperty(config, "connectionString", {
    value: rawConnectionString,
    enumerable: false,
    configurable: false,
  });
  return config;
}
