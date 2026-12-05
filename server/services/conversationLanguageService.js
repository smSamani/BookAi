import {
  conversationLanguageStateSchema,
  supportedCustomerLocaleSchema,
  validateLanguagePolicyResult,
} from "../../shared/contracts/customerLanguage.js";
import { resolveCustomerLanguage } from "../../agent/src/language/policy.js";

export const CONVERSATION_LANGUAGE_ERROR_CODES = Object.freeze([
  "LANGUAGE_POLICY_INPUT_INVALID",
  "LANGUAGE_POLICY_CONTEXT_NOT_FOUND",
  "LANGUAGE_POLICY_CONTEXT_CONFLICT",
  "LANGUAGE_POLICY_PERSISTENCE_FAILED",
]);

export class ConversationLanguageError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ConversationLanguageError";
    this.code = CONVERSATION_LANGUAGE_ERROR_CODES.includes(code) ? code : "LANGUAGE_POLICY_PERSISTENCE_FAILED";
    this.retryable = Boolean(retryable);
  }
}

function fail(code, message, options) {
  return new ConversationLanguageError(code, message, options);
}

function safeExistingLocale(value) {
  if (value === undefined || value === null || value === "") return null;
  try {
    return supportedCustomerLocaleSchema.parse(value);
  } catch (cause) {
    throw fail("LANGUAGE_POLICY_INPUT_INVALID", "The stored conversation language is unsupported.", { cause });
  }
}

function nextTimestamp(current, requested) {
  const currentMs = new Date(current).getTime();
  const requestedMs = new Date(requested === undefined ? Date.now() : requested).getTime();
  if (!Number.isFinite(currentMs) || !Number.isFinite(requestedMs)) throw fail("LANGUAGE_POLICY_INPUT_INVALID", "The language policy timestamp is invalid.");
  return new Date(Math.max(currentMs + 1, requestedMs)).toISOString();
}

function mapPersistenceError(error) {
  if (error instanceof ConversationLanguageError) return error;
  if (error?.code === "repository_not_found") return fail("LANGUAGE_POLICY_CONTEXT_NOT_FOUND", "The conversation language context was not found.", { cause: error });
  if (error?.code === "repository_conflict") return fail("LANGUAGE_POLICY_CONTEXT_CONFLICT", "The conversation language context was changed by another turn.", { cause: error, retryable: true });
  return fail("LANGUAGE_POLICY_PERSISTENCE_FAILED", "The conversation language could not be persisted.", { cause: error, retryable: true });
}

export function createConversationLanguageService({ repository, clock = () => new Date(), logger } = {}) {
  if (!repository || typeof repository.findConversationById !== "function" || typeof repository.updateConversationLanguage !== "function") {
    throw new TypeError("A conversation repository with language compare-and-set support is required.");
  }

  async function resolveForTurn({ conversationId, normalizedTurn, explicitLocale, trustedTranscriptLocale, authoredTexts, authoredCaptions, now } = {}) {
    let conversation;
    try {
      conversation = await repository.findConversationById(conversationId);
    } catch (error) {
      throw mapPersistenceError(error);
    }
    if (!conversation) throw fail("LANGUAGE_POLICY_CONTEXT_NOT_FOUND", "The conversation language context was not found.");
    let policy;
    let currentLocale;
    try {
      currentLocale = safeExistingLocale(conversation.language);
      policy = resolveCustomerLanguage({
        normalizedTurn,
        establishedLocale: currentLocale,
        explicitLocale,
        trustedTranscriptLocale,
        authoredTexts,
        authoredCaptions,
      });
    } catch (error) {
      if (error instanceof ConversationLanguageError) throw error;
      throw fail("LANGUAGE_POLICY_INPUT_INVALID", "The language policy input is invalid.", { cause: error });
    }
    if (currentLocale === policy.locale) {
      return Object.freeze({ conversation, policy, changed: false, persisted: false });
    }
    const updatedAt = nextTimestamp(conversation.updatedAt, now === undefined ? clock() : now);
    let updated;
    try {
      updated = await repository.updateConversationLanguage(conversation.id, {
        locale: policy.locale,
        expectedUpdatedAt: conversation.updatedAt,
        updatedAt,
      });
    } catch (error) {
      throw mapPersistenceError(error);
    }
    if (!updated) throw fail("LANGUAGE_POLICY_CONTEXT_NOT_FOUND", "The conversation language context was not found.");
    const state = conversationLanguageStateSchema.parse({
      conversationId: updated.id,
      locale: policy.locale,
      policyVersion: policy.policyVersion,
      updatedAt: updated.updatedAt,
    });
    if (typeof logger?.info === "function") {
      logger.info("conversation_language_updated", {
        conversationId: updated.id,
        locale: policy.locale,
        reasonCode: policy.reasonCode,
        policyVersion: policy.policyVersion,
        changed: policy.changed,
      });
    }
    return Object.freeze({ conversation: updated, policy, state, changed: policy.changed, persisted: true });
  }

  return Object.freeze({ resolveForTurn, resolve: resolveForTurn });
}

export function validateConversationLanguagePolicyResult(value) {
  return validateLanguagePolicyResult(value);
}
