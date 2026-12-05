import {
  validateStructuredBookingExtractionResult,
} from "../../../shared/contracts/structuredExtraction.js";
import { extractStructuredBooking } from "./extractor.js";
import { StructuredExtractionError } from "./errors.js";

function validateProviderResult(value) {
  try {
    return validateStructuredBookingExtractionResult(value);
  } catch (error) {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_OUTPUT_INVALID", "The extraction provider output is invalid.", { cause: error });
  }
}

export function assertStructuredExtractionProvider(provider) {
  if (!provider || typeof provider.extract !== "function") {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_UNAVAILABLE", "No structured extraction provider is configured.");
  }
  return provider;
}

export function createDeterministicFakeStructuredExtractionProvider({ resultsByTurnId = new Map(), defaultResult, delayMs = 0 } = {}) {
  const lookup = (turnId) => {
    if (resultsByTurnId instanceof Map) return resultsByTurnId.get(turnId) || defaultResult;
    if (resultsByTurnId && Object.prototype.hasOwnProperty.call(resultsByTurnId, turnId)) return resultsByTurnId[turnId];
    return defaultResult;
  };
  return Object.freeze({
    name: "fake",
    async extract(input, { timeoutMs = 5_000, signal } = {}) {
      if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000) {
        throw new StructuredExtractionError("STRUCTURED_EXTRACTION_INPUT_INVALID", "The provider timeout is invalid.");
      }
      if (signal?.aborted) throw new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_TIMEOUT", "The extraction provider timed out.", { retryable: true });
      if (delayMs > timeoutMs) throw new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_TIMEOUT", "The extraction provider timed out.", { retryable: true });
      if (delayMs > 0) await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs);
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_TIMEOUT", "The extraction provider timed out.", { retryable: true }));
        }, { once: true });
      });
      const turnId = input?.normalizedTurnId || input?.id;
      const provided = lookup(turnId);
      if (provided) return validateProviderResult(provided);
      return extractStructuredBooking(input);
    },
  });
}

export function createUnavailableStructuredExtractionProvider() {
  return Object.freeze({
    name: "none",
    async extract() {
      throw new StructuredExtractionError("STRUCTURED_EXTRACTION_PROVIDER_DISABLED", "No approved structured extraction provider is configured.");
    },
  });
}

export const createDeterministicFakeExtractionProvider = createDeterministicFakeStructuredExtractionProvider;
export const createUnavailableExtractionProvider = createUnavailableStructuredExtractionProvider;
export { validateProviderResult as validateStructuredExtractionProviderResult };
