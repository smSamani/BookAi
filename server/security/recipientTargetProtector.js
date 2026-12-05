import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

export const RECIPIENT_TARGET_ALGORITHM = "aes-256-gcm";
export const RECIPIENT_TARGET_ENVELOPE_VERSION = "rt1";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const DIRECT_WHATSAPP_TARGET_PATTERN = /^(?:\d+@(?:c\.us|lid))$/;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENVELOPE_PART_PATTERN = /^[A-Za-z0-9_-]+$/;

export class RecipientTargetProtectionError extends Error {
  constructor(code, message, { cause } = {}) {
    super(message, { cause });
    this.name = "RecipientTargetProtectionError";
    this.code = code;
  }
}

function protectionError(code, message, options = {}) {
  return new RecipientTargetProtectionError(code, message, options);
}

function decodeBase64Key(value) {
  if (Buffer.isBuffer(value)) {
    if (value.length !== KEY_BYTES) throw protectionError("recipient_target_key_invalid", "The recipient-target encryption key is invalid.");
    return Buffer.from(value);
  }
  if (typeof value !== "string" || !value.trim()) {
    throw protectionError("recipient_target_key_required", "The recipient-target encryption key is required.");
  }
  const encoded = value.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) {
    throw protectionError("recipient_target_key_invalid", "The recipient-target encryption key is invalid.");
  }
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length !== KEY_BYTES || decoded.toString("base64") !== encoded) {
    throw protectionError("recipient_target_key_invalid", "The recipient-target encryption key is invalid.");
  }
  return decoded;
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function decodeBase64Url(value, field) {
  if (typeof value !== "string" || !ENVELOPE_PART_PATTERN.test(value)) {
    throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.");
  }
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const decoded = Buffer.from(padded, "base64");
    if (!decoded.length || encodeBase64Url(decoded) !== value) throw new Error(`${field} is invalid`);
    return decoded;
  } catch (error) {
    throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.", { cause: error });
  }
}

function normalizeVersion(value) {
  const version = String(value || "").trim();
  if (!VERSION_PATTERN.test(version)) throw protectionError("recipient_target_version_invalid", "The recipient-target key version is invalid.");
  return version;
}

function normalizeIdentityContext(value) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw protectionError("recipient_target_context_invalid", "The recipient-target identity context is invalid.");
  }
  return value.toLowerCase();
}

export function normalizeRecipientTarget(channel, value) {
  if (channel === "telegram") {
    if (typeof value !== "string" || !/^[1-9][0-9]{0,15}$/u.test(value) || BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw protectionError("recipient_target_invalid", "The Telegram recipient target is invalid.");
    }
    return value;
  }
  if (channel !== "whatsapp") throw protectionError("recipient_target_channel_invalid", "The recipient-target channel is unsupported.");
  if (typeof value !== "string") throw protectionError("recipient_target_invalid", "The WhatsApp recipient target is invalid.");
  const normalized = value.normalize("NFKC").trim();
  if (!DIRECT_WHATSAPP_TARGET_PATTERN.test(normalized)) {
    throw protectionError("recipient_target_invalid", "The WhatsApp recipient target is invalid.");
  }
  return normalized;
}

function associatedData(channel, identityId, envelopeVersion) {
  return Buffer.from(`${envelopeVersion}|${channel}|${normalizeIdentityContext(identityId)}`, "utf8");
}

function parseEnvelope(value) {
  if (typeof value !== "string") throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.");
  const parts = value.split(".");
  if (parts.length !== 5 || parts[0] !== RECIPIENT_TARGET_ENVELOPE_VERSION || !VERSION_PATTERN.test(parts[1])) {
    throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.");
  }
  return {
    envelopeVersion: parts[0],
    keyVersion: parts[1],
    iv: decodeBase64Url(parts[2], "iv"),
    tag: decodeBase64Url(parts[3], "tag"),
    ciphertext: decodeBase64Url(parts[4], "ciphertext"),
  };
}

export function createRecipientTargetProtector({ key, keyVersion = "v1", keys } = {}) {
  const activeKeyVersion = normalizeVersion(keyVersion);
  const keyRing = new Map();
  if (keys && typeof keys === "object") {
    for (const [version, value] of Object.entries(keys)) keyRing.set(normalizeVersion(version), decodeBase64Key(value));
  }
  if (!keyRing.has(activeKeyVersion)) keyRing.set(activeKeyVersion, decodeBase64Key(key));
  const ring = new Map([...keyRing].map(([version, value]) => [version, Buffer.from(value)]));

  function protect({ channel, normalizedTarget, identityId } = {}) {
    const target = normalizeRecipientTarget(channel, normalizedTarget);
    const context = associatedData(channel, identityId, RECIPIENT_TARGET_ENVELOPE_VERSION);
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(RECIPIENT_TARGET_ALGORITHM, ring.get(activeKeyVersion), iv);
    cipher.setAAD(context);
    const ciphertext = Buffer.concat([cipher.update(target, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Object.freeze({
      ciphertext: [
        RECIPIENT_TARGET_ENVELOPE_VERSION,
        activeKeyVersion,
        encodeBase64Url(iv),
        encodeBase64Url(tag),
        encodeBase64Url(ciphertext),
      ].join("."),
      keyVersion: activeKeyVersion,
      algorithm: RECIPIENT_TARGET_ALGORITHM,
    });
  }

  function reveal({ channel, identityId, ciphertext, keyVersion, algorithm } = {}) {
    if (algorithm !== RECIPIENT_TARGET_ALGORITHM) {
      throw protectionError("recipient_target_algorithm_unsupported", "The protected recipient target algorithm is unsupported.");
    }
    const envelope = parseEnvelope(ciphertext);
    if (keyVersion !== undefined && normalizeVersion(keyVersion) !== envelope.keyVersion) {
      throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.");
    }
    const decryptionKey = ring.get(envelope.keyVersion);
    if (!decryptionKey) throw protectionError("recipient_target_key_version_unknown", "The protected recipient target key version is unavailable.");
    if (envelope.iv.length !== IV_BYTES || envelope.tag.length !== 16) {
      throw protectionError("recipient_target_envelope_invalid", "The protected recipient target envelope is invalid.");
    }
    try {
      const decipher = createDecipheriv(RECIPIENT_TARGET_ALGORITHM, decryptionKey, envelope.iv);
      decipher.setAAD(associatedData(channel, identityId, envelope.envelopeVersion));
      decipher.setAuthTag(envelope.tag);
      const plaintext = Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]).toString("utf8");
      return normalizeRecipientTarget(channel, plaintext);
    } catch (error) {
      throw protectionError("recipient_target_decrypt_failed", "The protected recipient target could not be authenticated.", { cause: error });
    }
  }

  return Object.freeze({
    algorithm: RECIPIENT_TARGET_ALGORITHM,
    activeKeyVersion,
    protect,
    reveal,
  });
}
