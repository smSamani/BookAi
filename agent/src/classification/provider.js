import { intentClassifierProviderResultSchema } from "../../../shared/contracts/intentClassification.js";
import { IntentClassifierError } from "./errors.js";

function validateProviderResult(value) {
  const parsed = intentClassifierProviderResultSchema.safeParse(value);
  if (!parsed.success) throw new IntentClassifierError("INTENT_PROVIDER_OUTPUT_INVALID", "The classifier provider output is invalid.", { cause: parsed.error });
  return parsed.data;
}

export function assertIntentClassificationProvider(provider) {
  if (!provider || typeof provider.classify !== "function") {
    throw new IntentClassifierError("INTENT_PROVIDER_UNCONFIGURED", "No classifier provider is configured.");
  }
  return provider;
}

export function createDeterministicFakeIntentProvider({ resultsByTurnId = new Map(), defaultResult, delayMs = 0 } = {}) {
  const lookup = (turnId) => {
    if (resultsByTurnId instanceof Map) return resultsByTurnId.get(turnId) || defaultResult;
    if (resultsByTurnId && Object.prototype.hasOwnProperty.call(resultsByTurnId, turnId)) return resultsByTurnId[turnId];
    return defaultResult;
  };
  return Object.freeze({
    name: "fake",
    async classify(input, { abortSignal } = {}) {
      if (abortSignal?.aborted) throw new IntentClassifierError("INTENT_PROVIDER_TIMEOUT", "The classifier provider timed out.", { retryable: true });
      if (delayMs > 0) await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs);
        abortSignal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new IntentClassifierError("INTENT_PROVIDER_TIMEOUT", "The classifier provider timed out.", { retryable: true }));
        }, { once: true });
      });
      const value = lookup(input.normalizedTurnId);
      if (!value) throw new IntentClassifierError("INTENT_PROVIDER_UNAVAILABLE", "The classifier provider is unavailable.", { retryable: true });
      return validateProviderResult(value);
    },
  });
}

export function createUnavailableIntentProvider() {
  return Object.freeze({
    name: "none",
    async classify() {
      throw new IntentClassifierError("INTENT_PROVIDER_UNCONFIGURED", "No approved classifier provider is configured.");
    },
  });
}

export { validateProviderResult as validateIntentClassifierProviderResult };
