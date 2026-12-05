import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createIsolatedTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { createVerifiedBackup, loadJsonSources } from "../db/import/loadJsonSources.js";
import { createImportReport } from "../db/import/importReport.js";
import { runImport, targetInfo } from "../db/import/importRunner.js";
import { transformBookings } from "../db/import/transformBookings.js";
import { transformIdempotency } from "../db/import/transformIdempotency.js";
import { transformMessages } from "../db/import/transformMessages.js";
import { transformSettings } from "../db/import/transformSettings.js";
import { isClearlyTestDatabaseUrl } from "../db/config.js";

const fixtureDir = fileURLToPath(new URL("./fixtures/json-import/valid/", import.meta.url));

async function tempDirectory(prefix = "ifixnow-json-import-test-") {
  return mkdtemp(join(tmpdir(), prefix));
}

async function copyFixture() {
  const directory = await tempDirectory();
  await cp(fixtureDir, directory, { recursive: true });
  return directory;
}

async function readFixture(name) {
  return JSON.parse(await readFile(join(fixtureDir, name), "utf8"));
}

test("JSON source loading records checksums and leaves source files unchanged", async () => {
  const sourceDir = await copyFixture();
  try {
    const before = await readFile(join(sourceDir, "bookings.json"), "utf8");
    const report = createImportReport({ batchId: "test-source", mode: "dry-run", sourceDir });
    const sources = await loadJsonSources({ sourceDir, report });
    assert.equal(sources.bookings.length, 1);
    assert.equal(report.source.files["bookings.json"].bytes, Buffer.byteLength(before));
    assert.match(report.source.files["bookings.json"].sha256, /^[0-9a-f]{64}$/);
    assert.equal(await readFile(join(sourceDir, "bookings.json"), "utf8"), before);
    await rm(join(sourceDir, "booking-idempotency.json"));
    const missingOptional = await loadJsonSources({ sourceDir });
    assert.equal(missingOptional.idempotency.length, 0);
  } finally {
    await rm(sourceDir, { recursive: true, force: true });
  }
});

test("verified backup copies only the fixed source files and writes a checksum manifest", async () => {
  const sourceDir = await copyFixture();
  const root = await tempDirectory("ifixnow-json-import-backup-");
  const backupDir = join(root, "backup");
  try {
    const report = createImportReport({ batchId: "test-backup", mode: "apply", sourceDir });
    const sources = await loadJsonSources({ sourceDir, report });
    const backup = await createVerifiedBackup({ sourceDir, backupDir, files: sources.files, batchId: "test-backup" });
    const manifest = JSON.parse(await readFile(backup.manifestPath, "utf8"));
    assert.equal(manifest.batchId, "test-backup");
    assert.deepEqual(Object.keys(manifest.files).sort(), ["admin-settings.json", "booking-idempotency.json", "bookings.json"]);
    assert.equal(await readFile(join(backupDir, "bookings.json"), "utf8"), await readFile(join(sourceDir, "bookings.json"), "utf8"));
  } finally {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test("booking, website-message, idempotency, and settings transformations preserve safe data", async () => {
  const report = createImportReport({ batchId: "test-transform", mode: "dry-run", sourceDir: "/tmp/source" });
  const bookings = transformBookings({ bookings: await readFixture("bookings.json"), report });
  const messages = transformMessages({ bookings: bookings.records, report });
  const idempotency = transformIdempotency({ records: await readFixture("booking-idempotency.json"), bookings: bookings.records, report });
  const settings = transformSettings({ settings: await readFixture("admin-settings.json"), report });
  assert.equal(bookings.records.length, 1);
  assert.equal(messages.records.length, 2);
  assert.equal(messages.records[0].input.channel, "website");
  assert.equal(messages.records[0].input.dedupeKey, "json-import-message:33333333-3333-4333-8333-333333333333");
  assert.equal(idempotency.records.length, 1);
  assert.equal(settings.records.length, 6);
  assert.ok(report.counts.skipped >= 2);
  assert.equal(report.counts.conflict, 0);
});

test("exact source duplicates collapse safely while stale processing locks are skipped", async () => {
  const booking = (await readFixture("bookings.json"))[0];
  const duplicateReport = createImportReport({ batchId: "test-duplicate", mode: "dry-run" });
  const duplicate = transformBookings({ bookings: [booking, JSON.parse(JSON.stringify(booking))], report: duplicateReport });
  assert.equal(duplicate.records.length, 1);
  assert.ok(duplicateReport.findings.some((finding) => finding.code === "duplicate_booking_reference_identical"));

  const lockReport = createImportReport({ batchId: "test-lock", mode: "dry-run" });
  const locks = transformIdempotency({
    records: [{
      key: "fixture-processing-key",
      fingerprint: "c".repeat(64),
      status: "processing",
      updatedAt: "2000-01-01T00:00:00.000Z",
    }],
    report: lockReport,
  });
  assert.equal(locks.records.length, 0);
  assert.ok(lockReport.findings.some((finding) => finding.code === "skipped_stale_processing"));
});

test("dry-run performs no database work, writes a safe report, and is rerun-readable", async () => {
  const sourceDir = await copyFixture();
  const root = await tempDirectory("ifixnow-json-import-report-");
  const reportPath = join(root, "dry-run.report.json");
  try {
    const before = await readFile(join(sourceDir, "bookings.json"), "utf8");
    const result = await runImport({ mode: "dry-run", sourceDir, reportPath });
    assert.equal(result.exitCode, 0);
    assert.equal(result.report.result, "dry-run-valid");
    assert.equal(result.report.counts.actual, 0);
    assert.equal(await readFile(join(sourceDir, "bookings.json"), "utf8"), before);
    const reportText = await readFile(reportPath, "utf8");
    assert.doesNotMatch(reportText, /Fixture Import Customer|fixture-phone|fixture@example\.invalid|Fixture message body|fixture-import-key-001/);
    assert.match(reportText, /"sha256": "[0-9a-f]{64}"/);
  } finally {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test("duplicate conflicts block dry-run without reaching a target", async () => {
  const sourceDir = await copyFixture();
  const root = await tempDirectory("ifixnow-json-import-conflict-");
  const reportPath = join(root, "conflict.report.json");
  try {
    const bookings = await readFixture("bookings.json");
    bookings.push({ ...bookings[0], status: "cancelled", statusHistory: [{ ...bookings[0].statusHistory[0], status: "cancelled" }] });
    await writeFile(join(sourceDir, "bookings.json"), `${JSON.stringify(bookings, null, 2)}\n`);
    const result = await runImport({ mode: "dry-run", sourceDir, reportPath });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.result, "blocked");
    assert.ok(result.report.findings.some((finding) => finding.code === "duplicate_booking_reference_conflict"));
    assert.equal(result.report.counts.actual, 0);
  } finally {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test("invalid completed idempotency records are blocked and plaintext secrets are never accepted", async () => {
  const report = createImportReport({ batchId: "test-invalid", mode: "dry-run", sourceDir: "/tmp/source" });
  const idempotency = transformIdempotency({
    records: [{ key: "orphan-key", fingerprint: "b".repeat(64), status: "completed", response: {} }],
    report,
  });
  const settings = transformSettings({ settings: { ai: { geminiApiKey: "fixture-value" } }, report });
  assert.equal(idempotency.records.length, 0);
  assert.equal(settings.records.length, 0);
  assert.ok(report.findings.some((finding) => finding.code === "orphan_completed_idempotency"));
  assert.ok(report.findings.some((finding) => finding.code === "plaintext_secret_setting"));
});

test("apply mode requires explicit source, backup, and safe target confirmations", async () => {
  const sourceDir = await copyFixture();
  const root = await tempDirectory("ifixnow-json-import-guards-");
  try {
    assert.throws(
      () => targetInfo("postgresql://user:pass@localhost/ifixnow", { requireExplicitConfirmation: true }),
      (error) => error.code === "production_import_confirmation_required",
    );
    assert.equal(isClearlyTestDatabaseUrl("postgresql://user:pass@localhost/ifixnow_test"), true);
    await assert.rejects(
      runImport({
        mode: "apply",
        sourceDir,
        sourceDirExplicit: true,
        reportPath: join(root, "guard.report.json"),
        backupDir: join(root, "backup"),
        confirmBackup: true,
      }),
      (error) => error.code === "import_database_url_required",
    );
  } finally {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

const integrationEnabled = (Boolean(process.env.TEST_DATABASE_URL) && isClearlyTestDatabaseUrl(process.env.TEST_DATABASE_URL))
  || isStrictPostgresTests(process.env);

test("apply import commits and reruns without duplicate authoritative rows", { skip: !integrationEnabled }, async () => {
  const sourceDir = await copyFixture();
  const root = await tempDirectory("ifixnow-json-import-integration-");
  let database;
  try {
    database = await createIsolatedTestDatabase();
    const { pool, schema } = database;
    const first = await runImport({
      mode: "apply",
      sourceDir,
      sourceDirExplicit: true,
      reportPath: join(root, "first.report.json"),
      backupDir: join(root, "backup-first"),
      confirmBackup: true,
      targetUrl: process.env.TEST_DATABASE_URL,
      pool,
      schema,
    });
    assert.equal(first.exitCode, 0);
    const rollbackSource = join(root, "rollback-source");
    await cp(fixtureDir, rollbackSource, { recursive: true });
    const rollbackBookings = JSON.parse(await readFile(join(rollbackSource, "bookings.json"), "utf8"));
    const newBooking = JSON.parse(JSON.stringify(rollbackBookings[0]));
    newBooking.id = "55555555-5555-4555-8555-555555555555";
    newBooking.reference = "ATA-20990101-XYZ789";
    newBooking.customer.id = "66666666-6666-4666-8666-666666666666";
    newBooking.customer.name = "Fixture Rollback Customer";
    newBooking.customer.phone = "fixture-rollback-phone";
    newBooking.customer.email = "rollback@example.invalid";
    newBooking.messages = [];
    const conflictingBooking = JSON.parse(JSON.stringify(rollbackBookings[0]));
    conflictingBooking.status = "cancelled";
    conflictingBooking.statusHistory = [{ ...conflictingBooking.statusHistory[0], status: "cancelled" }];
    await writeFile(join(rollbackSource, "bookings.json"), `${JSON.stringify([newBooking, conflictingBooking], null, 2)}\n`);
    const failed = await runImport({
      mode: "apply",
      sourceDir: rollbackSource,
      sourceDirExplicit: true,
      reportPath: join(root, "rollback.report.json"),
      backupDir: join(root, "backup-rollback"),
      confirmBackup: true,
      targetUrl: process.env.TEST_DATABASE_URL,
      pool,
      schema,
    });
    assert.equal(failed.exitCode, 1);
    assert.equal(failed.errorCode, "existing_booking_conflict");
    const checkClient = await pool.connect();
    try {
      await checkClient.query(`SET search_path TO "${schema}"`);
      const rollbackCheck = await checkClient.query("SELECT id FROM bookings WHERE reference = $1", ["ATA-20990101-XYZ789"]);
      assert.equal(rollbackCheck.rowCount, 0);
    } finally {
      checkClient.release();
    }
    const second = await runImport({
      mode: "apply",
      sourceDir,
      sourceDirExplicit: true,
      reportPath: join(root, "second.report.json"),
      backupDir: join(root, "backup-second"),
      confirmBackup: true,
      targetUrl: process.env.TEST_DATABASE_URL,
      pool,
      schema,
    });
    assert.equal(second.exitCode, 0);
    assert.ok(second.report.counts.existing >= 1);
    assert.equal(second.report.reconciliation.status, "reconciled");
  } finally {
    if (database) await database.cleanup();
    await rm(sourceDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
