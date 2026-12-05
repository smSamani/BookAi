const SAFE_ERROR_CODE = /^[A-Z][A-Z0-9_]{2,79}$/;

export class FoundationGraphError extends Error {
  constructor(code, message = "The foundation graph operation failed.", { retryable = false, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "FoundationGraphError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "AGENT_GRAPH_FAILED";
    this.retryable = Boolean(retryable);
  }
}

export function safeFoundationError(error, fallbackCode = "AGENT_GRAPH_FAILED") {
  if (error instanceof FoundationGraphError) return error;
  return new FoundationGraphError(fallbackCode, "The foundation graph operation failed.", {
    retryable: false,
    cause: error,
  });
}

export function foundationFailure(error) {
  const safe = safeFoundationError(error);
  return Object.freeze({
    code: safe.code,
    retryable: safe.retryable,
  });
}
