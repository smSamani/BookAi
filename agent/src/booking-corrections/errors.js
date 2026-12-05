export class BookingCorrectionError extends Error {
  constructor(code, message = "The booking correction could not be applied.", { retryable = false, category = "validation", cause } = {}) {
    super(message, { cause });
    this.name = "BookingCorrectionError";
    this.code = code;
    this.retryable = retryable;
    this.category = category;
  }
}

export function safeBookingCorrectionError(error, fallbackCode = "BOOKING_CORRECTION_PERSISTENCE_FAILED") {
  if (error instanceof BookingCorrectionError) return error;
  return new BookingCorrectionError(fallbackCode, "The booking correction could not be applied.", {
    retryable: true,
    category: "internal",
    cause: error,
  });
}
