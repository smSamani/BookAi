const PROVIDER_ENV_NAMES = Object.freeze({
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
});
export const MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME = "MESSAGING_IDENTITY_ENCRYPTION_KEY";

const MAX_SECRET_LENGTH = 4_096;
const PLACEHOLDER_PATTERN = /^(?:change[-_]?me|changeme|example|test|test[-_.].*|fixture|fixture[-_.].*|dummy|demo|demo[-_.].*|placeholder|your[-_]?api[-_]?key|replace[-_]?me|secret|password)$/i;

export class SecretConfigurationError extends Error {
  constructor(message, { code = "secret_configuration_invalid", cause } = {}) {
    super(message, { cause });
    this.name = "SecretConfigurationError";
    this.code = code;
  }
}

function normalizeValue(name, rawValue, { productionLike, required }) {
  if (rawValue === undefined || rawValue === null) {
    if (required) throw new SecretConfigurationError(`${name} is required.`, { code: "secret_configuration_required" });
    return "";
  }
  if (typeof rawValue !== "string") {
    throw new SecretConfigurationError(`${name} must be provided as a string.`);
  }
  const value = rawValue.trim();
  if (!value) {
    if (required) throw new SecretConfigurationError(`${name} is required.`, { code: "secret_configuration_required" });
    return "";
  }
  if (value.length > MAX_SECRET_LENGTH) throw new SecretConfigurationError(`${name} is too long.`);
  if (productionLike && PLACEHOLDER_PATTERN.test(value)) {
    throw new SecretConfigurationError(`${name} contains a placeholder value.`);
  }
  return value;
}

function normalizeMessagingEncryptionKey(rawValue, { productionLike, required }) {
  const value = normalizeValue(MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME, rawValue, { productionLike, required });
  if (!value) return "";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw new SecretConfigurationError(`${MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME} must be canonical base64.`);
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.length !== 32 || decoded.toString("base64") !== value) {
    throw new SecretConfigurationError(`${MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME} must encode exactly 32 bytes.`);
  }
  return value;
}

function providerMetadata(provider, configured, reference) {
  return Object.freeze({
    configured,
    source: configured ? "environment" : "missing",
    reference,
    provider,
  });
}

export function createSecretConfig({ env = process.env, productionLike = false, required = [] } = {}) {
  const requiredNames = new Set(required);
  const values = Object.freeze({
    gemini: normalizeValue(PROVIDER_ENV_NAMES.gemini, env[PROVIDER_ENV_NAMES.gemini], {
      productionLike,
      required: requiredNames.has(PROVIDER_ENV_NAMES.gemini),
    }),
    openai: normalizeValue(PROVIDER_ENV_NAMES.openai, env[PROVIDER_ENV_NAMES.openai], {
      productionLike,
      required: requiredNames.has(PROVIDER_ENV_NAMES.openai),
    }),
    messagingIdentityEncryption: normalizeMessagingEncryptionKey(env[MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME], {
      productionLike,
      required: requiredNames.has(MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME),
    }),
  });
  const metadata = Object.freeze({
    providers: Object.freeze({
      gemini: providerMetadata("gemini", Boolean(values.gemini), PROVIDER_ENV_NAMES.gemini),
      openai: providerMetadata("openai", Boolean(values.openai), PROVIDER_ENV_NAMES.openai),
    }),
    protectedValues: Object.freeze({
      messagingIdentityEncryption: providerMetadata(
        "messaging_identity_encryption",
        Boolean(values.messagingIdentityEncryption),
        MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME,
      ),
    }),
  });

  return Object.freeze({
    getProviderSecret(provider) {
      return values[provider === "openai" ? "openai" : "gemini"];
    },
    getSecret(name) {
      const provider = Object.entries(PROVIDER_ENV_NAMES).find(([, envName]) => envName === name)?.[0];
      if (provider) return values[provider];
      if (name === MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME) return values.messagingIdentityEncryption;
      throw new SecretConfigurationError(`Secret ${name} is not an approved application secret.`);
    },
    getMessagingIdentityEncryptionKey() {
      return values.messagingIdentityEncryption;
    },
    describeProvider(provider) {
      return metadata.providers[provider === "openai" ? "openai" : "gemini"];
    },
    metadata,
  });
}

export const providerEnvironmentNames = PROVIDER_ENV_NAMES;
export const secretPlaceholderPattern = PLACEHOLDER_PATTERN;
