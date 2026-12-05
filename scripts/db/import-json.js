#!/usr/bin/env node

import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runImport } from "../../server/db/import/importRunner.js";
import { safeErrorCode } from "../../server/db/import/importUtils.js";

function parseArgs(argv) {
  const args = {
    mode: "dry-run",
    sourceDir: resolve("server/storage"),
    sourceDirExplicit: false,
    reportPath: null,
    backupDir: null,
    confirmBackup: false,
    confirmProductionImport: false,
    batchId: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run") {
      if (args.mode === "apply") throw new Error("Choose only one import mode.");
      args.mode = "dry-run";
    } else if (argument === "--apply") {
      if (args.mode === "dry-run" && argv.includes("--dry-run")) throw new Error("Choose only one import mode.");
      args.mode = "apply";
    } else if (argument === "--confirm-backup") {
      args.confirmBackup = true;
    } else if (argument === "--confirm-production-import") {
      args.confirmProductionImport = true;
    } else if (["--source-dir", "--report", "--backup-dir", "--batch-id"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`${argument} requires a value.`);
      index += 1;
      if (argument === "--source-dir") {
        args.sourceDir = resolve(value);
        args.sourceDirExplicit = true;
      } else if (argument === "--report") {
        args.reportPath = resolve(value);
      } else if (argument === "--backup-dir") {
        args.backupDir = resolve(value);
      } else {
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(value)) throw new Error("--batch-id must use a safe identifier.");
        args.batchId = value;
      }
    } else {
      throw new Error(`Unknown import option: ${argument}`);
    }
  }
  return args;
}

function defaultReportPath(batchId) {
  return join(tmpdir(), "ifixnow-json-import", `${batchId}.report.json`);
}

function printSummary(result, reportPath) {
  const counts = result.report?.counts || {};
  const mode = result.report?.mode || "unknown";
  console.log(`JSON import ${mode}: result=${result.report?.result || "failed"} batch=${result.report?.batchId || "unknown"}`);
  console.log(`records: planned=${counts.planned || 0} actual=${counts.actual || 0} existing=${counts.existing || 0} conflicts=${counts.conflict || 0} invalid=${counts.invalid || 0}`);
  if (reportPath) console.log(`report: ${reportPath}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const batchId = args.batchId || `json-import-${randomUUID()}`;
  const reportPath = args.reportPath || defaultReportPath(batchId);
  if (args.mode === "apply" && !args.backupDir) throw new Error("Apply mode requires --backup-dir.");
  const result = await runImport({
    ...args,
    batchId,
    reportPath,
    targetUrl: process.env.IMPORT_DATABASE_URL,
  });
  printSummary(result, result.reportPath || reportPath);
  if (result.exitCode !== 0) {
    console.error(`JSON import stopped: ${result.errorCode || safeErrorCode(result.error)}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`JSON import stopped: ${safeErrorCode(error)}`);
  process.exitCode = 1;
});
