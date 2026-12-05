import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { assertSafeTestStoragePath } from "../db/testSafety.js";
import { serviceAreas as defaultServiceAreas } from "../data/serviceAreas.js";
import { istanbulServiceAreas } from "../data/istanbulServiceAreas.js";
import {
  normalizeRepairIssueConfiguration,
  normalizeRepairIssueId,
  repairIssues as defaultRepairIssues,
} from "../data/repairIssues.js";
import { createSecretConfig } from "../config/secrets.js";
import { repositoryValidationError } from "../repositories/repositoryErrors.js";
import { validateSecretReference } from "../repositories/settingsValidation.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultSettingsPath = join(__dirname, "..", "storage", "admin-settings.json");
let settingsPath = defaultSettingsPath;

export function setAdminSettingsPathForTests(filePath) {
  settingsPath = assertSafeTestStoragePath(filePath);
}

export function resetAdminSettingsPath() {
  settingsPath = defaultSettingsPath;
}

const DEFAULT_SETTINGS = {
  ai: {
    provider: "gemini",
    geminiModel: "gemini-flash-lite-latest",
    openaiModel: "gpt-4o-mini",
  },
  coverage: {
    areas: defaultServiceAreas,
  },
  pricing: {
    repairIssues: defaultRepairIssues,
    customDevices: [],
    devicePricing: [],
  },
};

function ensureSettings() {
  mkdirSync(dirname(settingsPath), { recursive: true });
  if (!existsSync(settingsPath)) writeFileSync(settingsPath, `${JSON.stringify(DEFAULT_SETTINGS, null, 2)}\n`, "utf8");
}

function withIstanbulServiceAreas(areas = []) {
  const byCode = new Map(areas.map((area) => [area.provinceCode, area]));
  const mergedIstanbul = istanbulServiceAreas.map((area) => {
    const existing = byCode.get(area.provinceCode);
    return existing
      ? { ...area, supports: existing.supports, technicianCapacityPerDay: existing.technicianCapacityPerDay, pickupCapacityPerDay: existing.pickupCapacityPerDay }
      : area;
  });
  const nonIstanbul = areas.filter((area) => !String(area.provinceCode).startsWith("34:"));
  const postalIndex = nonIstanbul.findIndex((area) => area.provinceCode === "*");
  const insertAt = postalIndex === -1 ? nonIstanbul.length : postalIndex;
  return [...nonIstanbul.slice(0, insertAt), ...mergedIstanbul, ...nonIstanbul.slice(insertAt)];
}

function normalizeSecretReference(value) {
  if (!value) return null;
  const reference = typeof value === "string"
    ? value
    : value?.secretReference || value?.reference;
  return typeof reference === "string" && reference.trim() ? validateSecretReference(reference.trim()) : null;
}

function hasPlaintextProviderSecret(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function containsPlaintextSecret(value) {
  if (Array.isArray(value)) return value.some(containsPlaintextSecret);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => {
    if (/secretreference|secretsource|keysource/i.test(key)) return false;
    if (/(?:api[_-]?key|password|passwd|secret|token|private[_-]?key|access[_-]?key|client[_-]?secret)/i.test(key)) {
      return typeof child === "string" ? child.trim().length > 0 : child !== null && child !== undefined;
    }
    return containsPlaintextSecret(child);
  });
}

function normalizeAiSettings(rawAi = {}, env = process.env) {
  const geminiReference = normalizeSecretReference(rawAi.geminiSecretReference)
    || (rawAi.geminiApiKey && typeof rawAi.geminiApiKey === "object" ? normalizeSecretReference(rawAi.geminiApiKey) : null);
  const openaiReference = normalizeSecretReference(rawAi.openaiSecretReference)
    || (rawAi.openaiApiKey && typeof rawAi.openaiApiKey === "object" ? normalizeSecretReference(rawAi.openaiApiKey) : null);
  return {
    provider: rawAi.provider === "openai" ? "openai" : "gemini",
    geminiModel: String(rawAi.geminiModel || env.GEMINI_MODEL || DEFAULT_SETTINGS.ai.geminiModel).trim(),
    openaiModel: String(rawAi.openaiModel || DEFAULT_SETTINGS.ai.openaiModel).trim(),
    ...(geminiReference ? {
      geminiSecretReference: geminiReference,
    } : {}),
    ...(openaiReference ? {
      openaiSecretReference: openaiReference,
    } : {}),
  };
}

function mergeSettings(raw, env = process.env) {
  const rawAreas = raw?.coverage?.areas?.length ? raw.coverage.areas : DEFAULT_SETTINGS.coverage.areas;
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    ai: normalizeAiSettings(raw?.ai, env),
    coverage: {
      ...DEFAULT_SETTINGS.coverage,
      ...(raw?.coverage || {}),
      areas: withIstanbulServiceAreas(rawAreas),
    },
    pricing: {
      ...DEFAULT_SETTINGS.pricing,
      ...(raw?.pricing || {}),
      repairIssues: normalizeRepairIssueConfiguration(
        raw?.pricing?.repairIssues?.length ? raw.pricing.repairIssues : DEFAULT_SETTINGS.pricing.repairIssues,
      ),
      customDevices: raw?.pricing?.customDevices || [],
      devicePricing: raw?.pricing?.devicePricing || [],
    },
  };
}

function legacyProviderSecretState(rawAi = {}) {
  return {
    gemini: hasPlaintextProviderSecret(rawAi.geminiApiKey),
    openai: hasPlaintextProviderSecret(rawAi.openaiApiKey),
  };
}

function readSettingsSnapshot({ env = process.env } = {}) {
  ensureSettings();
  try {
    const raw = JSON.parse(readFileSync(settingsPath, "utf8"));
    return {
      settings: mergeSettings(raw, env),
      legacyPlaintext: legacyProviderSecretState(raw?.ai),
    };
  } catch {
    return { settings: mergeSettings({}, env), legacyPlaintext: { gemini: false, openai: false } };
  }
}

export function readAdminSettings({ env = process.env } = {}) {
  return readSettingsSnapshot({ env }).settings;
}

export function writeAdminSettings(next, { env = process.env } = {}) {
  if (containsPlaintextSecret(next)) {
    throw repositoryValidationError("Plaintext provider secrets must not be stored in JSON settings.");
  }
  try {
    const existing = JSON.parse(readFileSync(settingsPath, "utf8"));
    const legacy = legacyProviderSecretState(existing?.ai);
    if (legacy.gemini || legacy.openai) {
      throw repositoryValidationError("Legacy plaintext provider secrets require manual migration before JSON settings can be updated.");
    }
  } catch (error) {
    if (error?.code === "repository_validation_error") throw error;
  }
  const merged = mergeSettings(next, env);
  ensureSettings();
  writeFileSync(settingsPath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  return merged;
}

function providerStatus({ provider, secretConfig, secretReference, legacyPlaintext }) {
  if (legacyPlaintext) {
    return { configured: false, source: "legacy-json", reference: null };
  }
  const environment = secretConfig.describeProvider(provider);
  if (environment.configured) {
    return { configured: true, source: "environment", reference: environment.reference };
  }
  if (secretReference) {
    return { configured: false, source: "reference", reference: secretReference };
  }
  return { configured: false, source: "missing", reference: null };
}

export function publicAdminSettings({ secrets = createSecretConfig({ env: process.env }), env = process.env } = {}) {
  const { settings, legacyPlaintext } = readSettingsSnapshot({ env });
  const gemini = providerStatus({
    provider: "gemini",
    secretConfig: secrets,
    secretReference: settings.ai.geminiSecretReference,
    legacyPlaintext: legacyPlaintext.gemini,
  });
  const openai = providerStatus({
    provider: "openai",
    secretConfig: secrets,
    secretReference: settings.ai.openaiSecretReference,
    legacyPlaintext: legacyPlaintext.openai,
  });
  return {
    ai: {
      provider: settings.ai.provider,
      geminiModel: settings.ai.geminiModel,
      openaiModel: settings.ai.openaiModel,
      geminiKeyConfigured: gemini.configured,
      openaiKeyConfigured: openai.configured,
      geminiSecretReference: gemini.reference,
      openaiSecretReference: openai.reference,
      keySource: {
        gemini: gemini.source,
        openai: openai.source,
      },
      secretSource: {
        gemini: gemini.source,
        openai: openai.source,
      },
    },
    coverage: settings.coverage,
    pricing: settings.pricing,
  };
}

function assertNoPlaintextProviderSecrets(payload = {}) {
  for (const [key, value] of Object.entries(payload)) {
    if (["geminiApiKey", "openaiApiKey", "apiKey", "token", "password", "secret"].includes(key)
      && hasPlaintextProviderSecret(value)) {
      throw repositoryValidationError("Plaintext provider secrets must not be stored in JSON settings.");
    }
  }
}

export function updateAiSettings(payload = {}, { env = process.env } = {}) {
  assertNoPlaintextProviderSecrets(payload);
  const settings = readAdminSettings({ env });
  const provider = payload.provider === "openai" ? "openai" : "gemini";
  const nextAi = {
    ...settings.ai,
    provider,
    geminiModel: String(payload.geminiModel || settings.ai.geminiModel || DEFAULT_SETTINGS.ai.geminiModel).trim(),
    openaiModel: String(payload.openaiModel || settings.ai.openaiModel || DEFAULT_SETTINGS.ai.openaiModel).trim(),
  };
  if (payload.clearGeminiSecretReference) delete nextAi.geminiSecretReference;
  if (payload.clearOpenAiSecretReference) delete nextAi.openaiSecretReference;
  if (payload.geminiSecretReference !== undefined && String(payload.geminiSecretReference).trim()) {
    nextAi.geminiSecretReference = validateSecretReference(String(payload.geminiSecretReference).trim());
  }
  if (payload.openaiSecretReference !== undefined && String(payload.openaiSecretReference).trim()) {
    nextAi.openaiSecretReference = validateSecretReference(String(payload.openaiSecretReference).trim());
  }
  return writeAdminSettings({ ...settings, ai: nextAi }, { env });
}

export function updateCoverage(payload = {}, { env = process.env } = {}) {
  const settings = readAdminSettings({ env });
  const areas = Array.isArray(payload.areas) ? payload.areas : settings.coverage.areas;
  return writeAdminSettings({ ...settings, coverage: { ...settings.coverage, areas } }, { env });
}

export function updatePricing(payload = {}, { env = process.env } = {}) {
  const settings = readAdminSettings({ env });
  const repairIssues = Array.isArray(payload.repairIssues)
    ? normalizeRepairIssueConfiguration(payload.repairIssues)
    : settings.pricing.repairIssues;
  const devicePricing = Array.isArray(payload.devicePricing)
    ? payload.devicePricing.map((entry) => {
        const issueId = normalizeRepairIssueId(entry?.issueId, repairIssues);
        return issueId ? { ...entry, issueId } : entry;
      })
    : settings.pricing.devicePricing;
  const customDevices = Array.isArray(payload.customDevices)
    ? payload.customDevices.map((device) => ({
        id: device.id || `custom:${randomUUID()}`,
        brand: device.brand || "Custom",
        model: device.model || "Unnamed model",
        category: device.category || "smartphone",
        series: device.series || device.brand || "Custom",
        releaseYear: Number(device.releaseYear || new Date().getFullYear()),
        turkeyMarketStatus: device.turkeyMarketStatus || "current",
        aliases: Array.isArray(device.aliases) ? device.aliases : [],
        repairTier: device.repairTier || "standard",
        partsProfile: device.partsProfile || "stocked",
        custom: true,
      }))
    : settings.pricing.customDevices;
  return writeAdminSettings({ ...settings, pricing: { repairIssues, devicePricing, customDevices } }, { env });
}

export function getAiRuntimeSettings({ secrets = createSecretConfig({ env: process.env }), env = process.env } = {}) {
  const { ai } = readAdminSettings({ env });
  const provider = ai.provider === "openai" ? "openai" : "gemini";
  return {
    provider,
    model: provider === "openai" ? ai.openaiModel : ai.geminiModel,
    apiKey: secrets.getProviderSecret(provider),
  };
}

export function getConfiguredServiceAreas({ env = process.env } = {}) {
  return readAdminSettings({ env }).coverage.areas;
}

export function getConfiguredRepairIssues({ env = process.env } = {}) {
  return readAdminSettings({ env }).pricing.repairIssues;
}

export function getCustomDevices({ env = process.env } = {}) {
  return readAdminSettings({ env }).pricing.customDevices;
}

export function getDevicePriceRange(deviceId, issueId, { env = process.env } = {}) {
  const configuredIssues = getConfiguredRepairIssues({ env });
  const canonicalIssueId = normalizeRepairIssueId(issueId, configuredIssues);
  return readAdminSettings({ env }).pricing.devicePricing.find(
    (entry) => entry.active !== false
      && entry.deviceId === deviceId
      && normalizeRepairIssueId(entry.issueId, configuredIssues) === canonicalIssueId,
  );
}
