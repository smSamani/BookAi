import { getConfiguredServiceAreas } from "./adminSettingsStore.js";
import { ISTANBUL_SERVICE_POLYGONS } from "../data/istanbulServicePolygons.js";

const TURKEY_POSTCODE_PATTERN = /^\d{5}$/;
const PROVINCE_CODE_PATTERN = /^\d{2}$/;

const PROVINCE_ALIASES = {
  "34": ["istanbul", "istanbul avrupa", "istanbul anadolu", "constantinople"],
  "06": ["ankara"],
  "35": ["izmir", "izmir"],
  "16": ["bursa"],
  "07": ["antalya"],
  "41": ["kocaeli", "izmit"],
};

const PROVINCE_BOUNDS = {
  "34": { minLat: 40.75, maxLat: 41.62, minLng: 27.85, maxLng: 29.98 },
  "06": { minLat: 39.35, maxLat: 40.55, minLng: 31.65, maxLng: 33.95 },
  "35": { minLat: 37.75, maxLat: 39.35, minLng: 26.15, maxLng: 28.55 },
  "16": { minLat: 39.45, maxLat: 40.95, minLng: 28.05, maxLng: 30.35 },
  "07": { minLat: 36.0, maxLat: 37.7, minLng: 29.05, maxLng: 32.75 },
  "41": { minLat: 40.45, maxLat: 41.35, minLng: 29.2, maxLng: 31.05 },
};

function pointInPolygon(lat, lng, polygon = []) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function resolveConfiguredIstanbulArea(lat, lng, serviceAreas) {
  return serviceAreas.find((area) => {
    if (!area.provinceCode?.startsWith("34:")) return false;
    const polygon = ISTANBUL_SERVICE_POLYGONS[area.provinceCode];
    return polygon?.length && pointInPolygon(lat, lng, polygon);
  });
}

export function normalizePostcode(postcode = "") {
  return String(postcode).trim().replace(/\s+/g, "").toUpperCase();
}

function normalizeSearch(value = "") {
  return String(value)
    .trim()
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function resolveAreaFromText(input, serviceAreas) {
  const trimmed = String(input || "").trim();
  const compact = normalizePostcode(trimmed);
  if (TURKEY_POSTCODE_PATTERN.test(compact)) {
    return { provinceCode: compact.slice(0, 2), postcode: compact, validFormat: true, inputType: "postcode", matchedBy: "postcode_prefix" };
  }
  if (PROVINCE_CODE_PATTERN.test(compact)) {
    return { provinceCode: compact, postcode: "", validFormat: true, inputType: "province_code", matchedBy: "province_code" };
  }

  const normalized = normalizeSearch(trimmed);
  if (!normalized) return null;

  const area = serviceAreas.find((entry) => {
    if (entry.provinceCode === "*") return false;
    const names = [entry.province, ...(PROVINCE_ALIASES[entry.provinceCode] || [])].map(normalizeSearch);
    return names.some((name) => name && (normalized === name || normalized.includes(name) || name.includes(normalized)));
  });

  return area
    ? { provinceCode: area.provinceCode, postcode: "", validFormat: true, inputType: "area_name", matchedBy: "province_name" }
    : null;
}

function resolveAreaFromLocation(latitude, longitude, serviceAreas) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const istanbulArea = resolveConfiguredIstanbulArea(lat, lng, serviceAreas);
  if (istanbulArea) {
    return {
      provinceCode: istanbulArea.provinceCode,
      postcode: "",
      validFormat: true,
      inputType: "location",
      matchedBy: "district_polygon",
      latitude: lat,
      longitude: lng,
    };
  }
  const provinceCode = Object.entries(PROVINCE_BOUNDS).find(([, bounds]) =>
    lat >= bounds.minLat && lat <= bounds.maxLat && lng >= bounds.minLng && lng <= bounds.maxLng,
  )?.[0];
  return provinceCode
    ? { provinceCode, postcode: "", validFormat: true, inputType: "location", matchedBy: "browser_location", latitude: lat, longitude: lng }
    : { provinceCode: "", postcode: "", validFormat: true, inputType: "location", matchedBy: "browser_location", latitude: lat, longitude: lng };
}

export function validateServiceAreaWithAreas({ postcode, query, latitude, longitude, serviceMethod = "pickup" }, serviceAreas) {
  const rawInput = query ?? postcode ?? "";
  const locationMatch =
    latitude !== undefined || longitude !== undefined ? resolveAreaFromLocation(latitude, longitude, serviceAreas) : null;
  const textMatch = locationMatch ? null : resolveAreaFromText(rawInput, serviceAreas);
  const match = locationMatch || textMatch;
  const normalizedPostcode = match?.postcode || normalizePostcode(rawInput);

  if (!match) {
    return {
      postcode: normalizedPostcode,
      validFormat: false,
      serviceAvailable: false,
      serviceMethod,
      inputType: "unknown",
      matchedBy: "none",
      reason: "Enter a 5 digit Turkey postcode, province code, or supported city name.",
    };
  }

  const provinceCode = match.provinceCode;
  const area = serviceAreas.find((entry) => entry.provinceCode === provinceCode);
  const postal = serviceAreas.find((entry) => entry.provinceCode === "*");
  const matchedArea = area || (serviceMethod === "post" ? postal : undefined);
  const serviceAvailable = Boolean(matchedArea?.supports.includes(serviceMethod));

  return {
    postcode: normalizedPostcode,
    validFormat: match.validFormat,
    serviceAvailable,
    serviceMethod,
    provinceCode,
    province: matchedArea?.province,
    hubCode: matchedArea?.hubCode,
    supportedMethods: matchedArea?.supports || [],
    inputType: match.inputType,
    matchedBy: match.matchedBy,
    latitude: match.latitude,
    longitude: match.longitude,
    reason: serviceAvailable
      ? "Service is available for this area and method."
      : serviceMethod === "post"
        ? "Postal repair is available nationwide."
        : area
          ? `${area.province} is currently outside this service method coverage.`
          : "This location is outside the current pickup or technician coverage area.",
  };
}

export function validateServiceArea(input) {
  return validateServiceAreaWithAreas(input, getConfiguredServiceAreas());
}

export function createServiceAreaService({ settings } = {}) {
  if (!settings) return Object.freeze({ validateServiceArea: async (input) => validateServiceArea(input) });
  return Object.freeze({
    async validateServiceArea(input) {
      return validateServiceAreaWithAreas(input, await settings.getConfiguredServiceAreas());
    },
  });
}
