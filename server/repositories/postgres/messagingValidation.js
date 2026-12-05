import { createHash } from "node:crypto";
import { redactSensitiveText } from "../../security/redaction.js";
import { repositoryValidationError } from "../repositoryErrors.js";

export const CHANNELS = new Set(["whatsapp", "telegram", "web"]);
export const MESSAGE_CHANNELS = new Set(["website", "web", "whatsapp", "telegram", "internal"]);
export const MESSAGE_DIRECTIONS = new Set(["inbound", "outbound"]);
export const MESSAGE_CONTENT_TYPES = new Set(["text", "voice", "image", "document", "location", "system", "unsupported", "media"]);
export const MESSAGE_STATUSES = new Set(["received", "pending", "processing", "queued", "sent", "delivered", "read", "failed", "dead_letter"]);
export const MESSAGE_SENDER_TYPES = new Set(["customer", "staff", "agent", "system", "channel"]);
export const CONVERSATION_STATUSES = new Set(["active", "paused_for_human", "closed", "blocked"]);
export const INBOUND_EVENT_STATUSES = new Set(["pending", "processing", "processed", "failed", "dead_letter"]);
export const OUTBOX_STATUSES = new Set(["pending", "processing", "sent", "delivered", "read", "failed", "dead_letter"]);
export const OUTBOX_SEND_PHASES = new Set(["not_started", "claimed", "submission_started", "provider_accepted", "outcome_unknown"]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
const SENSITIVE_KEY_PATTERN = /password|passwd|secret|token|api[-_]?key|authorization|cookie|credential/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function requiredUuid(value, field) {
  if (!isUuid(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return String(value);
}

export function optionalUuid(value, field) {
  if (value === undefined || value === null || value === "") return null;
  return requiredUuid(value, field);
}

export function requiredChoice(value, choices, field) {
  const normalized = String(value || "");
  if (!choices.has(normalized)) throw repositoryValidationError(`${field} is unsupported.`);
  return normalized;
}

export function nullableString(value, field, maxLength = 512) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw repositoryValidationError(`${field} must be a string.`);
  if (value.length > maxLength) throw repositoryValidationError(`${field} is too long.`);
  return value;
}

export function requiredString(value, field, maxLength = 512) {
  if (typeof value !== "string" || value.trim() === "") throw repositoryValidationError(`${field} is required.`);
  if (value.length > maxLength) throw repositoryValidationError(`${field} is too long.`);
  return value;
}

export function timestamp(value, field, fallback = new Date()) {
  const candidate = value === undefined || value === null ? fallback : value;
  const parsed = candidate instanceof Date ? candidate : new Date(candidate);
  if (!Number.isFinite(parsed.getTime())) throw repositoryValidationError(`${field} must be a valid timestamp.`);
  return parsed.toISOString();
}

function assertSafeJsonValue(value, path, seen) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw repositoryValidationError(`${path} must contain finite JSON numbers.`);
    return;
  }
  if (typeof value !== "object") throw repositoryValidationError(`${path} must contain JSON values only.`);
  if (seen.has(value)) throw repositoryValidationError(`${path} must not contain circular values.`);
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSafeJsonValue(entry, `${path}[${index}]`, seen));
  } else {
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) throw repositoryValidationError(`${path}.` + key + " is not allowed in metadata.");
      assertSafeJsonValue(entry, `${path}.` + key, seen);
    }
  }
  seen.delete(value);
}

export function jsonObject(value, field, maxLength = 32_000) {
  const object = value === undefined || value === null ? {} : value;
  if (typeof object !== "object" || Array.isArray(object)) throw repositoryValidationError(`${field} must be a JSON object.`);
  assertSafeJsonValue(object, field, new Set());
  const serialized = JSON.stringify(object);
  if (serialized.length > maxLength) throw repositoryValidationError(`${field} is too large.`);
  return object;
}

function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
}

export function hashPayload(payload) {
  if (payload === undefined) throw repositoryValidationError("payload or payloadHash is required.");
  const serialized = stableJson(payload);
  if (typeof serialized !== "string") throw repositoryValidationError("payload must be JSON serializable.");
  return createHash("sha256").update(serialized, "utf8").digest("hex");
}

export function normalizeExternalUserId(value) {
  return requiredString(String(value ?? "").normalize("NFKC").trim(), "externalUserId", 512);
}

export function hashExternalUserId(channel, externalUserId) {
  const normalizedChannel = requiredChoice(channel, CHANNELS, "channel");
  const normalizedId = normalizeExternalUserId(externalUserId);
  return createHash("sha256").update(`${normalizedChannel}:${normalizedId}`, "utf8").digest("hex");
}

export function validateHash(value, field) {
  if (typeof value !== "string" || !HASH_PATTERN.test(value)) throw repositoryValidationError(`${field} must be a lowercase SHA-256 hash.`);
  return value;
}

export function sanitizeFailure(value) {
  if (value === undefined || value === null || value === "") return null;
  return redactSensitiveText(String(value))
    .replace(/\b(?:password|passwd|secret|token|api[-_]?key|authorization)\s*[=:]\s*[^\s,;]+/gi, "[redacted]")
    .slice(0, 500);
}
