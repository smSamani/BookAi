import * as defaultStore from "../../services/adminSettingsStore.js";
import { repositoryError, repositoryValidationError } from "../repositoryErrors.js";
import {
  isSecretSettingKey,
  redactSecretFields,
  validateSettingInput,
  validateSettingKey,
} from "../settingsValidation.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function pathParts(key) {
  return key.split(".");
}

function readPath(source, key) {
  let current = source;
  for (const part of pathParts(key)) {
    if (current === null || typeof current !== "object" || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

function writePath(source, key, value) {
  const parts = pathParts(key);
  let current = source;
  for (const part of parts.slice(0, -1)) {
    if (!current[part] || typeof current[part] !== "object" || Array.isArray(current[part])) current[part] = {};
    current = current[part];
  }
  current[parts.at(-1)] = value;
}

function deletePath(source, key) {
  const parts = pathParts(key);
  let current = source;
  for (const part of parts.slice(0, -1)) {
    if (!current || typeof current !== "object") return;
    current = current[part];
  }
  if (current && typeof current === "object") delete current[parts.at(-1)];
}

function settingDomain(key, value) {
  const safeValue = isSecretSettingKey(key) ? null : redactSecretFields(value);
  return {
    key,
    value: safeValue,
    valueType: Array.isArray(safeValue) ? "array" : safeValue === null ? "null" : typeof safeValue,
    isSecretReference: false,
    secretReference: null,
    updatedAt: new Date().toISOString(),
    updatedByStaffUserId: null,
  };
}

export function createJsonSettingsRepository({ store = defaultStore } = {}) {
  return Object.freeze({
    async getSetting(key) {
      validateSettingKey(key);
      const value = readPath(store.readAdminSettings(), key);
      return value === undefined ? undefined : settingDomain(key, value);
    },

    async listSettings({ limit = 200 } = {}) {
      if (!Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 500) {
        throw repositoryValidationError("Setting list limit must be between 1 and 500.");
      }
      return Object.entries(store.readAdminSettings())
        .sort(([left], [right]) => left.localeCompare(right))
        .slice(0, Number(limit))
        .map(([key, value]) => settingDomain(key, value));
    },

    async upsertSetting(input) {
      const normalized = validateSettingInput(input);
      if (normalized.isSecretReference) {
        throw repositoryError("repository_unavailable", "The JSON settings bridge cannot persist secret references.");
      }
      const settings = clone(store.readAdminSettings());
      writePath(settings, normalized.key, normalized.value);
      store.writeAdminSettings(settings);
      return settingDomain(normalized.key, normalized.value);
    },

    async deleteSetting(key) {
      validateSettingKey(key);
      const settings = clone(store.readAdminSettings());
      const existing = readPath(settings, key);
      if (existing === undefined) return undefined;
      deletePath(settings, key);
      store.writeAdminSettings(settings);
      return settingDomain(key, existing);
    },
  });
}
