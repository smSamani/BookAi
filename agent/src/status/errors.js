const SAFE_ERROR_CODE = /^STATUS_FLOW_[A-Z0-9_]{2,79}$/;

export class StatusFlowError extends Error {
  constructor(code, message = "The status workflow operation failed.", {
    retryable = false,
    category = "workflow",
    safeMessageKey,
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "StatusFlowError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "STATUS_FLOW_FAILED";
    this.retryable = Boolean(retryable);
    this.category = category;
    this.safeMessageKey = safeMessageKey;
  }
}

export function safeStatusFlowError(error, fallbackCode = "STATUS_FLOW_FAILED") {
  if (error instanceof StatusFlowError) return error;
  return new StatusFlowError(fallbackCode, "The status workflow operation failed.", { cause: error });
}

export function statusFlowFailure(error, fallbackCode = "STATUS_FLOW_FAILED") {
  const safe = safeStatusFlowError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
