import { addFinding } from "./importReport.js";
import { cloneJson, isPlainObject } from "./importUtils.js";
import { validateSettingInput } from "../../repositories/settingsValidation.js";

const SAFE_SETTING_PATHS = Object.freeze([
  ["ai", "provider", "ai.provider"],
  ["ai", "geminiModel", "ai.gemini-model"],
  ["ai", "openaiModel", "ai.openai-model"],
  ["coverage", "areas", "coverage.areas"],
  ["pricing", "repairIssues", "pricing.repair-issues"],
  ["pricing", "customDevices", "pricing.custom-devices"],
  ["pricing", "devicePricing", "pricing.device-pricing"],
]);
const SECRET_SETTING_PATHS = Object.freeze([
  ["ai", "geminiApiKey", "ai.gemini-api-key"],
  ["ai", "openaiApiKey", "ai.openai-api-key"],
  ["ai", "geminiSecretReference", "ai.gemini-api-key"],
  ["ai", "openaiSecretReference", "ai.openai-api-key"],
]);
const PLAINTEXT_SECRET_KEYS = new Set(["geminiApiKey", "openaiApiKey", "apiKey", "password", "token"]);

function readPath(source, parts) {
  let current = source;
  for (const part of parts) {
    if (!isPlainObject(current) || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

function isSecretReference(value) {
  return isPlainObject(value) && Object.keys(value).length === 1 && typeof (value.secretReference || value.reference) === "string";
}

function secretReferenceForValue(field, value) {
  if (field.endsWith("SecretReference") && typeof value === "string") return value;
  if (isSecretReference(value)) return value.secretReference || value.reference;
  return null;
}

export function transformSettings({ settings, report, source = "admin-settings.json" } = {}) {
  const records = [];
  if (!isPlainObject(settings)) {
    addFinding(report, { category: "invalid", code: "invalid_settings_object", source, recordLabel: "settings", message: "The settings source is not an object.", blocking: true });
    return { records };
  }
  for (const [section, field, key] of SAFE_SETTING_PATHS) {
    const value = readPath(settings, [section, field]);
    if (value === undefined) continue;
    const label = key;
    try {
      if (isSecretReference(value)) {
        const secretReference = value.secretReference || value.reference;
        const normalized = validateSettingInput({ key, value: {}, isSecretReference: true, secretReference });
        records.push({ input: normalized, sourceLabel: label, sourceFingerprint: JSON.stringify(normalized) });
        addFinding(report, { category: "valid", code: "valid_secret_reference", source, recordLabel: label, message: "An explicit secret reference was preserved without copying secret material." });
      } else {
        const normalized = validateSettingInput({ key, value: cloneJson(value) });
        records.push({ input: normalized, sourceLabel: label, sourceFingerprint: JSON.stringify(normalized) });
        addFinding(report, { category: "valid", code: "valid_safe_setting", source, recordLabel: label, message: "A non-secret setting passed import validation." });
      }
    } catch {
      addFinding(report, { category: "invalid", code: "invalid_safe_setting", source, recordLabel: label, message: "A selected non-secret setting failed repository validation.", blocking: true });
    }
  }

  const importedSecretKeys = new Set();
  for (const [section, field, key] of SECRET_SETTING_PATHS) {
    const value = readPath(settings, [section, field]);
    if (value === undefined) continue;
    const secretReference = secretReferenceForValue(field, value);
    if (!secretReference) continue;
    try {
      const normalized = validateSettingInput({ key, value: {}, isSecretReference: true, secretReference });
      const fingerprint = JSON.stringify(normalized);
      if (!importedSecretKeys.has(fingerprint)) {
        records.push({ input: normalized, sourceLabel: key, sourceFingerprint: fingerprint });
        importedSecretKeys.add(fingerprint);
      }
      addFinding(report, { category: "valid", code: "valid_secret_reference", source, recordLabel: key, message: "An explicit secret reference was preserved without copying secret material." });
    } catch {
      addFinding(report, { category: "invalid", code: "invalid_secret_reference", source, recordLabel: key, message: "A secret reference failed repository validation.", blocking: true });
    }
  }

  for (const [section, value] of Object.entries(settings)) {
    if (!isPlainObject(value)) continue;
    for (const key of Object.keys(value)) {
      const fieldValue = value[key];
      const safeReference = (key === "geminiApiKey" || key === "openaiApiKey") && isSecretReference(fieldValue);
      if (PLAINTEXT_SECRET_KEYS.has(key) && !safeReference) {
        addFinding(report, { category: "skipped", code: "plaintext_secret_setting", source, recordLabel: `${section}.${key}`, message: "A plaintext provider secret was skipped and was not copied to PostgreSQL." });
      }
    }
  }
  return { records };
}
