const SAFE_ERROR_CODE = /^INTENT_[A-Z0-9_]{2,70}$/;

export class IntentClassifierError extends Error {
  constructor(code, message = "Intent classification failed.", { retryable = false, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "IntentClassifierError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "INTENT_CLASSIFICATION_FAILED";
    this.retryable = Boolean(retryable);
  }
}

export function safeIntentError(error, fallbackCode = "INTENT_CLASSIFICATION_FAILED") {
  if (error instanceof IntentClassifierError) return error;
  return new IntentClassifierError(fallbackCode, "Intent classification failed.", { cause: error });
}

export function intentFailure(error, fallbackCode = "INTENT_CLASSIFICATION_FAILED") {
  const safe = safeIntentError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
