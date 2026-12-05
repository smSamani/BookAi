import { RECIPIENT_TARGET_ALGORITHM } from "../security/recipientTargetProtector.js";

const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

export class RecipientTargetConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "RecipientTargetConfigurationError";
    this.code = "recipient_target_configuration_invalid";
  }
}

function normalizeVersion(value) {
  const version = String(value || "v1").trim();
  if (!VERSION_PATTERN.test(version)) {
    throw new RecipientTargetConfigurationError("MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION is invalid.");
  }
  return version;
}

export function resolveRecipientTargetConfig({ env = process.env, secrets, protectedMessagingEnabled = false } = {}) {
  if (!secrets || typeof secrets.getMessagingIdentityEncryptionKey !== "function") {
    throw new TypeError("A central secret configuration is required for recipient-target configuration.");
  }
  const key = secrets.getMessagingIdentityEncryptionKey();
  if (protectedMessagingEnabled && !key) {
    throw new RecipientTargetConfigurationError("MESSAGING_IDENTITY_ENCRYPTION_KEY is required when protected WhatsApp messaging is enabled.");
  }
  const config = {
    enabled: Boolean(key),
    algorithm: RECIPIENT_TARGET_ALGORITHM,
    keyVersion: normalizeVersion(env.MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION),
  };
  Object.defineProperty(config, "key", {
    value: key || null,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return Object.freeze(config);
}
