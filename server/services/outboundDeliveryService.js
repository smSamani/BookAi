import { sendTextInputSchema, sendTextResultSchema } from "../integrations/whatsapp/contracts.js";
import { safeAdapterError } from "../integrations/whatsapp/errors.js";
import { isRepositoryError } from "../repositories/repositoryErrors.js";
import { RecipientTargetProtectionError } from "../security/recipientTargetProtector.js";

const PERMANENT_ADAPTER_CODES = new Set([
  "adapter_disabled",
  "invalid_configuration",
  "invalid_input",
  "unauthorized",
  "forbidden",
  "session_not_found",
  "session_not_ready",
  "provider_rejected",
  "unsupported_content",
]);

const AMBIGUOUS_ADAPTER_CODES = new Set([
  "unknown_outcome",
  "provider_timeout",
  "provider_invalid_response",
  "internal_adapter_error",
]);

const REPOSITORY_DEFER_CODES = new Set([
  "repository_connection_error",
  "repository_unavailable",
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The delivery clock must return a valid time.");
  return date;
}

function safeCode(value, fallback = "delivery_failed") {
  const code = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[a-z][a-z0-9_.-]{0,99}$/.test(code) ? code : fallback;
}

function isRepositoryDeferError(error) {
  return isRepositoryError(error) && REPOSITORY_DEFER_CODES.has(error.code);
}

function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function validationCode(message) {
  return safeCode(message, "canonical_message_invalid");
}

function canonicalValidation(context) {
  const outbox = context?.outbox;
  const message = context?.message;
  const recipientTarget = context?.recipientTarget;
  if (!outbox || !message) return "canonical_message_missing";
  if (outbox.messageId !== message.id) return "canonical_message_mismatch";
  if (outbox.conversationId !== message.conversationId) return "canonical_message_conversation_mismatch";
  if (outbox.channel !== message.channel || !["whatsapp", "telegram"].includes(message.channel)) return "canonical_message_channel_mismatch";
  if (outbox.recipientIdentityId !== message.recipientChannelIdentityId) return "canonical_message_recipient_mismatch";
  if (message.direction !== "outbound") return "canonical_message_not_outbound";
  if (message.contentType !== "text") return "unsupported_content";
  if (["sent", "delivered", "read", "dead_letter"].includes(message.status)) return "canonical_message_finalized";
  if (typeof message.text !== "string" || !message.text.trim() || message.text.length > 4_096) return "canonical_message_text_invalid";
  if (!recipientTarget || recipientTarget.channel !== message.channel || recipientTarget.identityId !== outbox.recipientIdentityId) {
    return "recipient_target_missing";
  }
  return null;
}

function retryDelay(attemptCount, config) {
  const multiplier = 2 ** Math.max(Number(attemptCount || 1) - 1, 0);
  return Math.min(config.retryMaxDelayMs, config.retryBaseDelayMs * multiplier);
}

function defaultLogger() {
  return undefined;
}

/**
 * Owns the PostgreSQL-to-Adapter delivery boundary. Queue jobs carry only an
 * Outbox identifier; all business data is loaded after the lease is claimed.
 */
export function createOutboundDeliveryService({
  outboxRepository,
  recipientTargetProtector,
  adapter,
  telegramCustomerAdapter,
  config,
  logger = defaultLogger(),
  clock = () => new Date(),
  leaseOwner = `outbox-dispatcher-${process.pid}`,
  onOutcome,
} = {}) {
  if (!outboxRepository || typeof outboxRepository.claimOutboxMessage !== "function") {
    throw new TypeError("An Outbox repository with lease operations is required.");
  }
  if (!recipientTargetProtector || typeof recipientTargetProtector.reveal !== "function") {
    throw new TypeError("A recipient-target protector is required.");
  }
  if ((!adapter || typeof adapter.sendText !== "function") && (!telegramCustomerAdapter?.enabled || typeof telegramCustomerAdapter.sendText !== "function")) throw new TypeError("An approved customer Adapter is required.");
  if (!config || typeof config !== "object") throw new TypeError("Outbox dispatcher configuration is required.");
  if (typeof leaseOwner !== "string" || leaseOwner.length < 1 || leaseOwner.length > 128) throw new TypeError("A bounded Outbox lease owner is required.");

  function emit(event) {
    try { onOutcome?.(event); } catch { /* Metrics must not affect delivery. */ }
  }

  function log(level, event, outboxId, details = {}) {
    const method = logger?.[level];
    if (typeof method !== "function") return;
    method.call(logger, event, { outboxId, ...details });
  }

  async function deadLetter(claimed, failureCode, startedAt) {
    const code = safeCode(failureCode, "delivery_permanent_failure");
    try {
      await outboxRepository.markOutboxDeadLetter(claimed.id, code, { leaseToken: claimed.leaseToken, updatedAt: nowDate(clock) });
      const event = { outcome: "dead_letter", outboxId: claimed.id, failureCode: code, latencyMs: Math.max(0, nowDate(clock).getTime() - startedAt) };
      emit({ ...event, channel: claimed.channel });
      log("warn", "outbox_delivery_dead_letter", claimed.id, { failureCategory: code, attempt: claimed.attemptCount });
      return event;
    } catch (error) {
      log("error", "outbox_delivery_transition_deferred", claimed.id, { failureCategory: safeCode(error?.code, "repository_transition_failed") });
      return { outcome: "deferred", outboxId: claimed.id, failureCode: "repository_transition_failed" };
    }
  }

  async function quarantineUnknown(claimed, failureCode, startedAt) {
    const code = safeCode(failureCode, "provider_outcome_unknown");
    try {
      await outboxRepository.markOutboxOutcomeUnknown(claimed.id, claimed.leaseToken, { failureCode: code, updatedAt: nowDate(clock) });
      const event = { outcome: "outcome_unknown", outboxId: claimed.id, failureCode: code, latencyMs: Math.max(0, nowDate(clock).getTime() - startedAt) };
      emit({ ...event, channel: claimed.channel });
      log("warn", "outbox_delivery_outcome_unknown", claimed.id, { failureCategory: code, attempt: claimed.attemptCount });
      return event;
    } catch (error) {
      log("error", "outbox_delivery_unknown_transition_deferred", claimed.id, { failureCategory: safeCode(error?.code, "repository_transition_failed") });
      return { outcome: "deferred", outboxId: claimed.id, failureCode: "repository_transition_failed" };
    }
  }

  async function reschedule(claimed, failureCode, startedAt) {
    const code = safeCode(failureCode, "provider_unavailable");
    if (claimed.attemptCount >= config.maxAttempts) return deadLetter(claimed, "delivery_attempts_exhausted", startedAt);
    const retryAt = new Date(nowDate(clock).getTime() + retryDelay(claimed.attemptCount, config));
    try {
      await outboxRepository.rescheduleOutboxTransient(claimed.id, claimed.leaseToken, code, {
        retryAt,
        updatedAt: nowDate(clock),
      });
      const event = { outcome: "rescheduled", outboxId: claimed.id, failureCode: code, retryAt: retryAt.toISOString(), latencyMs: Math.max(0, nowDate(clock).getTime() - startedAt) };
      emit({ ...event, channel: claimed.channel });
      log("warn", "outbox_delivery_rescheduled", claimed.id, { failureCategory: code, attempt: claimed.attemptCount });
      return event;
    } catch (error) {
      log("error", "outbox_delivery_reschedule_deferred", claimed.id, { failureCategory: safeCode(error?.code, "repository_transition_failed") });
      return { outcome: "deferred", outboxId: claimed.id, failureCode: "repository_transition_failed" };
    }
  }

  async function process(outboxId) {
    const startedAt = nowDate(clock).getTime();
    if (!isUuid(outboxId)) return { outcome: "ignored", outboxId: undefined };
    // A configured channel must exist before we claim its work. Never
    // consume a Telegram row using the legacy WhatsApp transport.
    if ((!telegramCustomerAdapter?.enabled || !adapter || adapter.config?.enabled === false) && typeof outboxRepository.findOutboxMessageById === "function") {
      try {
        const existing = await outboxRepository.findOutboxMessageById(outboxId);
        if (existing?.channel === "telegram" && !telegramCustomerAdapter?.enabled) return { outcome: "deferred", outboxId, failureCode: "telegram_customer_disabled" };
        if (existing?.channel === "whatsapp" && (!adapter || adapter.config?.enabled === false)) return { outcome: "deferred", outboxId, failureCode: "adapter_disabled" };
      } catch { return { outcome: "deferred", outboxId, failureCode: "repository_context_failed" }; }
    }

    let claimed;
    try {
      claimed = await outboxRepository.claimOutboxMessage(outboxId, {
        now: nowDate(clock),
        leaseOwner,
        leaseDurationMs: config.leaseDurationMs,
        maxAttemptCount: config.maxAttempts,
      });
    } catch (error) {
      log("error", "outbox_delivery_claim_deferred", outboxId, { failureCategory: safeCode(error?.code, "repository_claim_failed") });
      return { outcome: "deferred", outboxId, failureCode: "repository_claim_failed" };
    }

    if (!claimed) return { outcome: "noop", outboxId };
    if (!claimed.leaseToken) return { outcome: "deferred", outboxId, failureCode: "lease_token_missing" };

    let context;
    try {
      context = await outboxRepository.findOutboxDeliveryContext(outboxId);
    } catch (error) {
      if (!isRepositoryDeferError(error)) return deadLetter(claimed, safeCode(error?.code, "delivery_context_invalid"), startedAt);
      log("error", "outbox_delivery_context_deferred", outboxId, { failureCategory: safeCode(error.code, "repository_context_failed") });
      return { outcome: "deferred", outboxId, failureCode: "repository_context_failed" };
    }

    const invalidContext = canonicalValidation(context);
    if (invalidContext) return deadLetter(claimed, validationCode(invalidContext), startedAt);

    let recipientTarget;
    try {
      recipientTarget = recipientTargetProtector.reveal(context.recipientTarget);
    } catch (error) {
      const code = error instanceof RecipientTargetProtectionError
        ? safeCode(error.code, "recipient_target_decrypt_failed")
        : "recipient_target_decrypt_failed";
      return deadLetter(claimed, code, startedAt);
    }

    const telegram = context.message.channel === "telegram";
    if (telegram && !telegramCustomerAdapter?.enabled) return deadLetter(claimed, "telegram_customer_disabled", startedAt);
    if (telegram && (!context.recipientTarget.botScope || context.recipientTarget.botScope !== telegramCustomerAdapter.botScope)) {
      return deadLetter(claimed, "telegram_customer_bot_scope_mismatch", startedAt);
    }
    if (!telegram && !adapter) return deadLetter(claimed, "adapter_disabled", startedAt);
    const parsedInput = telegram
      ? { success: true, data: { recipientTarget, text: context.message.text } }
      : sendTextInputSchema.safeParse({
        sessionName: context.recipientTarget.sessionName || adapter.config?.sessionName,
        recipientExternalId: recipientTarget,
        text: context.message.text,
      });
    if (!parsedInput.success) return deadLetter(claimed, "delivery_input_invalid", startedAt);

    try {
      await outboxRepository.markOutboxSubmissionStarted(claimed.id, claimed.leaseToken, { startedAt: nowDate(clock) });
    } catch (error) {
      if (error?.details?.reason === "telegram_delivery_not_authorized") return deadLetter(claimed, "telegram_delivery_not_authorized", startedAt);
      log("error", "outbox_delivery_submission_boundary_deferred", claimed.id, { failureCategory: safeCode(error?.code, "submission_boundary_failed") });
      return { outcome: "deferred", outboxId: claimed.id, failureCode: "submission_boundary_failed" };
    }

    let result;
    try {
      result = await (telegram ? telegramCustomerAdapter : adapter).sendText(parsedInput.data);
    } catch (error) {
      if (telegram) {
        const code = safeCode(error?.code, "provider_outcome_unknown");
        if (["invalid_input", "unauthorized", "forbidden", "provider_rejected", "provider_rate_limited"].includes(code)) return deadLetter(claimed, code, startedAt);
        return quarantineUnknown(claimed, code, startedAt);
      }
      const safeError = safeAdapterError(error);
      if (safeError.code === "provider_unavailable" && safeError.retryable !== false) {
        return reschedule(claimed, safeError.code, startedAt);
      }
      if (AMBIGUOUS_ADAPTER_CODES.has(safeError.code) || !PERMANENT_ADAPTER_CODES.has(safeError.code)) {
        return quarantineUnknown(claimed, safeError.code === "unknown_outcome" ? "provider_outcome_unknown" : safeError.code, startedAt);
      }
      return deadLetter(claimed, safeError.code, startedAt);
    }

    const parsedResult = telegram
      ? { success: result?.provider === "telegram" && result?.accepted === true && /^tgmsg_[a-f0-9]{64}$/u.test(result?.externalMessageId) && Number.isSafeInteger(result.providerMessageSequence) && result.providerMessageSequence > 0, data: result }
      : sendTextResultSchema.safeParse(result);
    if (!parsedResult.success) return quarantineUnknown(claimed, "provider_invalid_response", startedAt);

    try {
      await outboxRepository.completeOutboxAccepted(
        claimed.id,
        claimed.leaseToken,
        parsedResult.data.externalMessageId,
        { acceptedAt: nowDate(clock), ...(telegram ? { providerMessageSequence: parsedResult.data.providerMessageSequence } : {}) },
      );
      const event = {
        outcome: "sent",
        outboxId: claimed.id,
        latencyMs: Math.max(0, nowDate(clock).getTime() - startedAt),
      };
      emit({ ...event, channel: claimed.channel });
      log("info", "outbox_delivery_sent", claimed.id, { attempt: claimed.attemptCount });
      return event;
    } catch (error) {
      log("error", "outbox_delivery_acceptance_deferred", claimed.id, { failureCategory: safeCode(error?.code, "acceptance_persistence_failed") });
      return quarantineUnknown(claimed, "provider_outcome_unknown", startedAt);
    }
  }

  return Object.freeze({ process });
}
