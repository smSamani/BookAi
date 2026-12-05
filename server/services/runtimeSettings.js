import { randomUUID } from "node:crypto";
import { serviceAreas as defaultServiceAreas } from "../data/serviceAreas.js";
import { istanbulServiceAreas } from "../data/istanbulServiceAreas.js";
import {
  normalizeRepairIssueConfiguration,
  normalizeRepairIssueId,
  repairIssues as defaultRepairIssues,
} from "../data/repairIssues.js";
import {
  isSecretSettingKey,
  redactSecretFields,
  validateSecretReference,
} from "../repositories/settingsValidation.js";
import { repositoryValidationError } from "../repositories/repositoryErrors.js";
import { createSecretConfig } from "../config/secrets.js";

const DEFAULT_AI = {
  provider: "gemini",
  geminiModel: "gemini-flash-lite-latest",
  openaiModel: "gpt-4o-mini",
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function withIstanbulServiceAreas(areas = []) {
  const normalizeArea = (area = {}) => ({
    ...area,
    provinceCode: String(area.provinceCode || "*"),
    province: String(area.province || area.provinceCode || "Unknown"),
    hubCode: String(area.hubCode || "UNASSIGNED"),
    supports: Array.isArray(area.supports) ? area.supports : ["post"],
    technicianCapacityPerDay: Number.isFinite(Number(area.technicianCapacityPerDay)) ? Number(area.technicianCapacityPerDay) : 0,
    pickupCapacityPerDay: Number.isFinite(Number(area.pickupCapacityPerDay)) ? Number(area.pickupCapacityPerDay) : 0,
  });
  const normalizedAreas = areas.map(normalizeArea);
  const byCode = new Map(normalizedAreas.map((area) => [area.provinceCode, area]));
  const mergedIstanbul = istanbulServiceAreas.map((area) => {
    const existing = byCode.get(area.provinceCode);
    return existing
      ? {
          ...area,
          supports: existing.supports,
          technicianCapacityPerDay: existing.technicianCapacityPerDay ?? area.technicianCapacityPerDay,
          pickupCapacityPerDay: existing.pickupCapacityPerDay ?? area.pickupCapacityPerDay,
        }
      : area;
  });
  const nonIstanbul = normalizedAreas.filter((area) => !String(area.provinceCode).startsWith("34:"));
  const postalIndex = nonIstanbul.findIndex((area) => area.provinceCode === "*");
  const insertAt = postalIndex === -1 ? nonIstanbul.length : postalIndex;
  return [...nonIstanbul.slice(0, insertAt), ...mergedIstanbul, ...nonIstanbul.slice(insertAt)];
}

function defaultSettings(env = process.env) {
  return {
    ai: { ...clone(DEFAULT_AI), geminiModel: env.GEMINI_MODEL || DEFAULT_AI.geminiModel },
    coverage: { areas: withIstanbulServiceAreas(clone(defaultServiceAreas)) },
    pricing: {
      repairIssues: clone(defaultRepairIssues),
      customDevices: [],
      devicePricing: [],
    },
  };
}

function setPath(target, key, value) {
  const parts = key.split(".");
  let current = target;
  for (const part of parts.slice(0, -1)) {
    if (!current[part] || typeof current[part] !== "object" || Array.isArray(current[part])) current[part] = {};
    current = current[part];
  }
  current[parts.at(-1)] = value;
}

function mergeSettings(raw = {}, env = process.env) {
  const settings = defaultSettings(env);
  const rawAreas = raw?.coverage?.areas?.length ? raw.coverage.areas : settings.coverage.areas;
  const rawAi = raw.ai || {};
  settings.ai = {
    provider: rawAi.provider === "openai" ? "openai" : settings.ai.provider,
    geminiModel: String(rawAi.geminiModel || settings.ai.geminiModel).trim(),
    openaiModel: String(rawAi.openaiModel || settings.ai.openaiModel).trim(),
  };
  settings.coverage.areas = withIstanbulServiceAreas(rawAreas);
  settings.pricing = {
    ...settings.pricing,
    ...(raw.pricing || {}),
    repairIssues: normalizeRepairIssueConfiguration(
      raw?.pricing?.repairIssues?.length ? raw.pricing.repairIssues : settings.pricing.repairIssues,
    ),
    customDevices: raw?.pricing?.customDevices || [],
    devicePricing: raw?.pricing?.devicePricing || [],
  };
  return settings;
}

function providerStatus({ provider, secretReferences, secrets }) {
  const reference = secretReferences.get(`ai.${provider}-api-key`) || null;
  const environment = secrets.describeProvider(provider);
  if (environment.configured) return { configured: true, source: "environment", reference: environment.reference };
  if (reference) return { configured: false, source: "reference", reference };
  return { configured: false, source: "missing", reference: null };
}

function publicSettings(settings, secretReferences = new Map(), secrets = createSecretConfig({ env: process.env })) {
  const gemini = providerStatus({ provider: "gemini", secretReferences, secrets });
  const openai = providerStatus({ provider: "openai", secretReferences, secrets });
  return {
    ai: {
      provider: settings.ai.provider === "openai" ? "openai" : "gemini",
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

function normalizeSecretKey(key) {
  return String(key).toLowerCase().replace(/_/g, "-");
}

function settingValueMap(records) {
  const values = {};
  const secretReferences = new Map();
  const keyAliases = {
    "ai.gemini-model": "ai.geminiModel",
    "ai.openai-model": "ai.openaiModel",
    "ai.gemini-api-key": "ai.geminiApiKey",
    "ai.openai-api-key": "ai.openaiApiKey",
  };
  for (const record of records) {
    if (!record?.key) continue;
    if (record.isSecretReference && record.secretReference) {
      secretReferences.set(normalizeSecretKey(record.key), record.secretReference);
    }
    if (record.isSecretReference) continue;
    setPath(values, keyAliases[record.key] || record.key, redactSecretFields(record.value));
  }
  return { values, secretReferences };
}

function assertNoPlaintextSecret(payload = {}) {
  for (const [key, value] of Object.entries(payload)) {
    if (/secretreference|clearsecretreference/i.test(key)) continue;
    if (/(?:api[_-]?key|password|passwd|token|private[_-]?key|access[_-]?key|client[_-]?secret)/i.test(key)
      && typeof value === "string" && value.trim()) {
      throw repositoryValidationError("Plaintext provider secrets must not be stored in application settings.");
    }
  }
}

function normalizeCustomDevices(devices = []) {
  return devices.map((device) => ({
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
  }));
}

export function createRuntimeSettings({ driver, repository, jsonStore, env = process.env, secrets = createSecretConfig({ env }) } = {}) {
  if (driver === "json") {
    if (!jsonStore) throw new TypeError("A JSON settings store is required for JSON runtime mode.");
    return Object.freeze({
      async readAdminSettings() { return jsonStore.readAdminSettings({ env }); },
      async publicAdminSettings() { return jsonStore.publicAdminSettings({ secrets, env }); },
      async updateAiSettings(payload) { return jsonStore.updateAiSettings(payload, { secrets, env }); },
      async updateCoverage(payload) { return jsonStore.updateCoverage(payload, { env }); },
      async updatePricing(payload) { return jsonStore.updatePricing(payload, { env }); },
      async getConfiguredServiceAreas() { return jsonStore.getConfiguredServiceAreas({ env }); },
      async getConfiguredRepairIssues() { return jsonStore.getConfiguredRepairIssues({ env }); },
      async getCustomDevices() { return jsonStore.getCustomDevices({ env }); },
      async getPricingConfig() {
        const settings = jsonStore.readAdminSettings({ env });
        return settings.pricing;
      },
      async getAiRuntimeSettings() { return jsonStore.getAiRuntimeSettings({ secrets, env }); },
      async activeVoiceProvider() {
        const settings = jsonStore.getAiRuntimeSettings({ secrets, env });
        return settings.apiKey ? `${settings.provider}:${settings.model}` : `${settings.provider}:missing-key`;
      },
    });
  }

  if (!repository) throw new TypeError("A settings repository is required for PostgreSQL runtime mode.");

  async function readAdminSettingsWithMetadata() {
    const records = await repository.listSettings({ limit: 500 });
    const mapped = settingValueMap(records);
    return { settings: mergeSettings(mapped.values, env), secretReferences: mapped.secretReferences };
  }

  async function upsert(key, value, actorId, options = {}) {
    if (isSecretSettingKey(key) && !options.isSecretReference) {
      throw repositoryValidationError("Plaintext provider secrets must not be stored in application settings.");
    }
    return repository.upsertSetting({ key, value, updatedByStaffUserId: actorId, ...options });
  }

  return Object.freeze({
    async readAdminSettings() {
      return (await readAdminSettingsWithMetadata()).settings;
    },
    async publicAdminSettings() {
      const { settings, secretReferences } = await readAdminSettingsWithMetadata();
      return publicSettings(settings, secretReferences, secrets);
    },
    async updateAiSettings(payload = {}, { actorId } = {}) {
      assertNoPlaintextSecret(payload);
      const current = await this.readAdminSettings();
      const provider = payload.provider === "openai" ? "openai" : "gemini";
      const geminiModel = String(payload.geminiModel || current.ai.geminiModel).trim();
      const openaiModel = String(payload.openaiModel || current.ai.openaiModel).trim();
      await upsert("ai.provider", provider, actorId);
      await upsert("ai.gemini-model", geminiModel, actorId);
      await upsert("ai.openai-model", openaiModel, actorId);
      if (payload.clearGeminiSecretReference) await repository.deleteSetting("ai.gemini-api-key");
      if (payload.clearOpenAiSecretReference) await repository.deleteSetting("ai.openai-api-key");
      if (payload.geminiSecretReference !== undefined && String(payload.geminiSecretReference).trim()) {
        await upsert("ai.gemini-api-key", {}, actorId, {
          isSecretReference: true,
          secretReference: validateSecretReference(String(payload.geminiSecretReference).trim()),
        });
      }
      if (payload.openaiSecretReference !== undefined && String(payload.openaiSecretReference).trim()) {
        await upsert("ai.openai-api-key", {}, actorId, {
          isSecretReference: true,
          secretReference: validateSecretReference(String(payload.openaiSecretReference).trim()),
        });
      }
      return this.publicAdminSettings();
    },
    async updateCoverage(payload = {}, { actorId } = {}) {
      const current = await this.readAdminSettings();
      const areas = Array.isArray(payload.areas) ? payload.areas : current.coverage.areas;
      await upsert("coverage.areas", areas, actorId);
      return this.publicAdminSettings();
    },
    async updatePricing(payload = {}, { actorId } = {}) {
      const current = await this.readAdminSettings();
      const repairIssues = Array.isArray(payload.repairIssues)
        ? normalizeRepairIssueConfiguration(payload.repairIssues)
        : current.pricing.repairIssues;
      const devicePricing = Array.isArray(payload.devicePricing)
        ? payload.devicePricing.map((entry) => {
            const issueId = normalizeRepairIssueId(entry?.issueId, repairIssues);
            return issueId ? { ...entry, issueId } : entry;
          })
        : current.pricing.devicePricing;
      const customDevices = Array.isArray(payload.customDevices)
        ? normalizeCustomDevices(payload.customDevices)
        : current.pricing.customDevices;
      await upsert("pricing.repair-issues", repairIssues, actorId);
      await upsert("pricing.custom-devices", customDevices, actorId);
      await upsert("pricing.device-pricing", devicePricing, actorId);
      return this.publicAdminSettings();
    },
    async getConfiguredServiceAreas() { return (await this.readAdminSettings()).coverage.areas; },
    async getConfiguredRepairIssues() { return (await this.readAdminSettings()).pricing.repairIssues; },
    async getCustomDevices() { return (await this.readAdminSettings()).pricing.customDevices; },
    async getPricingConfig() { return (await this.readAdminSettings()).pricing; },
    async getAiRuntimeSettings() {
      const settings = await this.readAdminSettings();
      const provider = settings.ai.provider === "openai" ? "openai" : "gemini";
      return {
        provider,
        model: provider === "openai" ? settings.ai.openaiModel : settings.ai.geminiModel,
        apiKey: secrets.getProviderSecret(provider),
      };
    },
    async activeVoiceProvider() {
      const settings = await this.getAiRuntimeSettings();
      return settings.apiKey ? `${settings.provider}:${settings.model}` : `${settings.provider}:missing-key`;
    },
  });
}
