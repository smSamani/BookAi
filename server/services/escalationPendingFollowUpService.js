import {
  createEscalationFollowUpDirective,
  escalationFollowUpResultSchema,
  validateEscalationFollowUpInput,
} from "../../shared/contracts/escalationFollowUp.js";
import { validateEscalationTicket } from "../../shared/contracts/escalationTicket.js";

export class EscalationPendingFollowUpError extends Error {
  constructor(code, message = "The escalation follow-up operation failed.", { cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "EscalationPendingFollowUpError";
    this.code = /^ESCALATION_FOLLOW_UP_[A-Z0-9_]{2,79}$/.test(code)
      ? code
      : "ESCALATION_FOLLOW_UP_PERSISTENCE_FAILED";
  }
}

function safeTicketProjection(ticket, conversationId) {
  if (!ticket) return null;
  return {
    ticketId: ticket.ticketId,
    conversationId,
    status: ticket.status,
    stateVersion: ticket.stateVersion,
  };
}

function matchedReuse(result) {
  return result.policy.action === "escalate"
    && result.created === false
    && result.deduplicated === true
    && result.ticket?.duplicate === true
    && Boolean(result.ticket?.ticketId);
}

function nextStepFor(result) {
  return result.nextStep === "continue_workflow" ? "continue_workflow" : "complete_current_run";
}

function mapLookupErrorCode(cause) {
  if (cause?.code === "ESCALATION_TICKET_NOT_FOUND") return "ESCALATION_FOLLOW_UP_TICKET_NOT_FOUND";
  if (cause?.code === "ESCALATION_TICKET_OWNERSHIP_MISMATCH") return "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH";
  return "ESCALATION_FOLLOW_UP_PERSISTENCE_FAILED";
}

function noFollowUpResult({ result, conversationId, matchedExistingTicket = false, ticket = null, errorCode = null, nextStep }) {
  return escalationFollowUpResultSchema.parse({
    followUpVersion: "escalation-follow-up-v1",
    matchedExistingTicket,
    action: "no_follow_up",
    ticket: safeTicketProjection(ticket || result.ticket, conversationId),
    directive: null,
    nextStep: nextStep || nextStepFor(result),
    errorCode,
  });
}

export function createEscalationPendingFollowUpService({ escalationService, logger } = {}) {
  if (!escalationService || typeof escalationService.getTicket !== "function") {
    throw new TypeError("The escalation ticket lookup service is required.");
  }

  async function process(rawInput = {}) {
    let input;
    try {
      input = validateEscalationFollowUpInput(rawInput);
    } catch (cause) {
      throw new EscalationPendingFollowUpError(
        "ESCALATION_FOLLOW_UP_INPUT_INVALID",
        "The escalation follow-up input is invalid.",
        { cause },
      );
    }

    const reused = matchedReuse(input.deduplicationResult);
    if (!reused) {
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
      }));
    }

    const ticketId = input.deduplicationResult.ticket.ticketId;
    let ticket;
    try {
      ticket = await escalationService.getTicket({
        ticketId,
        conversationId: input.conversationId,
      });
    } catch (cause) {
      const errorCode = mapLookupErrorCode(cause);
      logger?.warn?.({
        event: "escalation_pending_follow_up_lookup_failed",
        ticketId,
        conversationId: input.conversationId,
        sourceTurnId: input.sourceTurnId,
        errorCode,
      });
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        errorCode,
        nextStep: "safe_failure",
      }));
    }

    if (!ticket) {
      logger?.warn?.({
        event: "escalation_pending_follow_up_ticket_missing",
        ticketId,
        conversationId: input.conversationId,
        sourceTurnId: input.sourceTurnId,
        errorCode: "ESCALATION_FOLLOW_UP_TICKET_NOT_FOUND",
      });
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        errorCode: "ESCALATION_FOLLOW_UP_TICKET_NOT_FOUND",
        nextStep: "safe_failure",
      }));
    }

    try {
      ticket = validateEscalationTicket(ticket);
    } catch {
      logger?.warn?.({
        event: "escalation_pending_follow_up_ticket_invalid",
        ticketId,
        conversationId: input.conversationId,
        sourceTurnId: input.sourceTurnId,
        errorCode: "ESCALATION_FOLLOW_UP_STATE_UNSUPPORTED",
      });
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        errorCode: "ESCALATION_FOLLOW_UP_STATE_UNSUPPORTED",
        nextStep: "safe_failure",
      }));
    }

    if (ticket.conversationId !== input.conversationId) {
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        errorCode: "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH",
        nextStep: "safe_failure",
      }));
    }

    const projection = safeTicketProjection(ticket, input.conversationId);
    if (["completed", "cancelled", "expired", "failed"].includes(ticket.status)) {
      logger?.info?.({
        event: "escalation_pending_follow_up_not_active",
        ticketId: ticket.ticketId,
        conversationId: input.conversationId,
        sourceTurnId: input.sourceTurnId,
        ticketState: ticket.status,
        locale: input.locale,
        decision: "no_follow_up",
      });
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        ticket,
      }));
    }

    let directive;
    try {
      directive = createEscalationFollowUpDirective({
        conversationId: input.conversationId,
        ticketId: ticket.ticketId,
        ticketState: ticket.status,
        stateVersion: ticket.stateVersion,
        locale: input.locale,
      });
    } catch {
      logger?.warn?.({
        event: "escalation_pending_follow_up_state_unsupported",
        ticketId: ticket.ticketId,
        conversationId: input.conversationId,
        sourceTurnId: input.sourceTurnId,
        ticketState: ticket.status,
        errorCode: "ESCALATION_FOLLOW_UP_STATE_UNSUPPORTED",
      });
      return Object.freeze(noFollowUpResult({
        result: input.deduplicationResult,
        conversationId: input.conversationId,
        matchedExistingTicket: true,
        ticket,
        errorCode: "ESCALATION_FOLLOW_UP_STATE_UNSUPPORTED",
        nextStep: "safe_failure",
      }));
    }

    const output = escalationFollowUpResultSchema.parse({
      followUpVersion: "escalation-follow-up-v1",
      matchedExistingTicket: true,
      action: directive.action,
      ticket: projection,
      directive,
      nextStep: "complete_current_run",
      errorCode: null,
    });
    logger?.info?.({
      event: "escalation_pending_follow_up_decided",
      ticketId: ticket.ticketId,
      conversationId: input.conversationId,
      sourceTurnId: input.sourceTurnId,
      ticketState: ticket.status,
      stateVersion: ticket.stateVersion,
      responseKey: directive.responseKey,
      locale: input.locale,
      decision: directive.action,
    });
    return Object.freeze(output);
  }

  return Object.freeze({
    process,
    followUpVersion: "escalation-follow-up-v1",
  });
}
