import {
  BOOKING_DRAFT_MAX_STATE_BYTES as DEFAULT_MAX_STATE_BYTES,
  BOOKING_DRAFT_SCHEMA_VERSION as SUPPORTED_SCHEMA_VERSION,
} from "../../shared/contracts/bookingDraft.js";

export const BOOKING_DRAFT_DEFAULT_INACTIVITY_TTL_MS = 24 * 60 * 60 * 1_000;
export const BOOKING_DRAFT_MIN_INACTIVITY_TTL_MS = 5 * 60 * 1_000;
export const BOOKING_DRAFT_MAX_INACTIVITY_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

function boundedInteger(value, field, minimum, maximum) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new TypeError(`${field} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

export function getBookingDraftConfig(env = process.env) {
  const ttl = env.BOOKING_DRAFT_INACTIVITY_TTL_MS === undefined || env.BOOKING_DRAFT_INACTIVITY_TTL_MS === ""
    ? BOOKING_DRAFT_DEFAULT_INACTIVITY_TTL_MS
    : boundedInteger(env.BOOKING_DRAFT_INACTIVITY_TTL_MS, "BOOKING_DRAFT_INACTIVITY_TTL_MS", BOOKING_DRAFT_MIN_INACTIVITY_TTL_MS, BOOKING_DRAFT_MAX_INACTIVITY_TTL_MS);
  const maxStateBytes = env.BOOKING_DRAFT_MAX_STATE_BYTES === undefined || env.BOOKING_DRAFT_MAX_STATE_BYTES === ""
    ? DEFAULT_MAX_STATE_BYTES
    : boundedInteger(env.BOOKING_DRAFT_MAX_STATE_BYTES, "BOOKING_DRAFT_MAX_STATE_BYTES", 4_096, DEFAULT_MAX_STATE_BYTES);
  const schemaVersion = String(env.BOOKING_DRAFT_SCHEMA_VERSION || SUPPORTED_SCHEMA_VERSION).trim();
  if (schemaVersion !== SUPPORTED_SCHEMA_VERSION) throw new TypeError("BOOKING_DRAFT_SCHEMA_VERSION is unsupported.");
  return Object.freeze({ schemaVersion, inactivityTtlMs: ttl, maxStateBytes });
}
