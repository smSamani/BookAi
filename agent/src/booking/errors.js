const SAFE_ERROR_CODE = /^BOOKING_FLOW_[A-Z0-9_]{2,79}$/;

export class BookingFlowError extends Error {
  constructor(code, message = "The booking workflow operation failed.", {
    retryable = false,
    category = "workflow",
    safeMessageKey,
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "BookingFlowError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "BOOKING_FLOW_FAILED";
    this.retryable = Boolean(retryable);
    this.category = category;
    this.safeMessageKey = safeMessageKey;
  }
}

export function safeBookingFlowError(error, fallbackCode = "BOOKING_FLOW_FAILED") {
  if (error instanceof BookingFlowError) return error;
  return new BookingFlowError(fallbackCode, "The booking workflow operation failed.", { cause: error });
}

export function bookingFlowFailure(error) {
  const safe = safeBookingFlowError(error);
  return Object.freeze({
    code: safe.code,
    retryable: safe.retryable,
  });
}
