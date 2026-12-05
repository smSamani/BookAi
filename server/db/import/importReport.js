import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { FINDING_CATEGORIES } from "./importUtils.js";
import { redactSensitiveText } from "../../security/redaction.js";

export function createImportReport({ batchId, mode } = {}) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    batchId,
    mode,
    startedAt: now,
    endedAt: null,
    source: {
      directoryName: "source",
      files: {},
      recordCounts: { bookings: 0, messages: 0, settings: 0, idempotency: 0 },
    },
    counts: {
      source: 0,
      valid: 0,
      warning: 0,
      skipped: 0,
      duplicate: 0,
      conflict: 0,
      invalid: 0,
      blocked: 0,
      planned: 0,
      actual: 0,
      existing: 0,
    },
    findings: [],
    reconciliation: {
      status: "not-run",
      bookingReferences: { source: 0, target: 0, missing: 0, unexpected: 0 },
      customers: { touched: 0 },
      statusHistory: { source: 0, target: 0 },
      messages: { source: 0, target: 0 },
      settings: { source: 0, target: 0 },
      idempotency: { source: 0, target: 0 },
      orphanForeignKeys: 0,
      estimateCurrencyMismatches: 0,
      statusHistoryMismatches: 0,
    },
    backup: null,
    result: "pending",
  };
}

export function addFinding(report, {
  category,
  code,
  source = null,
  recordLabel = null,
  message,
  blocking = false,
} = {}) {
  if (!FINDING_CATEGORIES.includes(category)) throw new TypeError(`Unknown import finding category: ${category}`);
  report.counts[category] += 1;
  if (blocking && category !== "blocked") report.counts.blocked += 1;
  report.findings.push({
    category,
    code: redactSensitiveText(code),
    source: source === null ? null : redactSensitiveText(source),
    recordLabel: recordLabel === null ? null : redactSensitiveText(recordLabel),
    message: redactSensitiveText(message),
  });
  if (blocking) report.blocking = true;
  return report;
}

export function setSourceFile(report, filename, metadata) {
  report.source.files[filename] = {
    exists: Boolean(metadata?.exists),
    bytes: metadata?.exists ? metadata.bytes : 0,
    sha256: metadata?.exists ? metadata.sha256 : null,
    optional: Boolean(metadata?.optional),
  };
}

export function finishImportReport(report, result, reconciliation = undefined) {
  report.endedAt = new Date().toISOString();
  report.result = result;
  if (reconciliation) report.reconciliation = reconciliation;
  delete report.blocking;
  return report;
}

export async function writeImportReport(report, reportPath) {
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  return reportPath;
}

export function reportHasBlockingFindings(report) {
  return Boolean(report.blocking) || report.counts.blocked > 0 || report.counts.conflict > 0 || report.counts.invalid > 0;
}
