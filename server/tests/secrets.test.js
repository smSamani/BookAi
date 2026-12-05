import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecretConfig, SecretConfigurationError } from "../config/secrets.js";
import { resolveRuntimeConfig } from "../config/runtime.js";
import { getDatabaseConfig } from "../db/config.js";
import { createImportReport } from "../db/import/importReport.js";
import { transformSettings } from "../db/import/transformSettings.js";
import { redactError, redactHeaders, redactSensitive, redactSensitiveText } from "../security/redaction.js";
import {
  getAiRuntimeSettings,
  publicAdminSettings,
  resetAdminSettingsPath,
  setAdminSettingsPathForTests,
  updateAiSettings,
  updateCoverage,
} from "../services/adminSettingsStore.js";
import { validateSecretReference, validateSettingInput } from "../repositories/settingsValidation.js";
import { adminSettingsResponseSchema } from "../../shared/contracts/index.js";
import { migrationPlanFromAudit, scanSecretFiles } from "../../scripts/security/secret-audit-lib.js";

test("secret configuration accepts injected values and exposes only safe metadata", () => {
  const secrets = createSecretConfig({
    env: { GEMINI_API_KEY: "fixture-provider-secret", OPENAI_API_KEY: "" },
  });
  assert.equal(secrets.getProviderSecret("gemini"), "fixture-provider-secret");
  assert.equal(secrets.describeProvider("gemini").source, "environment");
  assert.equal(secrets.describeProvider("gemini").reference, "GEMINI_API_KEY");
  assert.equal(JSON.stringify(secrets).includes("fixture-provider-secret"), false);
  assert.throws(
    () => createSecretConfig({ env: { GEMINI_API_KEY: "   " }, required: ["GEMINI_API_KEY"] }),
    (error) => error instanceof SecretConfigurationError && error.code === "secret_configuration_required",
  );
  assert.throws(
    () => createSecretConfig({ env: { GEMINI_API_KEY: "test" }, productionLike: true }),
    /placeholder/,
  );
  assert.throws(
    () => createSecretConfig({ env: { GEMINI_API_KEY: "x".repeat(4_097) } }),
    /too long/,
  );
});

test("runtime and database diagnostics do not serialize provider or database credentials", () => {
  const runtime = resolveRuntimeConfig({
    env: { NODE_ENV: "development", PERSISTENCE_DRIVER: "json", GEMINI_API_KEY: "fixture-provider-secret" },
  });
  assert.doesNotMatch(JSON.stringify(runtime), /fixture-provider-secret/);
  const database = getDatabaseConfig({
    env: {
      DATABASE_URL: "postgresql://fixture_user:fixture_password@127.0.0.1:5432/ifixnow_dev",
      DATABASE_SSL: "disable",
    },
  });
  assert.equal(database.connectionString.includes("fixture_password"), true);
  assert.doesNotMatch(JSON.stringify(database), /fixture_password|postgresql:\/\//);
});

test("settings accept safe references but never return or persist provider values", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ifixnow-secrets-settings-"));
  const settingsPath = join(directory, "admin-settings.json");
  const env = { GEMINI_API_KEY: "fixture-provider-secret", OPENAI_API_KEY: "" };
  const secrets = createSecretConfig({ env });
  setAdminSettingsPathForTests(settingsPath);
  try {
    const initial = publicAdminSettings({ env, secrets });
    await assert.rejects(readFile(settingsPath, "utf8"), { code: "ENOENT" });
    adminSettingsResponseSchema.parse(initial);
    assert.equal(initial.ai.geminiKeyConfigured, true);
    assert.equal(initial.ai.geminiSecretReference, "GEMINI_API_KEY");
    assert.equal("geminiKeyPreview" in initial.ai, false);
    assert.doesNotMatch(JSON.stringify(initial), /fixture-provider-secret/);

    updateAiSettings({ geminiSecretReference: "prod/ifixnow/gemini-api-key" }, { env });
    const stored = JSON.parse(await readFile(settingsPath, "utf8"));
    assert.equal(stored.ai.geminiSecretReference, "prod/ifixnow/gemini-api-key");
    assert.equal("geminiApiKey" in stored.ai, false);
    assert.doesNotMatch(JSON.stringify(stored), /fixture-provider-secret/);
    assert.equal(getAiRuntimeSettings({ env, secrets }).apiKey, "fixture-provider-secret");

    assert.throws(
      () => updateAiSettings({ geminiApiKey: "fixture-provider-secret" }, { env }),
      /Plaintext provider secrets/,
    );
    assert.throws(() => validateSecretReference("../escape"), /safe|valid/);
    assert.throws(() => validateSettingInput({ key: "ai.gemini-api-key", value: {}, isSecretReference: true, secretReference: "https://user:pass@example.test/key" }), /safe|valid/);
  } finally {
    resetAdminSettingsPath();
    await rm(directory, { recursive: true, force: true });
  }
});

test("legacy JSON plaintext is reported and protected from destructive settings writes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ifixnow-secrets-legacy-"));
  const settingsPath = join(directory, "admin-settings.json");
  const legacy = { ai: { provider: "gemini", geminiApiKey: "fixture-provider-secret", openaiApiKey: "" }, coverage: { areas: [] }, pricing: {} };
  await writeFile(settingsPath, `${JSON.stringify(legacy)}\n`, "utf8");
  setAdminSettingsPathForTests(settingsPath);
  try {
    const publicSettings = publicAdminSettings({ env: {}, secrets: createSecretConfig({ env: {} }) });
    assert.equal(publicSettings.ai.geminiKeyConfigured, false);
    assert.equal(publicSettings.ai.secretSource.gemini, "legacy-json");
    assert.doesNotMatch(JSON.stringify(publicSettings), /fixture-provider-secret/);
    assert.throws(() => updateCoverage({ areas: [] }), /manual migration/);
    assert.equal(await readFile(settingsPath, "utf8"), `${JSON.stringify(legacy)}\n`);
  } finally {
    resetAdminSettingsPath();
    await rm(directory, { recursive: true, force: true });
  }
});

test("redaction is recursive, cycle-safe, and keeps diagnostics useful", () => {
  const circular = { password: "fixture-provider-secret", nested: { apiKey: "fixture-provider-secret", ok: "fixture value" } };
  circular.self = circular;
  const redacted = redactSensitive(circular);
  assert.equal(redacted.password, "[redacted]");
  assert.equal(redacted.nested.apiKey, "[redacted]");
  assert.equal(redacted.nested.ok, "fixture value");
  assert.equal(redacted.self, "[redacted: circular reference]");
  assert.equal(circular.password, "fixture-provider-secret");
  assert.equal(redactHeaders({ Authorization: "Bearer fixture-provider-secret", "Content-Type": "application/json" }).Authorization, "[redacted]");
  assert.doesNotMatch(redactSensitiveText("postgresql://fixture:fixture-password@localhost/ifixnow"), /fixture-password/);
  assert.doesNotMatch(redactError(new Error("provider failed with Bearer fixture-provider-secret")).message, /fixture-provider-secret/);
});

test("JSON import preserves safe references and reports no secret material", () => {
  const report = createImportReport({ batchId: "fixture-secret-import", mode: "dry-run" });
  const result = transformSettings({
    settings: { ai: { geminiSecretReference: "GEMINI_API_KEY", geminiApiKey: "fixture-provider-secret" } },
    report,
  });
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].input.isSecretReference, true);
  assert.ok(report.findings.some((finding) => finding.code === "valid_secret_reference"));
  assert.ok(report.findings.some((finding) => finding.code === "plaintext_secret_setting"));
  assert.doesNotMatch(JSON.stringify(report), /fixture-provider-secret/);
});

test("secret scanner detects blocking findings without printing values and produces a manual plan", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ifixnow-secret-audit-"));
  await mkdir(join(directory, "server", "config"), { recursive: true });
  await writeFile(join(directory, "server", "config", "unsafe.json"), JSON.stringify({ apiKey: "synthetic-secret-value-123456789" }), "utf8");
  await writeFile(join(directory, ".env.example"), "GEMINI_API_KEY=\n", "utf8");
  try {
    const audit = scanSecretFiles({ root: directory });
    assert.ok(audit.findings.some((finding) => finding.category === "secret-bearing-key" && finding.blocking));
    assert.doesNotMatch(JSON.stringify(audit), /synthetic-secret-value-123456789/);
    const plan = migrationPlanFromAudit(audit);
    assert.equal(plan.destructiveChangesPerformed, false);
    assert.equal(plan.providerContacted, false);
    assert.ok(plan.entries.length > 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
