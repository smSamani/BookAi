import { createHash } from "node:crypto";
import { intentClassifierResultSchema, validateIntentClassifierInput, INTENT_CLASSIFIER_VERSION, INTENT_POLICY_VERSION } from "../../../shared/contracts/intentClassification.js";
import { INTENT_CLASSIFIER_DEFAULTS, resolveIntentClassifierConfig } from "./config.js";
import { IntentClassifierError, safeIntentError } from "./errors.js";
import { projectNormalizedTurn } from "./projection.js";
import { classifyWithRules } from "./rules.js";
import { assertIntentClassificationProvider, validateIntentClassifierProviderResult } from "./provider.js";

function confidenceBucket(value) {
  if (value < 0.5) return "low";
  if (value < 0.8) return "medium";
  return "high";
}

function safeDuration(clock, startedAt) {
  const now = typeof clock === "function" ? clock() : new Date();
  const end = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return Number.isFinite(end) && Number.isFinite(startedAt) ? Math.max(0, end - startedAt) : undefined;
}

function abortError() {
  return new IntentClassifierError("INTENT_PROVIDER_TIMEOUT", "The classifier provider timed out.", { retryable: true });
}

function safeResult({ intent, confidence, source, requiresClarification, reasonCodes, config, provider, model }) {
  const parsed = intentClassifierResultSchema.parse({
    intent,
    confidence,
    source,
    requiresClarification,
    reasonCodes: [...new Set(reasonCodes)],
    classifierVersion: config.classifierVersion || INTENT_CLASSIFIER_VERSION,
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    policyVersion: config.policyVersion || INTENT_POLICY_VERSION,
  });
  return Object.freeze(parsed);
}

function safeFallback(config, reasonCodes, confidence = 0) {
  return safeResult({
    intent: "unknown",
    confidence,
    source: "fallback",
    requiresClarification: true,
    reasonCodes,
    config,
  });
}

function providerIsAmbiguous(result, margin) {
  const candidates = [{ intent: result.intent, confidence: result.confidence }, ...(result.candidates || [])]
    .filter((candidate) => candidate.intent !== "unknown")
    .sort((left, right) => right.confidence - left.confidence);
  const unique = [];
  for (const candidate of candidates) if (!unique.some((item) => item.intent === candidate.intent)) unique.push(candidate);
  return unique.length > 1 && unique[0].confidence - unique[1].confidence <= margin;
}

function providerSignal(result, config) {
  if (result.confidence < config.confidenceThreshold) {
    return safeFallback(config, ["MODEL_CONFIDENCE_LOW", "SAFE_FALLBACK"], result.confidence);
  }
  if (providerIsAmbiguous(result, config.ambiguityMargin)) {
    return safeFallback(config, ["AMBIGUOUS_INTENT", "SAFE_FALLBACK"], result.confidence);
  }
  return safeResult({
    intent: result.intent,
    confidence: result.confidence,
    source: "model",
    requiresClarification: result.intent === "unknown",
    reasonCodes: ["MODEL_CLASSIFIED", ...result.reasonCodes],
    config,
    provider: result.provider,
    model: result.model,
  });
}

async function withTimeout(promise, timeoutMs, abortController) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      abortController.abort();
      reject(abortError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createIntentClassifier({ config = resolveIntentClassifierConfig(), provider = null, logger, clock = () => new Date() } = {}) {
  const classifierConfig = Object.freeze({
    ...INTENT_CLASSIFIER_DEFAULTS,
    ...config,
    classifierVersion: config.classifierVersion || INTENT_CLASSIFIER_VERSION,
    policyVersion: config.policyVersion || INTENT_POLICY_VERSION,
    supportedLanguages: Object.freeze([...(config.supportedLanguages || INTENT_CLASSIFIER_DEFAULTS.supportedLanguages)]),
  });

  function logDecision(input, result, startedAt, details = {}) {
    const method = logger?.info;
    if (typeof method !== "function") return;
    method.call(logger, "intent_classifier_decision", {
      normalizedTurnId: input.normalizedTurnId,
      classifierVersion: result.classifierVersion,
      policyVersion: result.policyVersion,
      source: result.source,
      intent: result.intent,
      confidenceBucket: confidenceBucket(result.confidence),
      reasonCodes: result.reasonCodes,
      ...(result.provider ? { provider: result.provider } : {}),
      ...(result.model ? { model: result.model } : {}),
      durationMs: safeDuration(clock, startedAt),
      ...details,
    });
  }

  async function classify(normalizedTurn, { abortSignal, memoryContext } = {}) {
    const startedAt = new Date(clock()).getTime();
    const input = projectNormalizedTurn(normalizedTurn, {
      maxInputChars: classifierConfig.maxInputChars,
      maxParts: classifierConfig.maxParts,
    });
    validateIntentClassifierInput(input);

    if (!classifierConfig.enabled) {
      const result = safeFallback(classifierConfig, ["CLASSIFIER_DISABLED", "SAFE_FALLBACK"]);
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    }

    const languageSupported = !input.languageHint || classifierConfig.supportedLanguages.some((language) => (
      input.languageHint === language || input.languageHint.split("-")[0] === language.split("-")[0]
    ));
    if (!languageSupported) {
      const result = safeFallback(classifierConfig, ["UNSUPPORTED_LANGUAGE", "SAFE_FALLBACK"]);
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    }

    const ruleResult = classifyWithRules(input);
    if (ruleResult.intent !== "unknown") {
      const result = safeResult({
        ...ruleResult,
        source: "rule",
        config: classifierConfig,
      });
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    }

    // Hard policy decisions cannot be overridden by an optional model.
    if (ruleResult.reasonCodes.some((code) => [
      "PROMPT_INJECTION", "SECURITY_BOUNDARY", "CONTENT_UNUSABLE", "EMPTY_INPUT", "MALFORMED_INPUT",
    ].includes(code))) {
      const result = safeFallback(classifierConfig, ruleResult.reasonCodes, ruleResult.confidence);
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    }

    if (!classifierConfig.modelEnabled || !provider) {
      const reason = ruleResult.reasonCodes.includes("EMPTY_INPUT")
        ? ruleResult.reasonCodes
        : [...new Set([...ruleResult.reasonCodes, "PROVIDER_UNCONFIGURED", "SAFE_FALLBACK"])]
          .filter((code) => code !== "CONTENT_UNUSABLE" || ruleResult.reasonCodes.includes("CONTENT_UNUSABLE"));
      const result = safeFallback(classifierConfig, reason, ruleResult.confidence);
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    }

    let controller;
    let abortListener;
    try {
      assertIntentClassificationProvider(provider);
      controller = new AbortController();
      if (abortSignal) {
        if (abortSignal.aborted) throw abortError();
        abortListener = () => controller.abort();
        abortSignal.addEventListener("abort", abortListener, { once: true });
      }
      const providerPromise = provider.classify(input, { timeoutMs: classifierConfig.timeoutMs, abortSignal: controller.signal, memoryContext });
      const providerResult = validateIntentClassifierProviderResult(await withTimeout(providerPromise, classifierConfig.timeoutMs, controller));
      const result = providerSignal(providerResult, classifierConfig);
      logDecision(input, result, startedAt, { timeout: false });
      return result;
    } catch (error) {
      const safe = safeIntentError(error);
      const codeToReason = {
        INTENT_PROVIDER_TIMEOUT: "PROVIDER_TIMEOUT",
        INTENT_PROVIDER_OUTPUT_INVALID: "PROVIDER_OUTPUT_INVALID",
        INTENT_PROVIDER_UNAVAILABLE: "PROVIDER_UNAVAILABLE",
        INTENT_PROVIDER_UNCONFIGURED: "PROVIDER_UNCONFIGURED",
      };
      const result = safeFallback(classifierConfig, [codeToReason[safe.code] || "SAFE_FALLBACK", "SAFE_FALLBACK"]);
      logDecision(input, result, startedAt, { timeout: safe.code === "INTENT_PROVIDER_TIMEOUT", errorCode: safe.code });
      return result;
    } finally {
      if (abortSignal && abortListener) abortSignal.removeEventListener("abort", abortListener);
    }
  }

  return Object.freeze({
    config: classifierConfig,
    project: (turn) => projectNormalizedTurn(turn, { maxInputChars: classifierConfig.maxInputChars, maxParts: classifierConfig.maxParts }),
    classify,
    classificationKey: (turn) => createIntentClassificationKey(turn, {
      ...classifierConfig,
      provider: classifierConfig.provider || provider?.name || "none",
      model: classifierConfig.model || provider?.model || "none",
    }),
  });
}

export function createIntentClassificationKey(normalizedTurn, config = resolveIntentClassifierConfig()) {
  const resolved = { ...INTENT_CLASSIFIER_DEFAULTS, ...config };
  const input = projectNormalizedTurn(normalizedTurn, { maxInputChars: resolved.maxInputChars, maxParts: resolved.maxParts });
  const canonical = JSON.stringify({
    input,
    classifierVersion: resolved.classifierVersion || INTENT_CLASSIFIER_VERSION,
    policyVersion: resolved.policyVersion || INTENT_POLICY_VERSION,
    provider: resolved.provider || "none",
    model: resolved.model || "none",
  });
  return `intent-classification:${createHash("sha256").update(canonical).digest("hex")}`;
}

export function createIntentClassifierNode({ classifier } = {}) {
  if (!classifier || typeof classifier.classify !== "function") throw new IntentClassifierError("INTENT_CLASSIFICATION_FAILED", "A classifier is required.");
  return async function classifyIntentNode(state) {
    if (!state || !state.normalizedTurn) throw new IntentClassifierError("INTENT_INPUT_INVALID", "A normalized turn is required.");
    return { intentClassification: await classifier.classify(state.normalizedTurn) };
  };
}

export async function classifyIntent(normalizedTurn, options = {}) {
  const { abortSignal, ...classifierOptions } = options;
  return createIntentClassifier(classifierOptions).classify(normalizedTurn, { abortSignal });
}
