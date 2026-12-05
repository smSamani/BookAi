import { redactSensitiveText } from "../security/redaction.js";

export const MEDIA_ERROR_CODES = Object.freeze([
  "media_provider_unavailable",
  "media_provider_timeout",
  "media_download_timeout",
  "media_download_too_large",
  "media_mime_mismatch",
  "media_signature_invalid",
  "media_extension_mismatch",
  "media_duration_exceeded",
  "media_dimensions_exceeded",
  "media_pixel_limit_exceeded",
  "media_unsupported_type",
  "media_quarantined",
  "media_storage_failed",
  "media_result_invalid",
  "media_processing_failed",
  "media_processing_disabled",
]);

export class MediaProcessingError extends Error {
  constructor(code, message, { cause, retryable = false, quarantine = false, details } = {}) {
    super(message, { cause });
    this.name = "MediaProcessingError";
    this.code = MEDIA_ERROR_CODES.includes(code) ? code : "media_processing_failed";
    this.retryable = Boolean(retryable);
    this.quarantine = Boolean(quarantine);
    if (details) this.details = details;
  }
}

export function safeMediaError(error, fallbackCode = "media_processing_failed") {
  if (error instanceof MediaProcessingError) return error;
  return new MediaProcessingError(fallbackCode, redactSensitiveText(error?.message || "Media processing failed."), {
    cause: error,
    retryable: error?.retryable !== false,
  });
}

export function sanitizeMediaError(error) {
  return String(error?.code || "media_processing_failed").slice(0, 100);
}
