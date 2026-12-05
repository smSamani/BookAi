import { isAbsolute, resolve } from "node:path";
import { QUEUE_NAMES } from "../queues/names.js";
import { isProductionLikeEnvironment } from "./environment.js";

const MIME_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i;
const DEFAULTS = Object.freeze({
  enabled: false,
  queueName: QUEUE_NAMES.mediaProcessing,
  workerConcurrency: 1,
  maxAttempts: 3,
  retryBaseDelayMs: 1_000,
  retryMaxDelayMs: 60_000,
  downloadTimeoutMs: 15_000,
  providerTimeoutMs: 30_000,
  maxDownloadBytes: 20 * 1024 * 1024,
  maxVoiceBytes: 10 * 1024 * 1024,
  maxImageBytes: 12 * 1024 * 1024,
  maxDocumentBytes: 20 * 1024 * 1024,
  maxVoiceDurationMs: 10 * 60 * 1_000,
  maxImageWidth: 8_192,
  maxImageHeight: 8_192,
  maxImagePixels: 40_000_000,
  maxResultTextChars: 4_000,
  retentionDays: 30,
  quarantineRetentionDays: 14,
  storageDriver: "none",
  transcriptionProvider: "none",
  imageDescriptionProvider: "none",
  processingVersion: "media-v1",
  policyVersion: "media-policy-v1",
});

export class MediaProcessingConfigurationError extends Error {
  constructor(message, { cause, code = "media_processing_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "MediaProcessingConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new MediaProcessingConfigurationError(`${name} must be a boolean.`);
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new MediaProcessingConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseChoice(value, name, fallback, choices) {
  const normalized = (textValue(value) || fallback).toLowerCase();
  if (!choices.includes(normalized)) throw new MediaProcessingConfigurationError(`${name} is unsupported.`);
  return normalized;
}

function parseMimeList(value, fallback) {
  const values = textValue(value) ? textValue(value).split(",").map((item) => item.trim().toLowerCase()).filter(Boolean) : fallback;
  if (!values.length || values.some((item) => !MIME_PATTERN.test(item))) {
    throw new MediaProcessingConfigurationError("MEDIA_ALLOWED_MIME_TYPES contains an invalid MIME value.");
  }
  return Object.freeze([...new Set(values)]);
}

export function resolveMediaProcessingConfig({ env = process.env, productionLike: explicitProductionLike = isProductionLikeEnvironment(env) } = {}) {
  const enabled = parseBoolean(env.MEDIA_PROCESSING_ENABLED, "MEDIA_PROCESSING_ENABLED", DEFAULTS.enabled);
  const storageDriver = parseChoice(env.MEDIA_STORAGE_DRIVER, "MEDIA_STORAGE_DRIVER", DEFAULTS.storageDriver, ["none", "local"]);
  const transcriptionProvider = parseChoice(env.MEDIA_TRANSCRIPTION_PROVIDER, "MEDIA_TRANSCRIPTION_PROVIDER", DEFAULTS.transcriptionProvider, ["none", "fake"]);
  const imageDescriptionProvider = parseChoice(env.MEDIA_IMAGE_DESCRIPTION_PROVIDER, "MEDIA_IMAGE_DESCRIPTION_PROVIDER", DEFAULTS.imageDescriptionProvider, ["none", "fake"]);
  const config = {
    enabled,
    queueName: QUEUE_NAMES.mediaProcessing,
    workerConcurrency: parseInteger(env.MEDIA_WORKER_CONCURRENCY, "MEDIA_WORKER_CONCURRENCY", DEFAULTS.workerConcurrency, 1, 10),
    maxAttempts: parseInteger(env.MEDIA_MAX_ATTEMPTS, "MEDIA_MAX_ATTEMPTS", DEFAULTS.maxAttempts, 1, 10),
    retryBaseDelayMs: parseInteger(env.MEDIA_RETRY_BASE_DELAY_MS, "MEDIA_RETRY_BASE_DELAY_MS", DEFAULTS.retryBaseDelayMs, 100, 60_000),
    retryMaxDelayMs: parseInteger(env.MEDIA_RETRY_MAX_DELAY_MS, "MEDIA_RETRY_MAX_DELAY_MS", DEFAULTS.retryMaxDelayMs, 100, 600_000),
    downloadTimeoutMs: parseInteger(env.MEDIA_DOWNLOAD_TIMEOUT_MS, "MEDIA_DOWNLOAD_TIMEOUT_MS", DEFAULTS.downloadTimeoutMs, 250, 120_000),
    providerTimeoutMs: parseInteger(env.MEDIA_PROVIDER_TIMEOUT_MS, "MEDIA_PROVIDER_TIMEOUT_MS", DEFAULTS.providerTimeoutMs, 250, 300_000),
    maxDownloadBytes: parseInteger(env.MEDIA_MAX_DOWNLOAD_BYTES, "MEDIA_MAX_DOWNLOAD_BYTES", DEFAULTS.maxDownloadBytes, 1_024, 100 * 1024 * 1024),
    maxVoiceBytes: parseInteger(env.MEDIA_MAX_VOICE_BYTES, "MEDIA_MAX_VOICE_BYTES", DEFAULTS.maxVoiceBytes, 1_024, 100 * 1024 * 1024),
    maxImageBytes: parseInteger(env.MEDIA_MAX_IMAGE_BYTES, "MEDIA_MAX_IMAGE_BYTES", DEFAULTS.maxImageBytes, 1_024, 100 * 1024 * 1024),
    maxDocumentBytes: parseInteger(env.MEDIA_MAX_DOCUMENT_BYTES, "MEDIA_MAX_DOCUMENT_BYTES", DEFAULTS.maxDocumentBytes, 1_024, 100 * 1024 * 1024),
    maxVoiceDurationMs: parseInteger(env.MEDIA_MAX_VOICE_DURATION_MS, "MEDIA_MAX_VOICE_DURATION_MS", DEFAULTS.maxVoiceDurationMs, 1_000, 60 * 60 * 1_000),
    maxImageWidth: parseInteger(env.MEDIA_MAX_IMAGE_WIDTH, "MEDIA_MAX_IMAGE_WIDTH", DEFAULTS.maxImageWidth, 1, 32_768),
    maxImageHeight: parseInteger(env.MEDIA_MAX_IMAGE_HEIGHT, "MEDIA_MAX_IMAGE_HEIGHT", DEFAULTS.maxImageHeight, 1, 32_768),
    maxImagePixels: parseInteger(env.MEDIA_MAX_IMAGE_PIXELS, "MEDIA_MAX_IMAGE_PIXELS", DEFAULTS.maxImagePixels, 1, 250_000_000),
    maxResultTextChars: parseInteger(env.MEDIA_MAX_RESULT_TEXT_CHARS, "MEDIA_MAX_RESULT_TEXT_CHARS", DEFAULTS.maxResultTextChars, 100, 20_000),
    retentionDays: parseInteger(env.MEDIA_RETENTION_DAYS, "MEDIA_RETENTION_DAYS", DEFAULTS.retentionDays, 1, 3_650),
    quarantineRetentionDays: parseInteger(env.MEDIA_QUARANTINE_RETENTION_DAYS, "MEDIA_QUARANTINE_RETENTION_DAYS", DEFAULTS.quarantineRetentionDays, 1, 3_650),
    storageDriver,
    transcriptionProvider,
    imageDescriptionProvider,
    processingVersion: textValue(env.MEDIA_PROCESSING_VERSION) || DEFAULTS.processingVersion,
    policyVersion: textValue(env.MEDIA_POLICY_VERSION) || DEFAULTS.policyVersion,
    allowedMimeTypes: parseMimeList(env.MEDIA_ALLOWED_MIME_TYPES, ["audio/ogg", "audio/opus", "audio/mpeg", "audio/wav", "image/jpeg", "image/png", "image/webp", "application/pdf"]),
    productionLike: Boolean(explicitProductionLike),
  };

  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(config.processingVersion)) throw new MediaProcessingConfigurationError("MEDIA_PROCESSING_VERSION is invalid.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(config.policyVersion)) throw new MediaProcessingConfigurationError("MEDIA_POLICY_VERSION is invalid.");
  if (config.retryMaxDelayMs < config.retryBaseDelayMs) throw new MediaProcessingConfigurationError("MEDIA_RETRY_MAX_DELAY_MS must be greater than or equal to MEDIA_RETRY_BASE_DELAY_MS.");
  if (config.storageDriver === "local") {
    const root = textValue(env.MEDIA_STORAGE_LOCAL_ROOT);
    if (!root || !isAbsolute(root)) throw new MediaProcessingConfigurationError("MEDIA_STORAGE_LOCAL_ROOT must be an absolute path when local media storage is selected.");
    const resolvedRoot = resolve(root);
    if (explicitProductionLike) throw new MediaProcessingConfigurationError("Local media storage is not allowed in production-like environments.", { code: "media_local_storage_forbidden" });
    config.storageRoot = resolvedRoot;
  } else if (textValue(env.MEDIA_STORAGE_LOCAL_ROOT)) {
    throw new MediaProcessingConfigurationError("MEDIA_STORAGE_LOCAL_ROOT must be omitted unless local storage is selected.");
  }
  if (explicitProductionLike && ["fake"].includes(transcriptionProvider)) {
    throw new MediaProcessingConfigurationError("Fake transcription providers are not allowed in production-like environments.", { code: "media_fake_provider_forbidden" });
  }
  if (explicitProductionLike && imageDescriptionProvider === "fake") {
    throw new MediaProcessingConfigurationError("Fake image-description providers are not allowed in production-like environments.", { code: "media_fake_provider_forbidden" });
  }
  if (enabled && storageDriver === "none") throw new MediaProcessingConfigurationError("Enabled media processing requires an explicit protected storage driver.", { code: "media_storage_required" });
  return Object.freeze(config);
}

export { DEFAULTS as MEDIA_PROCESSING_DEFAULTS };
