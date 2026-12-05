import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"]);
const SSL_MODES = new Set(["disable", "require", "verify-full"]);
const TEST_DATABASE_NAME_PATTERN = /(^|[-_])(test|testing|ci|tmp|temporary)([-_]|$)/i;
const PRODUCTION_MARKER_PATTERN = /(^|[-_])(prod|production|live|staging|stage|preview)([-_]|$)/i;
const TEST_SCHEMA_PATTERN = /^ifixnow_test_[a-f0-9]{32}$/;
const RUNTIME_STORAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../storage");

export class DatabaseConfigError extends Error {
  constructor(message, code = "database_config_invalid") {
    super(message);
    this.name = "DatabaseConfigError";
    this.code = code;
  }
}

export class TestDatabaseSafetyError extends DatabaseConfigError {
  constructor(message, code = "test_database_unsafe") {
    super(message, code);
    this.name = "DatabaseConfigError";
  }
}

function isWithin(parent, candidate) {
  const path = relative(parent, candidate);
  return path === "" || (!path.startsWith("..") && !isAbsolute(path));
}

function environmentValues(env) {
  return [env.NODE_ENV, env.APP_ENV, env.ENVIRONMENT, env.DEPLOYMENT_ENV]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
}

function isProductionLikeEnvironment(env) {
  return environmentValues(env).some((value) =>
    ["prod", "production", "staging", "stage", "preview", "live"].includes(value));
}

function configuredHostSet(env) {
  const names = [
    "DATABASE_PRODUCTION_HOSTS",
    "DATABASE_STAGING_HOSTS",
    "PRODUCTION_DATABASE_HOSTS",
    "STAGING_DATABASE_HOSTS",
    "TEST_DATABASE_FORBIDDEN_HOSTS",
  ];
  return new Set(names
    .flatMap((name) => String(env[name] || "").split(","))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean));
}

export function databaseNameFromUrl(connectionString) {
  try {
    const parsed = new URL(connectionString);
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    if (!databaseName || databaseName.includes("/")) throw new Error("missing database name");
    return databaseName;
  } catch {
    throw new DatabaseConfigError("The database URL must be a valid PostgreSQL connection URL with a database name.", "database_url_invalid");
  }
}

export function isClearlyTestDatabaseName(databaseName) {
  return TEST_DATABASE_NAME_PATTERN.test(String(databaseName || ""))
    || /^(test|testing|ci|tmp|temporary)$/i.test(String(databaseName || ""));
}

export function isClearlyTestDatabaseUrl(connectionString) {
  try {
    return isClearlyTestDatabaseName(databaseNameFromUrl(connectionString));
  } catch {
    return false;
  }
}

function parseConnectionString(rawValue, variableName) {
  try {
    const parsed = new URL(rawValue);
    if (!POSTGRES_PROTOCOLS.has(parsed.protocol) || !parsed.hostname) throw new Error("unsupported database URL");
    databaseNameFromUrl(rawValue);
    return parsed;
  } catch {
    throw new TestDatabaseSafetyError(`${variableName} must be a valid PostgreSQL connection URL.`, "test_database_url_invalid");
  }
}

function parsePoolSize(value) {
  if (value === undefined || value === "") return 5;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    throw new TestDatabaseSafetyError("DATABASE_POOL_MAX must be an integer between 1 and 20.", "database_pool_size_invalid");
  }
  return parsed;
}

export function redactDatabaseUrl(connectionString) {
  try {
    const parsed = new URL(connectionString);
    return `${parsed.protocol}//[redacted-host]/[redacted-database]`;
  } catch {
    return "[redacted database URL]";
  }
}

export function getTestDatabaseConfig({ env = process.env } = {}) {
  const rawConnectionString = String(env.TEST_DATABASE_URL || "").trim();
  if (!rawConnectionString) {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL is required for database tests.", "test_database_url_required");
  }
  if (rawConnectionString === String(env.DATABASE_URL || "").trim()
    || rawConnectionString === String(env.IMPORT_DATABASE_URL || "").trim()) {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL must not reuse another database target variable.", "test_database_target_reused");
  }

  const parsed = parseConnectionString(rawConnectionString, "TEST_DATABASE_URL");
  const databaseName = databaseNameFromUrl(rawConnectionString);
  const host = parsed.hostname.toLowerCase();
  if (isProductionLikeEnvironment(env)) {
    throw new TestDatabaseSafetyError("Database tests are disabled in production-like environments.", "test_database_environment_unsafe");
  }
  if (PRODUCTION_MARKER_PATTERN.test(databaseName)) {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL must not target a production-like database name.", "test_database_name_unsafe");
  }
  if (!isClearlyTestDatabaseName(databaseName)) {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL must target a database clearly named for testing.", "test_database_name_not_test");
  }
  if (configuredHostSet(env).has(host)) {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL targets a configured production or staging host.", "test_database_host_unsafe");
  }

  const configuredSslMode = String(env.DATABASE_SSL || "").trim().toLowerCase();
  const sslMode = configuredSslMode || "disable";
  if (!SSL_MODES.has(sslMode)) {
    throw new TestDatabaseSafetyError("DATABASE_SSL must be disable, require, or verify-full.", "database_ssl_invalid");
  }

  return {
    purpose: "test",
    connectionString: rawConnectionString,
    redactedConnectionString: redactDatabaseUrl(rawConnectionString),
    databaseName,
    host,
    port: parsed.port ? Number(parsed.port) : 5432,
    max: parsePoolSize(env.DATABASE_POOL_MAX),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    ssl: sslMode === "disable" ? false : { rejectUnauthorized: sslMode === "verify-full" },
    sslMode,
  };
}

export function isStrictPostgresTests(env = process.env) {
  return String(env.REQUIRE_POSTGRES_TESTS || "").trim().toLowerCase() === "true";
}

export function createTestSchemaName() {
  return `ifixnow_test_${randomBytes(16).toString("hex")}`;
}

export function assertGeneratedTestSchema(schema) {
  if (typeof schema !== "string" || !TEST_SCHEMA_PATTERN.test(schema)) {
    throw new TestDatabaseSafetyError("Only a generated iFixNow test schema may be used for destructive operations.", "test_schema_unsafe");
  }
  return schema;
}

export function isGeneratedTestSchema(schema) {
  return typeof schema === "string" && TEST_SCHEMA_PATTERN.test(schema);
}

export function assertSafeDestructiveTarget({ schema, operation = "destructive test operation" } = {}) {
  assertGeneratedTestSchema(schema);
  if (typeof operation !== "string" || !operation.trim()) {
    throw new TestDatabaseSafetyError("A named destructive test operation is required.", "destructive_operation_unnamed");
  }
  if (/\bDROP\s+DATABASE\b|\bDROP\s+SCHEMA\s+(?:public|pg_|information_schema)\b/i.test(operation)) {
    throw new TestDatabaseSafetyError("Database-wide and system-schema destructive operations are forbidden.", "destructive_operation_forbidden");
  }
  return schema;
}

export function assertSafeDestructiveSql(sql, schema) {
  assertGeneratedTestSchema(schema);
  const text = String(sql || "");
  if (/\bDROP\s+DATABASE\b/i.test(text)) {
    throw new TestDatabaseSafetyError("DROP DATABASE is forbidden in test tooling.", "destructive_sql_forbidden");
  }
  if (/\bDROP\s+SCHEMA\s+["']?(?:public|pg_catalog|information_schema)["']?\b/i.test(text)) {
    throw new TestDatabaseSafetyError("System schema destruction is forbidden in test tooling.", "destructive_sql_forbidden");
  }
  if (/\b(?:DROP\s+SCHEMA|DROP\s+TABLE|TRUNCATE|DELETE\s+FROM)\b/i.test(text)
    && !text.includes(`"${schema}"`)) {
    throw new TestDatabaseSafetyError("Destructive SQL must be explicitly scoped to the generated test schema.", "destructive_sql_unscoped");
  }
  return true;
}

export function assertSafeTestStoragePath(filePath) {
  if (typeof filePath !== "string" || !isAbsolute(filePath)) {
    throw new TestDatabaseSafetyError("Test storage paths must be absolute temporary paths.", "test_storage_path_invalid");
  }
  const resolved = resolve(filePath);
  if (isWithin(RUNTIME_STORAGE_ROOT, resolved)) {
    throw new TestDatabaseSafetyError("Tests may not point at active server/storage files.", "runtime_storage_target_forbidden");
  }
  if (!isWithin(resolve(tmpdir()), resolved)) {
    throw new TestDatabaseSafetyError("Test storage paths must remain under the operating-system temporary directory.", "test_storage_path_not_temporary");
  }
  return resolved;
}

export function assertSafeBackupPath(filePath) {
  return assertSafeTestStoragePath(filePath);
}

export function runtimeStorageRoot() {
  return RUNTIME_STORAGE_ROOT;
}
