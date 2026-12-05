#!/usr/bin/env node
import { scanSecretFiles } from "./secret-audit-lib.js";

const strict = process.argv.includes("--strict");
const audit = scanSecretFiles({ strict });
const blocking = audit.findings.filter((entry) => entry.blocking);
const report = {
  schemaVersion: 1,
  scannedFiles: audit.scannedFiles,
  findings: audit.findings,
  blockingFindings: blocking.length,
  valuesPrinted: false,
  filesModified: false,
};
console.log(JSON.stringify(report, null, 2));
if (blocking.length > 0) process.exitCode = 1;
