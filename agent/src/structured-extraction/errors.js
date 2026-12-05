const SAFE_ERROR_CODE = /^STRUCTURED_EXTRACTION_[A-Z0-9_]{2,80}$/;

export const STRUCTURED_EXTRACTION_ERROR_CODES = Object.freeze([
  "STRUCTURED_EXTRACTION_INPUT_INVALID",
  "STRUCTURED_EXTRACTION_INPUT_TOO_LARGE",
  "STRUCTURED_EXTRACTION_FIELD_UNSUPPORTED",
  "STRUCTURED_EXTRACTION_PROVIDER_DISABLED",
  "STRUCTURED_EXTRACTION_PROVIDER_TIMEOUT",
  "STRUCTURED_EXTRACTION_PROVIDER_UNAVAILABLE",
  "STRUCTURED_EXTRACTION_PROVIDER_OUTPUT_INVALID",
  "STRUCTURED_EXTRACTION_AMBIGUOUS",
  "STRUCTURED_EXTRACTION_CONFLICT",
  "STRUCTURED_EXTRACTION_FAILED",
]);

export class StructuredExtractionError extends Error {
  constructor(code, message = "Structured extraction failed.", { retryable = false, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "StructuredExtractionError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "STRUCTURED_EXTRACTION_FAILED";
    this.retryable = Boolean(retryable);
  }
}

export function safeStructuredExtractionError(error, fallbackCode = "STRUCTURED_EXTRACTION_FAILED") {
  if (error instanceof StructuredExtractionError) return error;
  return new StructuredExtractionError(fallbackCode, "Structured extraction failed.", { cause: error });
}

export function structuredExtractionFailure(error, fallbackCode = "STRUCTURED_EXTRACTION_FAILED") {
  const safe = safeStructuredExtractionError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
