import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

export const MIGRATION_DIRECTORY = fileURLToPath(new URL("./migrations/", import.meta.url));
export const MIGRATION_LOCK_KEY = "824731946580417";
export const MIGRATION_FILENAME_PATTERN = /^(\d{4})_([a-z0-9][a-z0-9_-]*)\.sql$/;

const CREATE_METADATA_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  checksum TEXT NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  execution_time_ms INTEGER NOT NULL DEFAULT 0 CHECK (execution_time_ms >= 0)
);
`;

export class MigrationChecksumError extends Error {
  constructor(version, name) {
    super(`Applied migration ${version} (${name}) does not match its recorded checksum or name.`);
    this.name = "MigrationChecksumError";
    this.version = version;
    this.migrationName = name;
  }
}

export class MigrationExecutionError extends Error {
  constructor(migration, cause) {
    super(`Migration ${migration.version} (${migration.name}) failed: ${redactDatabaseErrorMessage(cause)}`, { cause });
    this.name = "MigrationExecutionError";
    this.version = migration.version;
    this.migrationName = migration.name;
  }
}

export function quoteIdentifier(identifier) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(identifier)) {
    throw new TypeError("Database identifiers must use a safe unquoted form.");
  }
  return `"${identifier}"`;
}

export function redactDatabaseErrorMessage(error) {
  return String(error?.message || error || "Unknown database error")
    .replace(/postgres(?:ql)?:\/\/[^\s)]+/gi, "[redacted database URL]")
    .replace(/(password|pass|secret|token)=([^\s,;]+)/gi, "$1=[redacted]");
}

export async function discoverMigrations(directory = MIGRATION_DIRECTORY) {
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .sort((left, right) => left.name.localeCompare(right.name));
  const migrations = [];
  const versions = new Set();

  for (const entry of entries) {
    if (!entry.name.endsWith(".sql")) continue;
    const match = MIGRATION_FILENAME_PATTERN.exec(entry.name);
    if (!match) throw new Error(`Invalid migration filename: ${entry.name}`);
    const [, version, name] = match;
    if (versions.has(version)) throw new Error(`Duplicate migration version: ${version}`);
    versions.add(version);
    const filePath = join(directory, entry.name);
    const sql = await readFile(filePath, "utf8");
    if (!sql.trim()) throw new Error(`Migration file is empty: ${entry.name}`);
    migrations.push({
      version,
      name,
      filename: entry.name,
      filePath,
      sql,
      checksum: createHash("sha256").update(sql, "utf8").digest("hex"),
    });
  }

  if (migrations.length === 0) throw new Error(`No SQL migrations found in ${basename(directory)}.`);
  return migrations;
}

export function planMigrations(migrations, appliedRows) {
  const migrationByVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const appliedByVersion = new Map();
  for (const row of appliedRows) {
    if (appliedByVersion.has(row.version)) throw new Error(`Duplicate applied migration version: ${row.version}`);
    appliedByVersion.set(row.version, row);
  }

  for (const row of appliedRows) {
    const migration = migrationByVersion.get(row.version);
    if (!migration) throw new Error(`Applied migration file is missing locally: ${row.version}.`);
    if (migration.name !== row.name || migration.checksum !== row.checksum) {
      throw new MigrationChecksumError(row.version, migration.name);
    }
  }

  return migrations.map((migration) => ({
    migration,
    state: appliedByVersion.has(migration.version) ? "applied" : "pending",
    applied: appliedByVersion.get(migration.version) || null,
  }));
}

async function setSearchPath(client, schema) {
  if (schema) await client.query(`SET search_path TO ${quoteIdentifier(schema)}`);
}

async function ensureMetadataTable(client) {
  await client.query(CREATE_METADATA_TABLE_SQL);
}

async function readAppliedMigrations(client) {
  const result = await client.query(`
    SELECT version, name, checksum, applied_at, execution_time_ms
    FROM schema_migrations
    ORDER BY version
  `);
  return result.rows;
}

async function withMigrationLock(client, operation) {
  await client.query("SELECT pg_advisory_lock($1::bigint)", [MIGRATION_LOCK_KEY]);
  try {
    return await operation();
  } finally {
    await client.query("SELECT pg_advisory_unlock($1::bigint)", [MIGRATION_LOCK_KEY]);
  }
}

async function prepareClient(client, schema, { createMetadata = true } = {}) {
  await setSearchPath(client, schema);
  if (createMetadata) await ensureMetadataTable(client);
}

export async function runMigrations({ pool, directory = MIGRATION_DIRECTORY, schema } = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  const migrations = await discoverMigrations(directory);
  const client = await pool.connect();
  try {
    await prepareClient(client, schema);
    return await withMigrationLock(client, async () => {
      const plan = planMigrations(migrations, await readAppliedMigrations(client));
      const applied = [];
      for (const entry of plan) {
        if (entry.state === "applied") continue;
        const startedAt = performance.now();
        await client.query("BEGIN");
        try {
          await client.query(entry.migration.sql);
          const executionTimeMs = Math.max(0, Math.round(performance.now() - startedAt));
          await client.query(`
            INSERT INTO schema_migrations (version, name, checksum, execution_time_ms)
            VALUES ($1, $2, $3, $4)
          `, [entry.migration.version, entry.migration.name, entry.migration.checksum, executionTimeMs]);
          await client.query("COMMIT");
          applied.push({ ...entry.migration, executionTimeMs });
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw new MigrationExecutionError(entry.migration, error);
        }
      }
      return { migrations, plan, applied };
    });
  } finally {
    client.release();
  }
}

export async function getMigrationStatus({ pool, directory = MIGRATION_DIRECTORY, schema, createMetadata = true } = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  const migrations = await discoverMigrations(directory);
  const client = await pool.connect();
  try {
    await prepareClient(client, schema, { createMetadata });
    return await withMigrationLock(client, async () => planMigrations(migrations, await readAppliedMigrations(client)));
  } finally {
    client.release();
  }
}
