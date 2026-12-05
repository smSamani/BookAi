import { MediaProcessingError } from "../errors.js";

const MAX_TRANSCRIPT_CHARS = 4_000;
const SAFE_LANGUAGE = /^[A-Za-z]{2,16}(?:-[A-Za-z0-9]{2,8})?$/;
const SAFE_IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;

function boundedText(value, field) {
  if (value === null || value === undefined) return null;
  const hasUnsafeControl = typeof value === "string" && [...value].some((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint < 32 && ![9, 10, 13].includes(codePoint);
  });
  if (typeof value !== "string" || value.length > MAX_TRANSCRIPT_CHARS || hasUnsafeControl) throw new MediaProcessingError("media_result_invalid", `${field} is invalid.`);
  return value;
}

export function validateTranscriptionResult(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new MediaProcessingError("media_result_invalid", "The transcription result is invalid.");
  const allowed = new Set(["text", "language", "confidence", "provider", "model", "processingVersion", "durationMs"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new MediaProcessingError("media_result_invalid", "The transcription result contains unsupported fields.");
  const result = {
    text: boundedText(value.text, "text"),
    language: value.language === null || value.language === undefined ? null : String(value.language),
    confidence: value.confidence === null || value.confidence === undefined ? null : Number(value.confidence),
    provider: String(value.provider || "unknown").slice(0, 80),
    model: value.model === null || value.model === undefined ? null : String(value.model).slice(0, 120),
    processingVersion: String(value.processingVersion || "media-v1").slice(0, 64),
    durationMs: value.durationMs === null || value.durationMs === undefined ? null : Number(value.durationMs),
  };
  if (!SAFE_IDENTIFIER.test(result.provider) || (result.model !== null && !SAFE_IDENTIFIER.test(result.model)) || !SAFE_IDENTIFIER.test(result.processingVersion)) throw new MediaProcessingError("media_result_invalid", "The transcription provenance is invalid.");
  if (result.language !== null && !SAFE_LANGUAGE.test(result.language)) throw new MediaProcessingError("media_result_invalid", "The transcription language is invalid.");
  if (result.confidence !== null && (!Number.isFinite(result.confidence) || result.confidence < 0 || result.confidence > 1)) throw new MediaProcessingError("media_result_invalid", "The transcription confidence is invalid.");
  if (result.durationMs !== null && (!Number.isSafeInteger(result.durationMs) || result.durationMs < 0)) throw new MediaProcessingError("media_result_invalid", "The transcription duration is invalid.");
  return Object.freeze(result);
}

export function createFakeTranscriptionProvider({ processingVersion = "media-v1" } = {}) {
  return Object.freeze({
    name: "fake",
    async transcribe({ durationMs } = {}) {
      return validateTranscriptionResult({
        text: "[deterministic transcription fixture]",
        language: "en",
        confidence: 1,
        provider: "fake",
        model: "fixture",
        processingVersion,
        durationMs: Number.isSafeInteger(durationMs) ? durationMs : null,
      });
    },
  });
}

export function createUnavailableTranscriptionProvider() {
  return Object.freeze({
    name: "none",
    async transcribe() { throw new MediaProcessingError("media_provider_unavailable", "No approved transcription provider is configured.", { retryable: false }); },
  });
}
