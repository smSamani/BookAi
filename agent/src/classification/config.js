import { FoundationGraphError } from "../graph/errors.js";
import { INTENT_CLASSIFIER_VERSION, INTENT_POLICY_VERSION } from "../../../shared/contracts/intentClassification.js";

const DEFAULTS = Object.freeze({
  enabled: false,
  modelEnabled: false,
  confidenceThreshold: 0.72,
  ambiguityMargin: 0.10,
  timeoutMs: 5_000,
  maxInputChars: 4_000,
  maxParts: 32,
  supportedLanguages: Object.freeze(["en", "tr"]),
  classifierVersion: INTENT_CLASSIFIER_VERSION,
  policyVersion: INTENT_POLICY_VERSION,
});

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, fieldName, defaultValue) {
  if (value === undefined || textValue(value) === "") return defaultValue;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${fieldName} must be true or false.`);
}

function parseNumber(value, fieldName, defaultValue, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return defaultValue;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${fieldName} must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseInteger(value, fieldName, defaultValue, minimum, maximum) {
  const parsed = parseNumber(value, fieldName, defaultValue, minimum, maximum);
  if (!Number.isInteger(parsed)) throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${fieldName} must be an integer.`);
  return parsed;
}

function parseLanguages(value) {
  if (value === undefined || textValue(value) === "") return DEFAULTS.supportedLanguages;
  const languages = textValue(value).split(",").map((item) => item.trim()).filter(Boolean);
  if (!languages.length || languages.some((item) => !/^[a-z]{2,3}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/.test(item))) {
    throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", "INTENT_CLASSIFIER_SUPPORTED_LANGUAGES is invalid.");
  }
  return Object.freeze([...new Set(languages)]);
}

export function resolveIntentClassifierConfig({ env = process.env } = {}) {
  const config = {
    enabled: parseBoolean(env.INTENT_CLASSIFIER_ENABLED, "INTENT_CLASSIFIER_ENABLED", DEFAULTS.enabled),
    modelEnabled: parseBoolean(env.INTENT_CLASSIFIER_MODEL_ENABLED, "INTENT_CLASSIFIER_MODEL_ENABLED", DEFAULTS.modelEnabled),
    confidenceThreshold: parseNumber(env.INTENT_CLASSIFIER_CONFIDENCE_THRESHOLD, "INTENT_CLASSIFIER_CONFIDENCE_THRESHOLD", DEFAULTS.confidenceThreshold, 0, 1),
    ambiguityMargin: parseNumber(env.INTENT_CLASSIFIER_AMBIGUITY_MARGIN, "INTENT_CLASSIFIER_AMBIGUITY_MARGIN", DEFAULTS.ambiguityMargin, 0, 1),
    timeoutMs: parseInteger(env.INTENT_CLASSIFIER_TIMEOUT_MS, "INTENT_CLASSIFIER_TIMEOUT_MS", DEFAULTS.timeoutMs, 250, 30_000),
    maxInputChars: parseInteger(env.INTENT_CLASSIFIER_MAX_INPUT_CHARS, "INTENT_CLASSIFIER_MAX_INPUT_CHARS", DEFAULTS.maxInputChars, 256, 20_000),
    maxParts: parseInteger(env.INTENT_CLASSIFIER_MAX_PARTS, "INTENT_CLASSIFIER_MAX_PARTS", DEFAULTS.maxParts, 1, 64),
    supportedLanguages: parseLanguages(env.INTENT_CLASSIFIER_SUPPORTED_LANGUAGES),
    classifierVersion: DEFAULTS.classifierVersion,
    policyVersion: DEFAULTS.policyVersion,
  };
  return Object.freeze(config);
}

export { DEFAULTS as INTENT_CLASSIFIER_DEFAULTS };
