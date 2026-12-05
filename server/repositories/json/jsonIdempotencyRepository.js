import * as defaultStore from "../../services/bookingIdempotencyStore.js";
import { repositoryValidationError } from "../repositoryErrors.js";

function recordToDomain(record) {
  if (!record) return undefined;
  return {
    id: null,
    key: record.key,
    fingerprint: record.fingerprint,
    status: record.status,
    bookingId: record.bookingId || null,
    bookingReference: record.bookingReference || null,
    response: record.storedResponse || null,
    failureCode: record.failureCode || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: null,
  };
}

function validateInput({ key, fingerprint } = {}) {
  if (typeof key !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(key)
    || ["__proto__", "constructor", "prototype"].includes(key.toLowerCase())) {
    throw repositoryValidationError("Idempotency key has an invalid format.");
  }
  if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint)) {
    throw repositoryValidationError("Request fingerprint must be a lowercase SHA-256 value.");
  }
}

export function createJsonIdempotencyRepository({ store = defaultStore } = {}) {
  return Object.freeze({
    async reserve(input) {
      validateInput(input);
      const result = await store.reserveBookingIdempotency(input);
      return { ...result, record: recordToDomain(result.record), response: result.response };
    },

    async findByKey(key) {
      if (typeof store.findBookingIdempotency !== "function") return undefined;
      return recordToDomain(await store.findBookingIdempotency(key));
    },

    async markCompleted(input) {
      validateInput(input);
      const record = await store.completeBookingIdempotency({
        ...input,
        response: input.response,
      });
      return recordToDomain(record);
    },

    async markFailed(input) {
      validateInput(input);
      return recordToDomain(await store.failBookingIdempotency(input));
    },

    async reconcileCompletedBooking(input) {
      validateInput(input);
      return recordToDomain(await store.attachBookingToIdempotency(input));
    },

    async deleteExpired() {
      if (typeof store.deleteExpiredBookingIdempotency !== "function") return 0;
      return store.deleteExpiredBookingIdempotency();
    },
  });
}
