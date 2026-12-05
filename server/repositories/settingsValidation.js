import { repositoryValidationError } from "./repositoryErrors.js";

const SETTING_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,127}$/;
const SECRET_KEY_PATTERN = /(?:api[_-]?key|password|passwd|secret|token|private[_-]?key|access[_-]?key)/i;
const SECRET_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,255}$/;
const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function containsSecretKey(value) {
  if (Array.isArray(value)) return value.some(containsSecretKey);
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, child]) => SECRET_KEY_PATTERN.test(key) || containsSecretKey(child));
}

export function isSecretSettingKey(key) {
  return typeof key === "string" && SECRET_KEY_PATTERN.test(key);
}

export function settingValueType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "string") return "string";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw repositoryValidationError("Setting values must contain finite numbers.");
    return "number";
  }
  if (typeof value === "boolean") return "boolean";
  if (isPlainObject(value)) return "object";
  throw repositoryValidationError("Setting values must be JSON-compatible.");
}

export function validateSettingKey(key) {
  const parts = typeof key === "string" ? key.split(".") : [];
  if (typeof key !== "string" || !SETTING_KEY_PATTERN.test(key) || parts.some((part) => RESERVED_KEYS.has(part.toLowerCase()))) {
    throw repositoryValidationError("Setting keys must use the approved lowercase identifier format.");
  }
  return key;
}

export function validateSecretReference(secretReference) {
  if (typeof secretReference !== "string" || !SECRET_REFERENCE_PATTERN.test(secretReference)) {
    throw repositoryValidationError("Secret settings require a valid secret reference.");
  }
  if (
    secretReference.includes("..")
    || /[\r\n\s\\$`=@]/.test(secretReference)
    || /^(?:https?|postgres(?:ql)?):\/\//i.test(secretReference)
  ) {
    throw repositoryValidationError("Secret settings require a safe, non-credential reference.");
  }
  return secretReference;
}

export function validateSettingInput({ key, value, valueType, isSecretReference = false, secretReference = null } = {}) {
  validateSettingKey(key);
  const normalizedValue = value === undefined && isSecretReference ? {} : value;
  const inferredType = settingValueType(normalizedValue);
  try {
    JSON.stringify(normalizedValue);
  } catch {
    throw repositoryValidationError("Setting values must be JSON-serializable.");
  }
  if (valueType !== undefined && valueType !== inferredType) {
    throw repositoryValidationError("Setting valueType does not match the JSON value.");
  }
  if (isSecretReference) {
    if (inferredType !== "object" || Object.keys(normalizedValue).length > 0) {
      throw repositoryValidationError("Secret settings must store an empty JSON object and a reference name.");
    }
    validateSecretReference(secretReference);
  } else {
    if (secretReference !== null && secretReference !== undefined) {
      throw repositoryValidationError("Non-secret settings cannot include a secret reference.");
    }
    if (SECRET_KEY_PATTERN.test(key) || containsSecretKey(normalizedValue)) {
      throw repositoryValidationError("Plaintext secret values are not accepted by the settings repository.");
    }
  }
  return {
    key,
    value: normalizedValue,
    valueType: inferredType,
    isSecretReference: Boolean(isSecretReference),
    secretReference: isSecretReference ? secretReference : null,
  };
}

export function redactSecretFields(value) {
  if (Array.isArray(value)) return value.map(redactSecretFields);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_KEY_PATTERN.test(key))
      .map(([key, child]) => [key, redactSecretFields(child)]),
  );
}
