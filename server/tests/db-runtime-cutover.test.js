import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { createRuntime } from "../createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { backupTestSchema, detectPostgresTools, reconcileSchemaCounts, restoreTestSchema } from "../db/backupRestore.js";
import { runImport } from "../db/import/importRunner.js";
import { createTestSchemaName, isStrictPostgresTests } from "../db/testSafety.js";
import { assertRuntimeStorageUnchanged, snapshotRuntimeStorage } from "../db/testStorage.js";

const availability = await probeTestDatabase();
const tools = await detectPostgresTools();
const enabled = availability.available;
const fixtureDir = fileURLToPath(new URL("./fixtures/json-import/valid/", import.meta.url));

if (isStrictPostgresTests() && !enabled) throw new Error("REQUIRE_POSTGRES_TESTS=true but the safe PostgreSQL test database is unavailable.");

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
  };
}

describe("PostgreSQL runtime cutover rehearsal", { skip: enabled ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let sourceDir;
  let root;
  let runtime;
  let server;
  let baseUrl;
  let staffCookie;
  let storageBefore;

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(staffCookie ? { Cookie: staffCookie } : {}), ...(options.headers || {}) },
    });
    const body = await response.json();
    return { response, body };
  }

  async function start() {
    runtime = await createRuntime({ env: environment(), pool: database.pool, ownPool: false });
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }

  before(async () => {
    storageBefore = await snapshotRuntimeStorage();
    sourceDir = await mkdtemp(join(tmpdir(), "ifixnow-runtime-import-source-"));
    root = await mkdtemp(join(tmpdir(), "ifixnow-runtime-cutover-"));
    await cp(fixtureDir, sourceDir, { recursive: true });
    database = await createIsolatedTestDatabase({ env: environment() });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (runtime) await runtime.close();
    if (database) await database.cleanup();
    if (sourceDir) await rm(sourceDir, { recursive: true, force: true });
    if (root) await rm(root, { recursive: true, force: true });
    assertRuntimeStorageUnchanged(storageBefore, await snapshotRuntimeStorage());
  });

  it("imports fictional JSON fixtures, starts PostgreSQL runtime, and reads imported state", async () => {
    const sourceBefore = await readFile(join(sourceDir, "bookings.json"), "utf8");
    const dryRun = await runImport({
      mode: "dry-run",
      sourceDir,
      reportPath: join(root, "dry-run.report.json"),
      targetUrl: process.env.TEST_DATABASE_URL,
    });
    assert.equal(dryRun.exitCode, 0);

    const applied = await runImport({
      mode: "apply",
      sourceDir,
      sourceDirExplicit: true,
      reportPath: join(root, "apply.report.json"),
      backupDir: join(root, "json-backup"),
      confirmBackup: true,
      targetUrl: process.env.TEST_DATABASE_URL,
      pool: database.pool,
      schema: database.schema,
    });
    assert.equal(applied.exitCode, 0);
    assert.equal(applied.report.reconciliation.status, "reconciled");

    await start();
    await runtime.services.staffAuth.createUser({
      email: "cutover-admin@example.test",
      displayName: "Cutover Admin",
      password: "Fixture Cutover Password 2026!",
      roleIds: ["admin"],
    });
    const login = await fetch(`${baseUrl}/api/staff/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "cutover-admin@example.test", password: "Fixture Cutover Password 2026!" }),
    });
    assert.equal(login.status, 200);
    staffCookie = (login.headers.get("set-cookie") || "").split(";", 1)[0];
    assert.match(staffCookie, /^ifixnow_staff_session=/);
    const tracking = await request("/api/bookings/ATA-20990101-ABC123/status");
    assert.equal(tracking.response.status, 200);
    assert.equal(tracking.body.status, "quality_check");
    assert.equal(tracking.body.messages.at(0).body, "Fixture message body");
    const staff = await request("/api/technician/bookings");
    assert.equal(staff.response.status, 200);
    assert.equal(staff.body.items[0].customer.name, "Fixture Import Customer");

    const replay = await runtime.services.persistence.createBooking({
      key: "fixture-import-key-001",
      fingerprint: "a".repeat(64),
      bookingInput: {},
      responseFactory: (booking) => ({ booking: { reference: booking.reference }, nextActions: [] }),
    });
    assert.equal(replay.status, "replay");
    assert.equal(replay.response.booking.reference, "ATA-20990101-ABC123");
    assert.equal(await readFile(join(sourceDir, "bookings.json"), "utf8"), sourceBefore);
  });

  it("reruns the import without duplicates and reconciles a PostgreSQL backup restore", async () => {
    const rerun = await runImport({
      mode: "apply",
      sourceDir,
      sourceDirExplicit: true,
      reportPath: join(root, "rerun.report.json"),
      backupDir: join(root, "json-backup-rerun"),
      confirmBackup: true,
      targetUrl: process.env.TEST_DATABASE_URL,
      pool: database.pool,
      schema: database.schema,
    });
    assert.equal(rerun.exitCode, 0);
    assert.ok(rerun.report.counts.existing >= 1);

    if (!tools.pg_dump || !tools.psql) return;
    const targetSchema = createTestSchemaName();
    try {
      const dump = await backupTestSchema({
        config: database.config,
        schema: database.schema,
        outputPath: join(root, "runtime.sql"),
        tools,
      });
      assert.equal(dump.status, "passed");
      const restored = await restoreTestSchema({
        config: database.config,
        dumpPath: dump.outputPath,
        sourceSchema: database.schema,
        targetSchema,
        tools,
      });
      assert.equal(restored.status, "passed");
      const counts = await reconcileSchemaCounts({
        rawPool: database.rawPool,
        sourceSchema: database.schema,
        targetSchema,
        tables: ["customers", "bookings", "booking_status_history", "messages", "admin_settings", "booking_idempotency_records"],
      });
      for (const value of Object.values(counts)) assert.equal(value.source, value.target);
    } finally {
      const { dropGeneratedTestSchema } = await import("../db/testDatabase.js");
      await dropGeneratedTestSchema({ rawPool: database.rawPool, schema: targetSchema });
    }
  });
});
