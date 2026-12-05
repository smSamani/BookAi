#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  defaultReleaseGateOutputPath,
  parseReleaseGateArgs,
  runReleaseGate,
} from "./releaseGate.mjs";

const repositoryRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function printSummary(result) {
  console.log(`Release gate profile=${result.manifest.profile} status=${result.manifest.overallStatus}`);
  for (const gate of result.manifest.gates) {
    console.log(`${gate.status.toUpperCase()} ${gate.gateId} ${gate.reasonCode}`);
    if (gate.status === "failed" && Array.isArray(gate.observed?.failedTestFiles)) {
      for (const file of gate.observed.failedTestFiles) console.log(`  failing test file: ${file}`);
    }
  }
  console.log(`Evidence manifest: ${result.outputPath || "not written"}`);
}

async function main() {
  const args = parseReleaseGateArgs(process.argv.slice(2));
  const profile = args.profile || process.env.RELEASE_GATE_PROFILE;
  if (!profile) throw new Error("Release-gate profile is required; use --profile.");
  const result = await runReleaseGate({
    cwd: repositoryRoot,
    profile,
    declaredCommitSha: args.commit_sha || process.env.GITHUB_SHA || null,
    releaseVersion: args.release_version || process.env.APP_RELEASE_VERSION || process.env.GITHUB_SHA || null,
    evidenceFile: args.evidence_file || process.env.RELEASE_GATE_EVIDENCE_FILE || null,
    outputPath: args.output || process.env.RELEASE_GATE_OUTPUT || defaultReleaseGateOutputPath(),
  });
  printSummary(result);
  process.exitCode = result.exitCode;
}

main().catch((error) => {
  console.error(`Release gate could not run: ${error instanceof Error ? error.message : "invalid input"}`);
  process.exitCode = 2;
});
