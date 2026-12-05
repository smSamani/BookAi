const SAFE_ERROR_CODE = /^CUSTOMER_RESPONSE_[A-Z0-9_]{2,79}$/;

export class CustomerResponseError extends Error {
  constructor(code, message = "The customer response operation failed.", {
    retryable = false,
    category = "workflow",
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "CustomerResponseError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "CUSTOMER_RESPONSE_FAILED";
    this.retryable = Boolean(retryable);
    this.category = category;
  }
}

export function safeCustomerResponseError(error, fallbackCode = "CUSTOMER_RESPONSE_FAILED") {
  if (error instanceof CustomerResponseError) return error;
  return new CustomerResponseError(fallbackCode, "The customer response operation failed.", { cause: error });
}

export function customerResponseFailure(error, fallbackCode = "CUSTOMER_RESPONSE_FAILED") {
  const safe = safeCustomerResponseError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
