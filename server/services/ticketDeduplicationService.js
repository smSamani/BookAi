import {
  TICKET_DEDUPLICATION_VERSION,
  ticketDeduplicationResultSchema,
  validateTicketDeduplicationRequest,
} from "../../shared/contracts/ticketDeduplication.js";

export class TicketDeduplicationError extends Error {
  constructor(code, message = "The ticket deduplication operation failed.", { cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "TicketDeduplicationError";
    this.code = /^TICKET_DEDUPLICATION_[A-Z0-9_]{2,79}$/.test(code) ? code : "TICKET_DEDUPLICATION_FAILED";
  }
}

export function createTicketDeduplicationService({ unknownAnswerEscalation, notificationService, logger } = {}) {
  if (!unknownAnswerEscalation || typeof unknownAnswerEscalation.process !== "function") {
    throw new TypeError("The unknown-answer escalation service is required.");
  }

  async function process(rawInput = {}) {
    let request;
    try {
      request = validateTicketDeduplicationRequest(rawInput);
    } catch (cause) {
      throw new TicketDeduplicationError("TICKET_DEDUPLICATION_INPUT_INVALID", "The ticket deduplication request is invalid.", { cause });
    }
    const result = await unknownAnswerEscalation.process(request);
    if (notificationService && result.policy.action === "escalate" && result.created === true && result.ticket?.ticketId) {
      // Queue only the durable notification intent. The customer run must not
      // wait for Redis, Telegram, or a human response.
      void notificationService.schedule({
        ticketId: result.ticket.ticketId,
        conversationId: request.conversationId,
      }).catch(() => {
        logger?.warn?.({
          event: "telegram_escalation_notification_schedule_deferred",
          ticketId: result.ticket.ticketId,
          conversationId: request.conversationId,
        });
      });
    }
    return Object.freeze(ticketDeduplicationResultSchema.parse({
      deduplicationVersion: TICKET_DEDUPLICATION_VERSION,
      policy: result.policy,
      created: result.created,
      deduplicated: result.policy.action === "escalate" && result.created === false && result.ticket !== null && result.ticket.duplicate === true,
      ticket: result.ticket,
      nextStep: result.nextStep,
      errorCode: result.errorCode,
    }));
  }

  return Object.freeze({ process, deduplicationVersion: TICKET_DEDUPLICATION_VERSION });
}
