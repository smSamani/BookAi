import { MediaProcessingError } from "../errors.js";

const MAX_SUMMARY_CHARS = 1_000;
const FORBIDDEN_CLAIM = /(?:diagnos|repair|replace|part|price|cost|estimate|warranty|guarantee|time|hour|day|identity|person|face|safe|unsafe|certain|definitive)/i;
const SAFE_IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const DEVICE_CATEGORIES = new Set(["phone", "tablet", "laptop", "other", "unknown"]);

export function validateImageDescriptionResult(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new MediaProcessingError("media_result_invalid", "The image-description result is invalid.");
  const allowed = new Set(["summary", "visibleDamageCategories", "deviceCategory", "requiresClarification", "policyCodes", "provider", "model", "processingVersion"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new MediaProcessingError("media_result_invalid", "The image-description result contains unsupported fields.");
  const summary = value.summary === null || value.summary === undefined ? "" : String(value.summary);
  if (summary.length > MAX_SUMMARY_CHARS || FORBIDDEN_CLAIM.test(summary)) throw new MediaProcessingError("media_result_invalid", "The image-description result contains a prohibited business or safety claim.");
  const categories = Array.isArray(value.visibleDamageCategories) ? value.visibleDamageCategories.map((item) => String(item)).slice(0, 4) : [];
  if (categories.some((item) => !/^[a-z][a-z0-9_.-]{0,48}$/.test(item))) throw new MediaProcessingError("media_result_invalid", "The image-description categories are invalid.");
  const result = {
    summary,
    visibleDamageCategories: [...new Set(categories)],
    deviceCategory: value.deviceCategory === null || value.deviceCategory === undefined ? null : String(value.deviceCategory).slice(0, 64),
    requiresClarification: Boolean(value.requiresClarification),
    policyCodes: Array.isArray(value.policyCodes) ? [...new Set(value.policyCodes.map((item) => String(item).slice(0, 64)).slice(0, 8))] : [],
    provider: String(value.provider || "unknown").slice(0, 80),
    model: value.model === null || value.model === undefined ? null : String(value.model).slice(0, 120),
    processingVersion: String(value.processingVersion || "media-v1").slice(0, 64),
  };
  if (result.deviceCategory !== null && !DEVICE_CATEGORIES.has(result.deviceCategory)) throw new MediaProcessingError("media_result_invalid", "The image-description device category is invalid.");
  if (!SAFE_IDENTIFIER.test(result.provider) || (result.model !== null && !SAFE_IDENTIFIER.test(result.model)) || !SAFE_IDENTIFIER.test(result.processingVersion)) throw new MediaProcessingError("media_result_invalid", "The image-description provenance is invalid.");
  return Object.freeze(result);
}

export function createFakeImageDescriptionProvider({ processingVersion = "media-v1" } = {}) {
  return Object.freeze({
    name: "fake",
    async describe() {
      return validateImageDescriptionResult({
        summary: "[deterministic image-description fixture]",
        visibleDamageCategories: [],
        deviceCategory: null,
        requiresClarification: true,
        policyCodes: ["fixture"],
        provider: "fake",
        model: "fixture",
        processingVersion,
      });
    },
  });
}

export function createUnavailableImageDescriptionProvider() {
  return Object.freeze({
    name: "none",
    async describe() { throw new MediaProcessingError("media_provider_unavailable", "No approved image-description provider is configured.", { retryable: false }); },
  });
}
