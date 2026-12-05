import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import { createDatabasePool } from "../pool.js";
import { databaseNameFromUrl, getDatabaseConfig, isClearlyTestDatabaseUrl } from "../config.js";
import { quoteIdentifier, runMigrations } from "../migrationRunner.js";
import { withTransaction } from "../transaction.js";
import { createPostgresRepositories } from "../../repositories/postgres/index.js";
import { createImportReport, finishImportReport, reportHasBlockingFindings, writeImportReport } from "./importReport.js";
import { createVerifiedBackup, loadJsonSources } from "./loadJsonSources.js";
import { transformBookings } from "./transformBookings.js";
import { transformIdempotency } from "./transformIdempotency.js";
import { transformMessages } from "./transformMessages.js";
import { transformSettings } from "./transformSettings.js";
import {
  ImportError,
  assertPathOutside,
  assertSafeIdentifier,
  cloneJson,
  stableStringify,
} from "./importUtils.js";

const REQUIRED_TABLES = [
  "schema_migrations",
  "customers",
  "bookings",
  "booking_status_history",
  "booking_idempotency_records",
  "messages",
  "admin_settings",
];

function targetInfo(targetUrl, { requireExplicitConfirmation = false, confirmProductionImport = false } = {}) {
  if (typeof targetUrl !== "string" || !targetUrl.trim()) {
    throw new ImportError("import_database_url_required", "Apply mode requires IMPORT_DATABASE_URL; no other database URL is accepted.");
  }
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new ImportError("invalid_import_database_url", "IMPORT_DATABASE_URL must be a PostgreSQL connection URL.");
  }
  if (!new Set(["postgres:", "postgresql:"]).has(parsed.protocol)) {
    throw new ImportError("invalid_import_database_url", "IMPORT_DATABASE_URL must use a PostgreSQL protocol.");
  }
  const databaseName = databaseNameFromUrl(targetUrl);
  const clearlyTest = isClearlyTestDatabaseUrl(targetUrl);
  if (requireExplicitConfirmation && !clearlyTest && !confirmProductionImport) {
    throw new ImportError("production_import_confirmation_required", "A non-test database requires --confirm-production-import.");
  }
  return { databaseName, clearlyTest };
}

function sourceSnapshot(input) {
  const device = input.device || {};
  const serviceArea = input.serviceArea || {};
  const estimate = input.estimate || {};
  return {
    reference: input.reference,
    status: input.status,
    customer: {
      name: input.customer.name,
      phone: input.customer.phone,
      email: input.customer.email || "",
    },
    device: {
      ...cloneJson(device),
      series: device.series || device.brand,
      releaseYear: Number.isInteger(Number(device.releaseYear)) ? Number(device.releaseYear) : 1900,
      turkeyMarketStatus: device.turkeyMarketStatus || "uncatalogued",
      aliases: Array.isArray(device.aliases) ? device.aliases : [],
      repairTier: device.repairTier || "standard",
      partsProfile: device.partsProfile || "stocked",
      active: device.active !== false,
    },
    issues: cloneJson(input.issues),
    customIssueContext: input.customIssueContext || null,
    serviceMethod: input.serviceMethod,
    serviceArea: {
      ...cloneJson(serviceArea),
      validFormat: serviceArea.validFormat ?? Boolean(serviceArea.postcode || serviceArea.provinceCode),
      serviceAvailable: serviceArea.serviceAvailable ?? false,
      serviceMethod: serviceArea.serviceMethod || input.serviceMethod,
      supportedMethods: Array.isArray(serviceArea.supportedMethods) ? serviceArea.supportedMethods : [],
      reason: serviceArea.reason || "Imported service-area snapshot.",
    },
    address: {
      line1: input.address?.line1 || input.address?.addressLine1 || "",
      line2: input.address?.line2 || input.address?.addressLine2 || "",
      city: input.address?.city || "",
      region: input.address?.region || "",
      postcode: input.address?.postcode || "",
    },
    appointment: cloneJson(input.appointment),
    estimate: {
      ...cloneJson(estimate),
      partsAvailability: ["in_stock", "limited_stock", "order_required", "unknown"].includes(estimate.partsAvailability)
        ? estimate.partsAvailability
        : estimate.partsAvailability === "available" || estimate.partsAvailability === "In Stock"
          ? "in_stock"
          : "unknown",
    },
    intake: cloneJson(input.intake),
    assignedTechnician: input.assignedTechnician || null,
    assignedStaffUserId: input.assignedStaffUserId || null,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    statusHistory: cloneJson(input.statusHistory),
  };
}

function targetSnapshot(input) {
  const device = input.device || {};
  const serviceArea = input.serviceArea || {};
  const estimate = input.estimate || {};
  return {
    reference: input.reference,
    status: input.status,
    customer: {
      name: input.customer?.name || "",
      phone: input.customer?.phone || "",
      email: input.customer?.email || "",
    },
    device: {
      ...cloneJson(device),
      series: device.series || device.brand,
      releaseYear: Number.isInteger(Number(device.releaseYear)) ? Number(device.releaseYear) : 1900,
      turkeyMarketStatus: device.turkeyMarketStatus || "uncatalogued",
      aliases: Array.isArray(device.aliases) ? device.aliases : [],
      repairTier: device.repairTier || "standard",
      partsProfile: device.partsProfile || "stocked",
      active: device.active !== false,
    },
    issues: cloneJson(input.issues),
    customIssueContext: input.customIssueContext || null,
    serviceMethod: input.serviceMethod,
    serviceArea: {
      ...cloneJson(serviceArea),
      validFormat: serviceArea.validFormat ?? Boolean(serviceArea.postcode || serviceArea.provinceCode),
      serviceAvailable: serviceArea.serviceAvailable ?? false,
      serviceMethod: serviceArea.serviceMethod || input.serviceMethod,
      supportedMethods: Array.isArray(serviceArea.supportedMethods) ? serviceArea.supportedMethods : [],
      reason: serviceArea.reason || "Imported service-area snapshot.",
    },
    address: {
      line1: input.address?.line1 || "",
      line2: input.address?.line2 || "",
      city: input.address?.city || "",
      region: input.address?.region || "",
      postcode: input.address?.postcode || "",
    },
    appointment: cloneJson(input.appointment),
    estimate: {
      ...cloneJson(estimate),
      partsAvailability: ["in_stock", "limited_stock", "order_required", "unknown"].includes(estimate.partsAvailability)
        ? estimate.partsAvailability
        : estimate.partsAvailability === "available" || estimate.partsAvailability === "In Stock"
          ? "in_stock"
          : "unknown",
    },
    intake: cloneJson(input.intake),
    assignedTechnician: input.assignedTechnician || null,
    assignedStaffUserId: input.assignedStaffUserId || null,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    statusHistory: (input.statusHistory || []).map(({ status, note, at, actor }) => ({ status, note, at, actor })),
  };
}

function sameBooking(source, target) {
  const sourceValue = sourceSnapshot(source);
  const targetValue = targetSnapshot(target);
  const sourceEstimate = sourceValue.estimate || {};
  const targetEstimate = targetValue.estimate || {};
  const estimateKeys = ["currency", "minPrice", "maxPrice", "timeEstimate", "partsAvailability", "issues", "warnings", "assumptions", "version", "validUntil", "manualAssessmentRequired", "estimatedMinutes"];
  const sourceComparable = {
    ...sourceValue,
    estimate: Object.fromEntries(estimateKeys.filter((key) => sourceEstimate[key] !== undefined).map((key) => [key, sourceEstimate[key]])),
  };
  const targetComparable = {
    ...targetValue,
    estimate: Object.fromEntries(estimateKeys.filter((key) => sourceEstimate[key] !== undefined).map((key) => [key, targetEstimate[key]])),
  };
  return stableStringify(sourceComparable) === stableStringify(targetComparable);
}

function sameMessage(source, target) {
  return stableStringify({
    id: source.id,
    bookingId: target.bookingId,
    conversationId: source.conversationId,
    channel: source.channel,
    direction: source.direction,
    messageType: source.messageType,
    senderRole: source.senderRole,
    senderLabel: source.senderLabel,
    body: source.body,
    externalMessageId: source.externalMessageId,
    status: source.status,
    dedupeKey: source.dedupeKey,
    replyToMessageId: source.replyToMessageId,
    createdAt: source.createdAt,
  }) === stableStringify({
    id: target.id,
    bookingId: target.bookingId,
    conversationId: target.conversationId,
    channel: target.channel,
    direction: target.direction,
    messageType: target.messageType,
    senderRole: target.senderRole,
    senderLabel: target.senderLabel,
    body: target.body,
    externalMessageId: target.externalMessageId,
    status: target.status,
    dedupeKey: target.dedupeKey,
    replyToMessageId: target.replyToMessageId,
    createdAt: target.createdAt,
  });
}

function sameSetting(source, target) {
  return stableStringify({
    value: source.value,
    valueType: source.valueType,
    isSecretReference: source.isSecretReference,
    secretReference: source.secretReference,
  }) === stableStringify({
    value: target.value,
    valueType: target.valueType,
    isSecretReference: target.isSecretReference,
    secretReference: target.secretReference,
  });
}

function sameIdempotency(source, target) {
  return source.fingerprint === target.fingerprint
    && source.status === target.status
    && source.bookingId === target.bookingId
    && source.bookingReference === target.bookingReference
    && stableStringify(source.response) === stableStringify(target.response);
}

async function setSearchPath(client, schema) {
  if (schema) await client.query(`SET search_path TO ${quoteIdentifier(assertSafeIdentifier(schema, "schema"))}`);
}

async function verifyTargetReadiness(pool, schema) {
  const client = await pool.connect();
  try {
    await setSearchPath(client, schema);
    const result = await client.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
      [REQUIRED_TABLES],
    );
    const present = new Set(result.rows.map((row) => row.table_name));
    const missing = REQUIRED_TABLES.filter((table) => !present.has(table));
    if (missing.length > 0) throw new ImportError("database_schema_incomplete", "The import target is missing required migrated tables.");
  } finally {
    client.release();
  }
}

function createTargetPool(targetUrl) {
  const config = getDatabaseConfig({
    purpose: "migration",
    env: { ...process.env, DATABASE_URL: targetUrl },
  });
  return createDatabasePool({ config });
}

function plannedCounts(report, bookings, messages, settings, idempotency) {
  report.counts.planned = bookings.records.length + messages.records.length + settings.records.length + idempotency.records.length;
  report.counts.source = report.counts.planned;
  report.source.recordCounts = {
    bookings: bookings.records.length,
    messages: messages.records.length,
    settings: settings.records.length,
    idempotency: idempotency.records.length,
  };
}

function reconciliationForDryRun(bookings, messages, settings, idempotency) {
  return {
    status: "not-run-dry-run",
    bookingReferences: { source: bookings.records.length, target: 0, missing: 0, unexpected: 0 },
    customers: { touched: bookings.records.length },
    statusHistory: { source: bookings.records.reduce((sum, item) => sum + item.input.statusHistory.length, 0), target: 0 },
    messages: { source: messages.records.length, target: 0 },
    settings: { source: settings.records.length, target: 0 },
    idempotency: { source: idempotency.records.length, target: 0 },
    orphanForeignKeys: 0,
    estimateCurrencyMismatches: 0,
    statusHistoryMismatches: 0,
  };
}

async function importIntoPostgres({ pool, schema, bookings, messages, settings, idempotency, report }) {
  const targetBySource = new Map();
  const bookingResults = [];
  const messageResults = [];
  const settingResults = [];
  const idempotencyResults = [];
  const stats = { actual: 0, existing: 0, customers: 0, history: 0, messages: 0, settings: 0, idempotency: 0 };

  await withTransaction(pool, async (client) => {
    await setSearchPath(client, schema);
    const repositories = createPostgresRepositories({ client });
    const bookingRepository = repositories.bookingRepository;
    const messageRepository = repositories.messageRepository;
    const settingsRepository = repositories.settingsRepository;
    const idempotencyRepository = repositories.idempotencyRepository;

    for (const candidate of bookings.records) {
      let existing = await bookingRepository.findBookingByReference(candidate.input.reference);
      if (!existing && candidate.input.id) existing = await bookingRepository.findBookingById(candidate.input.id);
      if (existing) {
        if (existing.reference !== candidate.input.reference || !sameBooking(candidate.input, existing)) {
          throw new ImportError("existing_booking_conflict", "An existing booking differs from the source; no overwrite was performed.");
        }
        stats.existing += 1;
        stats.history += existing.statusHistory.length;
        targetBySource.set(candidate, existing);
        bookingResults.push({ candidate, target: existing, state: "existing" });
      } else {
        const created = await bookingRepository.createBooking(candidate.input);
        stats.actual += 1;
        stats.customers += 1;
        stats.history += created.statusHistory.length;
        targetBySource.set(candidate, created);
        bookingResults.push({ candidate, target: created, state: "created" });
      }
    }

    for (const candidate of messages.records) {
      const booking = targetBySource.get(candidate.bookingSource);
      if (!booking) throw new ImportError("message_booking_not_found", "A message could not be attached to an imported booking.");
      const input = { ...candidate.input, bookingId: booking.id };
      let existing = await messageRepository.findMessageById(input.id);
      if (!existing) existing = await messageRepository.findByDeduplicationKey("website", input.dedupeKey);
      if (existing) {
        if (!sameMessage(input, existing)) throw new ImportError("existing_message_conflict", "An existing message differs from the source; no overwrite was performed.");
        stats.existing += 1;
        messageResults.push({ candidate, target: existing, state: "existing" });
      } else {
        const created = await messageRepository.createMessage(input);
        stats.actual += 1;
        stats.messages += 1;
        messageResults.push({ candidate, target: created, state: "created" });
      }
    }

    for (const candidate of settings.records) {
      const existing = await settingsRepository.getSetting(candidate.input.key);
      if (existing) {
        if (!sameSetting(candidate.input, existing)) throw new ImportError("existing_setting_conflict", "An existing setting differs from the source; no overwrite was performed.");
        stats.existing += 1;
        settingResults.push({ candidate, target: existing, state: "existing" });
      } else {
        const created = await settingsRepository.upsertSetting(candidate.input);
        stats.actual += 1;
        stats.settings += 1;
        settingResults.push({ candidate, target: created, state: "created" });
      }
    }

    for (const candidate of idempotency.records) {
      let targetBooking = null;
      if (candidate.input.bookingReference) {
        targetBooking = bookings.records
          .map((bookingCandidate) => targetBySource.get(bookingCandidate))
          .find((booking) => booking?.reference === candidate.input.bookingReference) || null;
        if (!targetBooking) targetBooking = await bookingRepository.findBookingByReference(candidate.input.bookingReference);
      }
      if (!targetBooking && candidate.input.bookingId) {
        targetBooking = bookings.records
          .map((bookingCandidate) => targetBySource.get(bookingCandidate))
          .find((booking) => booking?.id === candidate.input.bookingId) || null;
        if (!targetBooking) targetBooking = await bookingRepository.findBookingById(candidate.input.bookingId);
      }
      if (!targetBooking) throw new ImportError("orphan_completed_idempotency", "A completed idempotency record does not resolve to an authoritative booking.");
      const desired = {
        ...candidate.input,
        bookingId: targetBooking.id,
        bookingReference: targetBooking.reference,
      };
      const existing = await idempotencyRepository.findByKey(desired.key);
      if (existing) {
        if (!sameIdempotency(desired, existing)) throw new ImportError("existing_idempotency_conflict", "An existing idempotency record differs from the source; no overwrite was performed.");
        stats.existing += 1;
        idempotencyResults.push({ candidate, target: existing, state: "existing" });
        continue;
      }
      const reservation = await idempotencyRepository.reserve({
        key: desired.key,
        fingerprint: desired.fingerprint,
        expiresAt: desired.expiresAt,
      });
      if (reservation.status !== "reserved") throw new ImportError("idempotency_reservation_conflict", "An idempotency reservation could not be safely created.");
      const created = await idempotencyRepository.markCompleted({
        key: desired.key,
        fingerprint: desired.fingerprint,
        response: desired.response,
        bookingId: desired.bookingId,
        bookingReference: desired.bookingReference,
      });
      stats.actual += 1;
      stats.idempotency += 1;
      idempotencyResults.push({ candidate, target: created, state: "created" });
    }

    const sourceReferences = new Set(bookings.records.map((item) => item.input.reference));
    const targetReferences = new Set(bookingResults.map((item) => item.target.reference));
    const missing = [...sourceReferences].filter((reference) => !targetReferences.has(reference));
    const unexpected = [...targetReferences].filter((reference) => !sourceReferences.has(reference));
    if (missing.length || unexpected.length) throw new ImportError("booking_reconciliation_failed", "Booking reference reconciliation did not match the validated source.");
    report.reconciliation = {
      status: "reconciled",
      bookingReferences: { source: sourceReferences.size, target: targetReferences.size, missing: missing.length, unexpected: unexpected.length },
      customers: { touched: bookingResults.length },
      statusHistory: { source: bookings.records.reduce((sum, item) => sum + item.input.statusHistory.length, 0), target: stats.history },
      messages: { source: messages.records.length, target: messageResults.length },
      settings: { source: settings.records.length, target: settingResults.length },
      idempotency: { source: idempotency.records.length, target: idempotencyResults.length },
      orphanForeignKeys: 0,
      estimateCurrencyMismatches: 0,
      statusHistoryMismatches: 0,
    };
  });
  return stats;
}

async function persistReport(report, reportPath) {
  if (!reportPath) return null;
  try {
    await writeImportReport(report, reportPath);
    return reportPath;
  } catch (error) {
    throw new ImportError("report_write_failed", "The machine-readable import report could not be written.", { blocking: true, cause: error });
  }
}

export async function runImport({
  mode = "dry-run",
  sourceDir,
  sourceDirExplicit = false,
  reportPath,
  backupDir,
  confirmBackup = false,
  targetUrl,
  confirmProductionImport = false,
  batchId = `json-import-${randomUUID()}`,
  pool: providedPool,
  schema,
} = {}) {
  if (!new Set(["dry-run", "apply"]).has(mode)) throw new ImportError("invalid_import_mode", "Import mode must be dry-run or apply.");
  const resolvedSourceDir = resolve(sourceDir || "server/storage");
  if (reportPath) assertPathOutside(resolvedSourceDir, reportPath, "report_inside_source");
  if (mode === "apply") {
    if (!sourceDirExplicit) throw new ImportError("explicit_source_required", "Apply mode requires an explicit --source-dir.");
    if (!confirmBackup) throw new ImportError("backup_confirmation_required", "Apply mode requires --confirm-backup.");
    targetInfo(targetUrl, { requireExplicitConfirmation: true, confirmProductionImport });
  }
  const report = createImportReport({ batchId, mode, sourceDir: resolvedSourceDir });
  let pool = providedPool;
  let ownsPool = false;
  try {
    const sources = await loadJsonSources({ sourceDir: resolvedSourceDir, report });
    const bookings = transformBookings({ bookings: sources.bookings, report });
    const messages = transformMessages({ bookings: bookings.records, report });
    const idempotency = transformIdempotency({ records: sources.idempotency, report });
    const settings = transformSettings({ settings: sources.settings, report });
    plannedCounts(report, bookings, messages, settings, idempotency);
    if (reportHasBlockingFindings(report)) {
      finishImportReport(report, "blocked", reconciliationForDryRun(bookings, messages, settings, idempotency));
      const writtenReportPath = await persistReport(report, reportPath);
      return { exitCode: 1, report, reportPath: writtenReportPath };
    }

    if (mode === "dry-run") {
      if (targetUrl) targetInfo(targetUrl);
      finishImportReport(report, "dry-run-valid", reconciliationForDryRun(bookings, messages, settings, idempotency));
      const writtenReportPath = await persistReport(report, reportPath);
      return { exitCode: 0, report, reportPath: writtenReportPath };
    }

    const backup = await createVerifiedBackup({ sourceDir: resolvedSourceDir, backupDir, files: sources.files, batchId });
    report.backup = {
      directoryName: basename(backup.directory),
      manifestFile: "manifest.json",
      files: Object.keys(backup.manifest.files),
    };
    if (!pool) {
      pool = createTargetPool(targetUrl);
      ownsPool = true;
    }
    await runMigrations({ pool, schema });
    await verifyTargetReadiness(pool, schema);
    const stats = await importIntoPostgres({ pool, schema, bookings, messages, settings, idempotency, report });
    report.counts.actual = stats.actual;
    report.counts.existing = stats.existing;
    finishImportReport(report, "applied", report.reconciliation);
    const writtenReportPath = await persistReport(report, reportPath);
    return { exitCode: 0, report, reportPath: writtenReportPath };
  } catch (error) {
    const safeCode = error instanceof ImportError ? error.code : "import_failed";
    report.counts.actual = 0;
    finishImportReport(report, "failed", {
      ...report.reconciliation,
      status: "failed",
      failureCode: safeCode,
    });
    let writtenReportPath = null;
    if (reportPath) {
      try {
        writtenReportPath = await persistReport(report, reportPath);
      } catch {
        writtenReportPath = null;
      }
    }
    return { exitCode: 1, report, reportPath: writtenReportPath, error, errorCode: safeCode };
  } finally {
    if (ownsPool && pool) await pool.end().catch(() => undefined);
  }
}

export { sameBooking, sameIdempotency, sameMessage, sameSetting, targetInfo };
