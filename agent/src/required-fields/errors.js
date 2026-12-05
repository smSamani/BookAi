const SAFE_ERROR_CODE = /^REQUIRED_FIELD_[A-Z0-9_]{2,79}$/;

export const REQUIRED_FIELD_ERROR_CODES = Object.freeze([
  "REQUIRED_FIELD_CONTEXT_INVALID",
  "REQUIRED_FIELD_WORKFLOW_UNSUPPORTED",
  "REQUIRED_FIELD_WORKFLOW_VERSION_UNSUPPORTED",
  "REQUIRED_FIELD_EVALUATION_VERSION_UNSUPPORTED",
  "REQUIRED_FIELD_UNKNOWN_FIELD",
  "REQUIRED_FIELD_REGISTRY_INVALID",
  "REQUIRED_FIELD_DUPLICATE_FIELD",
  "REQUIRED_FIELD_DEPENDENCY_UNKNOWN",
  "REQUIRED_FIELD_DEPENDENCY_CYCLE",
  "REQUIRED_FIELD_SOURCE_INVALID",
  "REQUIRED_FIELD_AUTHORITY_STATE_INVALID",
  "REQUIRED_FIELD_EVALUATION_FAILED",
]);

export class RequiredFieldError extends Error {
  constructor(code, message = "The required-field evaluation failed.", {
    retryable = false,
    category = "validation",
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "RequiredFieldError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "REQUIRED_FIELD_EVALUATION_FAILED";
    this.retryable = Boolean(retryable);
    this.category = category;
  }
}

export function safeRequiredFieldError(error, fallbackCode = "REQUIRED_FIELD_EVALUATION_FAILED") {
  if (error instanceof RequiredFieldError) return error;
  return new RequiredFieldError(fallbackCode, "The required-field evaluation failed.", { cause: error });
}

export function requiredFieldFailure(error, fallbackCode = "REQUIRED_FIELD_EVALUATION_FAILED") {
  const safe = safeRequiredFieldError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
