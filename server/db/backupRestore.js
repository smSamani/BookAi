import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { assertSafeBackupPath, assertGeneratedTestSchema, getTestDatabaseConfig } from "./testSafety.js";
import { redactDatabaseErrorMessage } from "./migrationRunner.js";

const execFileAsync = promisify(execFile);
const SAFE_TABLE_PATTERN = /^[a-z][a-z0-9_]*$/;

export class BackupToolUnavailableError extends Error {
  constructor(tool) {
    super(`${tool} is unavailable; backup/restore integration is skipped.`);
    this.name = "BackupToolUnavailableError";
    this.code = "backup_tool_unavailable";
    this.tool = tool;
  }
}

function assertConfig(config) {
  if (!config?.connectionString || config.purpose !== "test") {
    throw new Error("Backup and restore require a validated TEST_DATABASE_URL configuration.");
  }
  return config;
}

function safeConnection(config) {
  assertConfig(config);
  const parsed = new URL(config.connectionString);
  const password = parsed.password ? decodeURIComponent(parsed.password) : "";
  parsed.password = "";
  const env = { ...process.env };
  delete env.PGPASSWORD;
  if (password) env.PGPASSWORD = password;
  return { connectionString: parsed.toString(), env };
}

export async function detectPostgresTools() {
  const tools = {};
  for (const name of ["pg_dump", "pg_restore", "psql"]) {
    try {
      const result = await execFileAsync("which", [name]);
      tools[name] = result.stdout.trim() || name;
    } catch {
      tools[name] = null;
    }
  }
  return tools;
}

function assertOutputPath(outputPath) {
  if (typeof outputPath !== "string" || !outputPath.trim()) throw new TypeError("A backup output path is required.");
  return assertSafeBackupPath(outputPath);
}

export function buildPgDumpInvocation({ config, schema, outputPath, format = "custom" } = {}) {
  assertConfig(config);
  assertGeneratedTestSchema(schema);
  const output = assertOutputPath(outputPath);
  if (!new Set(["custom", "plain"]).has(format)) throw new TypeError("Backup format must be custom or plain.");
  const connection = safeConnection(config);
  return {
    command: "pg_dump",
    args: [
      "--format", format,
      "--no-owner",
      "--no-privileges",
      "--schema", schema,
      "--file", output,
      "--dbname", connection.connectionString,
    ],
    env: connection.env,
    outputPath: output,
  };
}

export function buildPsqlRestoreInvocation({ config } = {}) {
  const connection = safeConnection(config);
  return {
    command: "psql",
    args: ["--no-psqlrc", "--set=ON_ERROR_STOP=1", "--single-transaction", "--dbname", connection.connectionString],
    env: connection.env,
  };
}

async function runCommand({ command, args, env, input, timeoutMs = 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${command} timed out.`));
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`${command} failed: ${redactDatabaseErrorMessage(stderr).slice(0, 500)}`));
        return;
      }
      resolve({ code });
    });
    if (input) child.stdin.end(input);
    else child.stdin.end();
  });
}

export async function backupTestSchema({ config, schema, outputPath, tools } = {}) {
  const detected = tools || await detectPostgresTools();
  if (!detected.pg_dump) return { status: "skipped", reason: "pg_dump unavailable" };
  const invocation = buildPgDumpInvocation({ config, schema, outputPath, format: "plain" });
  await runCommand({ ...invocation, command: detected.pg_dump });
  return { status: "passed", format: "plain", outputPath: invocation.outputPath };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function restoreTestSchema({ config, dumpPath, sourceSchema, targetSchema, tools } = {}) {
  assertGeneratedTestSchema(sourceSchema);
  assertGeneratedTestSchema(targetSchema);
  if (sourceSchema === targetSchema) throw new Error("Backup restore requires a different generated target schema.");
  const detected = tools || await detectPostgresTools();
  if (!detected.psql) return { status: "skipped", reason: "psql unavailable" };
  const dump = await readFile(assertOutputPath(dumpPath), "utf8");
  const token = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(sourceSchema)}(?![A-Za-z0-9_])`, "g");
  const rewritten = dump.replace(token, targetSchema);
  const invocation = buildPsqlRestoreInvocation({ config });
  await runCommand({ ...invocation, command: detected.psql, input: rewritten });
  return { status: "passed", targetSchema };
}

export async function reconcileSchemaCounts({ rawPool, sourceSchema, targetSchema, tables } = {}) {
  assertGeneratedTestSchema(sourceSchema);
  assertGeneratedTestSchema(targetSchema);
  if (!rawPool || typeof rawPool.query !== "function") throw new TypeError("A PostgreSQL pool is required for backup reconciliation.");
  const names = tables || ["customers", "bookings", "booking_status_history", "messages", "admin_settings", "booking_idempotency_records"];
  const counts = {};
  for (const table of names) {
    if (!SAFE_TABLE_PATTERN.test(table)) throw new TypeError("Backup reconciliation table names must be safe identifiers.");
    const result = await rawPool.query(
      `SELECT (SELECT count(*) FROM "${sourceSchema}"."${table}")::integer AS source_count,
              (SELECT count(*) FROM "${targetSchema}"."${table}")::integer AS target_count`,
    );
    counts[table] = {
      source: result.rows[0].source_count,
      target: result.rows[0].target_count,
    };
  }
  return counts;
}

export function validatedTestConfigFromEnv(env = process.env) {
  return getTestDatabaseConfig({ env });
}
