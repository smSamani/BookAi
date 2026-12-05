import { createHash } from "node:crypto";
import { relative, resolve, sep } from "node:path";

export const SOURCE_FILENAMES = Object.freeze({
  bookings: "bookings.json",
  idempotency: "booking-idempotency.json",
  settings: "admin-settings.json",
});

export const BOOKING_STATUSES = new Set([
  "submitted",
  "confirmed",
  "assigned",
  "collected",
  "diagnosing",
  "awaiting_parts",
  "repairing",
  "quality_check",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
]);

export const MESSAGE_ROLES = new Set(["customer", "technician", "admin", "system"]);
export const MESSAGE_STATUSES = new Set(["received", "queued", "sent", "delivered", "failed", "read"]);
export const IDEMPOTENCY_STATUSES = new Set(["processing", "completed", "failed"]);
export const FINDING_CATEGORIES = Object.freeze([
  "valid",
  "warning",
  "skipped",
  "duplicate",
  "conflict",
  "invalid",
  "blocked",
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BOOKING_REFERENCE_PATTERN = /^ATA-\d{8}-[A-Z0-9]{6}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class ImportError extends Error {
  constructor(code, message, { blocking = true } = {}) {
    super(message);
    this.name = "ImportError";
    this.code = code;
    this.blocking = blocking;
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]));
}

export function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

export function sha256(value) {
  return createHash("sha256").update(typeof value === "string" ? value : stableStringify(value), "utf8").digest("hex");
}

export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function isBookingReference(value) {
  return typeof value === "string" && BOOKING_REFERENCE_PATTERN.test(value);
}

export function isIsoTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime());
}

export function timestampToIso(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toISOString();
}

export function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function normalizeEmail(value) {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : null;
}

export function normalizePhone(value) {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

export function hashLabel(value) {
  return sha256(String(value)).slice(0, 12);
}

export function recordLabel({ reference, id, index, kind = "record" } = {}) {
  if (isBookingReference(reference)) return reference;
  if (isUuid(id)) return `${kind}-${id.slice(0, 8)}`;
  return `${kind}-index-${Number(index) + 1}`;
}

export function isPathInside(parentPath, childPath) {
  const parent = resolve(parentPath);
  const child = resolve(childPath);
  const childRelative = relative(parent, child);
  return childRelative === "" || (!childRelative.startsWith(`..${sep}`) && childRelative !== "..");
}

export function assertPathOutside(parentPath, childPath, code = "unsafe_output_path") {
  if (isPathInside(parentPath, childPath)) {
    throw new ImportError(code, "An import output path must be outside the JSON source directory.");
  }
}

export function assertSafeIdentifier(value, field = "identifier") {
  if (typeof value !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new ImportError("unsafe_database_identifier", `${field} must use a safe identifier.`);
  }
  return value;
}

export function safeErrorCode(error) {
  if (error?.code && /^[a-z0-9_]+$/.test(error.code)) return error.code;
  return "import_failed";
}

export function safeErrorMessage(error) {
  const code = safeErrorCode(error);
  if (code === "import_failed") return "Import failed before a safe result could be produced.";
  return `Import stopped with ${code}.`;
}
