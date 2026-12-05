import { createHash, randomUUID } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import {
  ESCALATION_ANSWER_DELIVERY_VERSION,
  ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION,
  escalationAnswerDeliveryMetadataSchema,
  escalationAnswerDeliveryResultSchema,
  renderEscalationCustomerAnswer,
  validateEscalationAnswerDeliveryCommand,
} from "../../shared/contracts/escalationAnswerDelivery.js";

const DELIVERY_IDEMPOTENCY_PREFIX = `${ESCALATION_ANSWER_DELIVERY_VERSION}:`;

export const ESCALATION_ANSWER_DELIVERY_ERROR_CODES = Object.freeze([
  "ESCALATION_ANSWER_DELIVERY_INVALID",
  "ESCALATION_ANSWER_DELIVERY_DISABLED",
  "ESCALATION_ANSWER_NOT_FOUND",
  "ESCALATION_ANSWER_TICKET_MISMATCH",
  "ESCALATION_ANSWER_TICKET_NOT_ELIGIBLE",
  "ESCALATION_ANSWER_CONVERSATION_INVALID",
  "ESCALATION_ANSWER_RECIPIENT_UNAVAILABLE",
  "ESCALATION_ANSWER_LOCALE_UNAVAILABLE",
  "ESCALATION_ANSWER_CONTENT_INVALID",
  "ESCALATION_ANSWER_PERSISTENCE_FAILED",
]);

export class EscalationAnswerDeliveryError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, { cause });
    this.name = "EscalationAnswerDeliveryError";
    this.code = code;
    this.retryable = retryable;
  }
}

function fail(code, message, options) {
  return new EscalationAnswerDeliveryError(code, message, options);
}

function nowIso(clock, supplied) {
  const value = supplied === undefined ? clock() : supplied;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw fail("ESCALATION_ANSWER_DELIVERY_INVALID", "The delivery timestamp is invalid.");
  return date.toISOString();
}

function parseCommand(value) {
  try {
    return validateEscalationAnswerDeliveryCommand(value);
  } catch (cause) {
    throw fail("ESCALATION_ANSWER_DELIVERY_INVALID", "The escalation answer delivery command is invalid.", { cause });
  }
}

function sameId(left, right) {
  return String(left || "").toLowerCase() === String(right || "").toLowerCase();
}

function transitionFingerprint(command) {
  return createHash("sha256").update(JSON.stringify({
    version: "escalation-transition-operation-v1",
    ticketId: command.ticketId,
    conversationId: command.conversationId,
    expectedStateVersion: command.expectedStateVersion,
    action: command.action,
    requestedAt: command.requestedAt,
  }), "utf8").digest("hex");
}

function deliveryKey(answerId) {
  return `${DELIVERY_IDEMPOTENCY_PREFIX}${answerId}`;
}

function safeFailureCode(error) {
  return typeof error?.code === "string" && /^[a-z][a-z0-9_.-]{0,99}$/.test(error.code)
    ? error.code
    : "delivery_failed";
}

function result(command, { outboxMessageId = null, status, duplicate }) {
  return escalationAnswerDeliveryResultSchema.parse({
    deliveryVersion: ESCALATION_ANSWER_DELIVERY_VERSION,
    ticketId: command.ticketId,
    answerId: command.answerId,
    conversationId: command.conversationId,
    outboxMessageId,
    status,
    duplicate,
  });
}

function assertExistingDelivery(existing, message, command, expected) {
  if (!existing || !message
    || !sameId(existing.messageId, message.id)
    || !sameId(existing.conversationId, command.conversationId)
    || !sameId(existing.recipientIdentityId, expected.recipientIdentityId)
    || existing.channel !== expected.channel || message.channel !== expected.channel
    || message.metadata?.consentEpoch !== expected.consentEpoch
    || (expected.channel === "telegram" && (message.metadata?.automationGeneration ?? "0") !== expected.automationGeneration)
    || existing.content?.type !== "text"
    || existing.content?.text !== expected.text
    || message.body !== expected.text
    || message.metadata?.source !== "escalation_answer_delivery"
    || message.metadata?.answerId !== command.answerId
    || message.metadata?.ticketId !== command.ticketId) {
    throw fail("ESCALATION_ANSWER_PERSISTENCE_FAILED", "The existing escalation delivery intent does not match the accepted answer.");
  }
}

function mapRepositoryError(cause) {
  if (cause instanceof EscalationAnswerDeliveryError) return cause;
  if (cause?.code === "repository_not_found") return fail("ESCALATION_ANSWER_NOT_FOUND", "The escalation answer was not found.", { cause });
  if (cause?.code === "repository_conflict") {
    const reason = cause.details?.reason;
    if (reason === "ownership") return fail("ESCALATION_ANSWER_TICKET_MISMATCH", "The escalation answer does not belong to the requested conversation.", { cause });
    if (reason === "transition" || reason === "version_conflict") return fail("ESCALATION_ANSWER_TICKET_NOT_ELIGIBLE", "The escalation ticket changed before delivery could be scheduled.", { cause, retryable: true });
  }
  if (cause?.code === "repository_connection_error" || cause?.code === "repository_unavailable") {
    return fail("ESCALATION_ANSWER_PERSISTENCE_FAILED", "Escalation answer delivery persistence is temporarily unavailable.", { cause, retryable: true });
  }
  return fail("ESCALATION_ANSWER_PERSISTENCE_FAILED", "The escalation answer delivery operation failed.", { cause, retryable: true });
}

function disabledService() {
  return Object.freeze({
    enabled: false,
    start: async () => false,
    close: async () => undefined,
    health: async () => ({ version: 1, component: { name: "ifixnow-escalation-answer-delivery", type: "delivery" }, status: "disabled", enabled: false }),
    schedule(rawCommand) {
      const command = parseCommand(rawCommand);
      return Promise.resolve(result(command, { status: "disabled", duplicate: false }));
    },
    handleOutboxOutcome: async () => ({ outcome: "disabled" }),
  });
}

export function createEscalationAnswerDeliveryService({ config, pool, repositories, escalationService, logger, clock = () => new Date() } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Escalation answer delivery configuration is required.");
  if (!config.enabled) return disabledService();
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required for escalation answer delivery.");
  if (!repositories?.escalationTicketRepository || !repositories?.conversationRepository
    || !repositories?.channelIdentityRepository || !repositories?.messageRepository || !repositories?.outboxRepository) {
    throw new TypeError("PostgreSQL escalation and messaging repositories are required for answer delivery.");
  }
  if (!escalationService || typeof escalationService.transitionTicket !== "function") {
    throw new TypeError("The escalation ticket service is required for answer delivery.");
  }

  let started = false;
  let closed = false;

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function schedule(rawCommand) {
    const command = parseCommand(rawCommand);
    if (closed) throw fail("ESCALATION_ANSWER_DELIVERY_DISABLED", "Escalation answer delivery is closed.");
    const idempotencyKey = deliveryKey(command.answerId);
    const createdAt = command.requestedAt;
    try {
      return await withTransaction(pool, async (client) => {
        const txRepositories = createPostgresRepositories({ client });
        const answer = await txRepositories.escalationTicketRepository.findAcceptedAnswerById(command.answerId, { forUpdate: true });
        if (!answer) throw fail("ESCALATION_ANSWER_NOT_FOUND", "The accepted escalation answer was not found.");
        if (!sameId(answer.ticketId, command.ticketId) || !sameId(answer.conversationId, command.conversationId)) {
          throw fail("ESCALATION_ANSWER_TICKET_MISMATCH", "The accepted escalation answer does not match the delivery command.");
        }
        const ticket = await txRepositories.escalationTicketRepository.getTicketForConversation(answer.ticketId, answer.conversationId, { forUpdate: true });
        if (!ticket) throw fail("ESCALATION_ANSWER_NOT_FOUND", "The escalation ticket was not found.");
        if (!["answered", "delivery_pending", "completed"].includes(ticket.status)) {
          throw fail("ESCALATION_ANSWER_TICKET_NOT_ELIGIBLE", "Only an answered escalation ticket can be delivered.");
        }

        const existing = await txRepositories.outboxRepository.findOutboxMessageByIdempotencyKey(idempotencyKey);
        if (ticket.status === "completed" && (!existing || !["sent", "delivered", "read"].includes(existing.status))) {
          throw fail("ESCALATION_ANSWER_PERSISTENCE_FAILED", "The completed escalation delivery has no confirmed canonical Outbox result.");
        }
        const conversation = await txRepositories.conversationRepository.findConversationById(answer.conversationId);
        if (!conversation || conversation.status !== "active") throw fail("ESCALATION_ANSWER_CONVERSATION_INVALID", "The customer conversation is not active.");
        if (!sameId(conversation.id, answer.conversationId)) throw fail("ESCALATION_ANSWER_TICKET_MISMATCH", "The answer conversation is invalid.");
        const identity = await txRepositories.channelIdentityRepository.findChannelIdentityById(conversation.channelIdentityId);
        if (!identity || !["whatsapp", "telegram"].includes(identity.channel) || identity.customerId !== conversation.customerId || !identity.hasProtectedRecipientTarget) {
          throw fail("ESCALATION_ANSWER_RECIPIENT_UNAVAILABLE", "The trusted customer recipient is unavailable.");
        }
        const grant = identity.channel === "telegram"
          ? await createPostgresTelegramConsentRepository({ executor: client }).loadTurnGrant({ conversationId: conversation.id, normalizedTurnId: ticket.sourceTurnId, forUpdate: true })
          : null;
        if (identity.channel === "telegram" && !grant) throw fail("ESCALATION_ANSWER_RECIPIENT_UNAVAILABLE", "The Telegram source turn no longer has a current consent grant.");
        const locale = conversation.language;
        if (locale !== "en" && locale !== "tr") throw fail("ESCALATION_ANSWER_LOCALE_UNAVAILABLE", "The conversation language is not resolved.");
        let text;
        try {
          text = renderEscalationCustomerAnswer(answer.normalizedAnswer, locale);
        } catch (cause) {
          throw fail("ESCALATION_ANSWER_CONTENT_INVALID", "The accepted answer cannot be rendered safely.", { cause });
        }
        const metadata = escalationAnswerDeliveryMetadataSchema.parse({
          source: "escalation_answer_delivery",
          deliveryVersion: ESCALATION_ANSWER_DELIVERY_VERSION,
          templateVersion: ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION,
          ticketId: answer.ticketId,
          answerId: answer.answerId,
          conversationId: answer.conversationId,
          locale,
          answerVersion: answer.answerVersion,
          ...(grant ? { consentEpoch: grant.consentEpoch, automationGeneration: grant.automationGeneration } : {}),
        });

        let outbox;
        if (existing) {
          const message = await txRepositories.messageRepository.findMessageById(existing.messageId);
          assertExistingDelivery(existing, message, command, { recipientIdentityId: identity.id, text, channel: identity.channel, consentEpoch: grant?.consentEpoch, automationGeneration: grant?.automationGeneration });
          outbox = existing;
        } else {
          const message = await txRepositories.messageRepository.createMessage({
            id: randomUUID(),
            conversationId: conversation.id,
            channel: identity.channel,
            direction: "outbound",
            contentType: "text",
            senderType: "agent",
            recipientChannelIdentityId: identity.id,
            body: text,
            sanitizedText: text,
            metadata,
            status: "queued",
            createdAt,
            updatedAt: createdAt,
          });
          const created = await txRepositories.outboxRepository.createOutboxMessage({
            id: randomUUID(),
            messageId: message.id,
            conversationId: conversation.id,
            channel: identity.channel,
            recipientIdentityId: identity.id,
            content: { type: "text", text },
            idempotencyKey,
            createdAt,
            updatedAt: createdAt,
          });
          if (!created.created) {
            const existingMessage = await txRepositories.messageRepository.findMessageById(created.outbox.messageId);
            assertExistingDelivery(created.outbox, existingMessage, command, { recipientIdentityId: identity.id, text, channel: identity.channel, consentEpoch: grant?.consentEpoch, automationGeneration: grant?.automationGeneration });
          }
          outbox = created.outbox;
        }

        if (ticket.status === "answered") {
          const transitionCommand = {
            ticketId: ticket.ticketId,
            conversationId: ticket.conversationId,
            expectedStateVersion: ticket.stateVersion,
            action: "begin_delivery",
            operationId: command.deliveryOperationId,
            requestedAt: command.requestedAt,
          };
          await txRepositories.escalationTicketRepository.transitionTicket({
            command: transitionCommand,
            operationFingerprint: transitionFingerprint(transitionCommand),
          });
        }

        const status = ticket.status === "completed" || ["sent", "delivered", "read"].includes(outbox.status)
          ? "already_sent"
          : existing ? "existing" : "scheduled";
        return result(command, { outboxMessageId: outbox.id, status, duplicate: Boolean(existing) || ticket.status !== "answered" });
      });
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function handleOutboxOutcome(event = {}) {
    if (event.outcome !== "sent" || typeof event.outboxId !== "string") return { outcome: "ignored" };
    try {
      const context = await repositories.outboxRepository.findOutboxDeliveryContext(event.outboxId);
      if (!context?.message || context.outbox.status !== "sent") return { outcome: "ignored" };
      let metadata;
      try { metadata = escalationAnswerDeliveryMetadataSchema.parse(context.message.metadata); } catch { return { outcome: "ignored" }; }
      const ticket = await escalationService.getTicket({ ticketId: metadata.ticketId, conversationId: metadata.conversationId });
      if (!ticket) return { outcome: "ignored" };
      if (ticket.status === "completed") return { outcome: "duplicate" };
      if (ticket.status !== "delivery_pending") return { outcome: "deferred" };
      await escalationService.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        expectedStateVersion: ticket.stateVersion,
        action: "complete_delivery",
        operationId: randomUUID(),
        requestedAt: nowIso(clock),
      });
      log("info", "escalation_customer_answer_delivered", {
        ticketId: metadata.ticketId,
        answerId: metadata.answerId,
        outboxId: event.outboxId,
      });
      return { outcome: "completed" };
    } catch (cause) {
      if (cause?.code === "ESCALATION_TICKET_VERSION_CONFLICT" || cause?.code === "ESCALATION_TICKET_TRANSITION_INVALID") {
        const current = await escalationService.getTicket({ ticketId: event.ticketId, conversationId: event.conversationId }).catch(() => undefined);
        if (current?.status === "completed") return { outcome: "duplicate" };
      }
      log("error", "escalation_customer_answer_completion_deferred", { failureCategory: safeFailureCode(cause) });
      return { outcome: "deferred", failureCode: "ticket_completion_deferred" };
    }
  }

  async function recover() {
    const candidates = await repositories.escalationTicketRepository.listAcceptedAnswersForDelivery({ limit: config.recoveryBatchSize });
    let recovered = 0;
    for (const candidate of candidates) {
      try {
        if (candidate.ticketStatus === "answered" && !candidate.outboxId) {
          await schedule({
            ticketId: candidate.answer.ticketId,
            answerId: candidate.answer.answerId,
            conversationId: candidate.answer.conversationId,
            deliveryOperationId: randomUUID(),
            requestedAt: nowIso(clock),
          });
          recovered += 1;
        } else if (candidate.ticketStatus === "delivery_pending" && candidate.outboxId && ["sent", "delivered", "read"].includes(candidate.outboxStatus)) {
          await handleOutboxOutcome({ outcome: "sent", outboxId: candidate.outboxId });
          recovered += 1;
        }
      } catch (error) {
        log("warn", "escalation_customer_answer_recovery_deferred", { failureCategory: safeFailureCode(error) });
      }
    }
    return recovered;
  }

  async function start() {
    if (started) return false;
    if (closed) throw new Error("The escalation answer delivery service is closed.");
    started = true;
    await recover();
    return true;
  }

  async function close() {
    closed = true;
    started = false;
  }

  async function health() {
    return {
      version: 1,
      component: { name: "ifixnow-escalation-answer-delivery", type: "delivery" },
      status: started ? "healthy" : closed ? "closed" : "stopped",
      enabled: true,
    };
  }

  return Object.freeze({ enabled: true, schedule, start, close, health, handleOutboxOutcome });
}
