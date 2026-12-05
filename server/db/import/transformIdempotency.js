import { addFinding } from "./importReport.js";
import {
  IDEMPOTENCY_STATUSES,
  cloneJson,
  hashLabel,
  isBookingReference,
  isIsoTimestamp,
  isPlainObject,
  isUuid,
  sha256,
  stableStringify,
  timestampToIso,
} from "./importUtils.js";

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;
const FINGERPRINT_PATTERN = /^[0-9a-f]{64}$/;

function isStaleProcessing(record) {
  const timestamp = record.updatedAt || record.createdAt;
  if (!isIsoTimestamp(timestamp)) return true;
  return Date.parse(timestamp) < Date.now() - 5 * 60 * 1000;
}

export function transformIdempotency({ records, report, source = "booking-idempotency.json" } = {}) {
  const candidates = [];
  const byKey = new Map();
  for (let index = 0; index < (records || []).length; index += 1) {
    const raw = records[index];
    const label = `idempotency-index-${index + 1}`;
    if (!isPlainObject(raw)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_record", source, recordLabel: label, message: "An idempotency record is not an object.", blocking: true });
      continue;
    }
    const key = typeof raw.key === "string" ? raw.key : raw.idempotencyKey;
    const fingerprint = typeof raw.fingerprint === "string" ? raw.fingerprint : raw.requestFingerprint;
    const status = typeof raw.status === "string" ? raw.status : "";
    const recordLabelValue = hashLabel(key || label);
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_key", source, recordLabel: recordLabelValue, message: "An idempotency key has an invalid format.", blocking: true });
      continue;
    }
    if (typeof fingerprint !== "string" || !FINGERPRINT_PATTERN.test(fingerprint)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_fingerprint", source, recordLabel: recordLabelValue, message: "An idempotency fingerprint must be a lowercase SHA-256 value.", blocking: true });
      continue;
    }
    if (!IDEMPOTENCY_STATUSES.has(status)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_status", source, recordLabel: recordLabelValue, message: "An idempotency record has an unsupported status.", blocking: true });
      continue;
    }
    const bookingId = raw.bookingId || raw.booking_id || null;
    const bookingReference = raw.bookingReference || raw.booking_reference || null;
    if (bookingId !== null && !isUuid(bookingId)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_booking_id", source, recordLabel: recordLabelValue, message: "An idempotency booking id is not a UUID.", blocking: true });
      continue;
    }
    if (bookingReference !== null && !isBookingReference(bookingReference)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_booking_reference", source, recordLabel: recordLabelValue, message: "An idempotency booking reference is invalid.", blocking: true });
      continue;
    }
    if (status === "completed" && !bookingId && !bookingReference) {
      addFinding(report, { category: "blocked", code: "orphan_completed_idempotency", source, recordLabel: recordLabelValue, message: "A completed idempotency record has no booking relationship and cannot be imported.", blocking: true });
      continue;
    }
    if (status === "processing") {
      addFinding(report, { category: "skipped", code: isStaleProcessing(raw) ? "skipped_stale_processing" : "skipped_processing_record", source, recordLabel: recordLabelValue, message: "Processing locks are not imported; active work must be re-established explicitly." });
      continue;
    }
    if (status === "failed") {
      addFinding(report, { category: "skipped", code: "skipped_failed_idempotency", source, recordLabel: recordLabelValue, message: "Failed prototype reservations are not carried into the authoritative idempotency table." });
      continue;
    }
    if (!isPlainObject(raw.response) && !isPlainObject(raw.responsePayload)) {
      addFinding(report, { category: "invalid", code: "invalid_idempotency_response", source, recordLabel: recordLabelValue, message: "A completed idempotency record must preserve an object response payload.", blocking: true });
      continue;
    }
    const response = cloneJson(raw.response || raw.responsePayload);
    const normalized = {
      key,
      fingerprint,
      status,
      bookingId,
      bookingReference,
      response,
      createdAt: timestampToIso(raw.createdAt) || null,
      updatedAt: timestampToIso(raw.updatedAt) || timestampToIso(raw.createdAt) || null,
      expiresAt: raw.expiresAt ? timestampToIso(raw.expiresAt) : null,
    };
    const semanticFingerprint = sha256(stableStringify(normalized));
    const previous = byKey.get(key);
    if (previous) {
      if (previous.semanticFingerprint === semanticFingerprint) {
        addFinding(report, { category: "duplicate", code: "duplicate_idempotency_identical", source, recordLabel: recordLabelValue, message: "An exact duplicate idempotency record was ignored." });
      } else {
        addFinding(report, { category: "conflict", code: "duplicate_idempotency_conflict", source, recordLabel: recordLabelValue, message: "The same idempotency key has materially different source data.", blocking: true });
      }
      continue;
    }
    byKey.set(key, { semanticFingerprint });
    candidates.push({ input: normalized, sourceLabel: recordLabelValue, sourceFingerprint: semanticFingerprint });
    addFinding(report, { category: "valid", code: "valid_completed_idempotency", source, recordLabel: recordLabelValue, message: "Completed idempotency record passed import validation." });
  }
  return { records: candidates };
}
