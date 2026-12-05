import { catalogMetadata, deviceCatalog } from "../data/catalog.js";
import { getCustomDevices } from "./adminSettingsStore.js";

const MAX_CATALOG_LIMIT = 500;
const MAX_CUSTOM_DEVICE_MODEL_LENGTH = 120;

function normalize(value = "") {
  return String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function scoreDevice(device, query) {
  if (!query) return 1;
  const normalizedQuery = normalize(query);
  const haystacks = [
    `${device.brand} ${device.model}`,
    device.model,
    device.series,
    ...(device.aliases || []),
  ].map(normalize);

  let best = 0;
  for (const haystack of haystacks) {
    if (haystack === normalizedQuery) best = Math.max(best, 100);
    else if (haystack.startsWith(normalizedQuery)) best = Math.max(best, 85);
    else if (haystack.includes(normalizedQuery)) best = Math.max(best, 70);
    else {
      const terms = normalizedQuery.split(" ").filter(Boolean);
      const matched = terms.filter((term) => haystack.includes(term)).length;
      if (matched > 0) best = Math.max(best, Math.round((matched / terms.length) * 60));
    }
  }
  return best;
}

function publicDevice(device) {
  return {
    id: device.id,
    brand: device.brand,
    model: device.model,
    category: device.category,
    series: device.series,
    releaseYear: device.releaseYear,
    turkeyMarketStatus: device.turkeyMarketStatus,
    aliases: Array.isArray(device.aliases) ? device.aliases : [],
    repairTier: device.repairTier,
    partsProfile: device.partsProfile,
    active: device.active !== false,
    custom: Boolean(device.custom),
  };
}

function activeDevices(customDevices = getCustomDevices()) {
  return [...deviceCatalog, ...customDevices].filter((device) => device.active !== false);
}

function catalogMetadataWithCustomDevices(customDevices, devices = activeDevices(customDevices)) {
  return {
    ...catalogMetadata,
    categories: [...new Set(devices.map((device) => device.category))].sort(),
    brands: [...new Set(devices.map((device) => device.brand))].sort((a, b) => a.localeCompare(b)),
    customDevice: {
      supported: true,
      selectionLabel: "Other / unlisted device",
      brandValue: "Other",
      requiresModelText: true,
      maxModelLength: MAX_CUSTOM_DEVICE_MODEL_LENGTH,
      persistedCatalogEntries: customDevices.length,
    },
  };
}

function listDevicesFromCatalog(filters = {}, customDevices = getCustomDevices()) {
  const {
    query = "",
    brand,
    series,
    category = "smartphone",
    status,
    limit = 50,
    offset = 0,
  } = filters;

  const allDevices = activeDevices(customDevices);
  const safeLimit = Number.isFinite(Number(limit))
    ? Math.min(Math.max(Number(limit), 1), MAX_CATALOG_LIMIT)
    : 50;
  const safeOffset = Number.isFinite(Number(offset)) ? Math.max(Number(offset), 0) : 0;
  const categoryFilter = category === "all" ? "" : category;
  const scored = allDevices
    .map((device) => ({ device, score: scoreDevice(device, query) }))
    .filter(({ device, score }) => {
      if (query && score === 0) return false;
      if (brand && normalize(device.brand) !== normalize(brand)) return false;
      if (series && normalize(device.series) !== normalize(series)) return false;
      if (categoryFilter && device.category !== categoryFilter) return false;
      if (status && device.turkeyMarketStatus !== status) return false;
      return true;
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.device.releaseYear !== a.device.releaseYear) return b.device.releaseYear - a.device.releaseYear;
      return a.device.brand.localeCompare(b.device.brand) || a.device.model.localeCompare(b.device.model);
    });

  return {
    metadata: catalogMetadataWithCustomDevices(customDevices, allDevices),
    total: scored.length,
    limit: safeLimit,
    offset: safeOffset,
    items: scored.slice(safeOffset, safeOffset + safeLimit).map(({ device }) => publicDevice(device)),
  };
}

export function listDevices(filters = {}) {
  return listDevicesFromCatalog(filters);
}

export function getDeviceById(id) {
  const device = activeDevices().find((candidate) => candidate.id === id);
  return device ? publicDevice(device) : undefined;
}

export function resolveDevice({ deviceId, brand, model, category }) {
  if (deviceId) return activeDevices().find((device) => device.id === deviceId);
  if (!brand || !model) return undefined;
  return activeDevices().find(
    (device) => normalize(device.brand) === normalize(brand)
      && normalize(device.model) === normalize(model)
      && (!category || device.category === category),
  );
}

export const catalogConstraints = {
  maxCustomDeviceModelLength: MAX_CUSTOM_DEVICE_MODEL_LENGTH,
};

export function createCatalogService({ settings } = {}) {
  if (!settings) {
    return Object.freeze({
      listDevices: async (filters) => listDevicesFromCatalog(filters),
      getDeviceById: async (id) => getDeviceById(id),
      resolveDevice: async (input) => resolveDevice(input),
    });
  }

  return Object.freeze({
    async listDevices(filters = {}) {
      const customDevices = await settings.getCustomDevices();
      return listDevicesFromCatalog(filters, customDevices);
    },
    async getDeviceById(id) {
      const customDevices = await settings.getCustomDevices();
      const device = activeDevices(customDevices).find((candidate) => candidate.id === id);
      return device ? publicDevice(device) : undefined;
    },
    async resolveDevice({ deviceId, brand, model, category } = {}) {
      const customDevices = await settings.getCustomDevices();
      const devices = activeDevices(customDevices);
      if (deviceId) return devices.find((device) => device.id === deviceId);
      if (!brand || !model) return undefined;
      return devices.find(
        (device) => normalize(device.brand) === normalize(brand)
          && normalize(device.model) === normalize(model)
          && (!category || device.category === category),
      );
    },
  });
}
