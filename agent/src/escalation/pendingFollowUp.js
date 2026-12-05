import {
  validateEscalationFollowUpResult,
} from "../../../shared/contracts/escalationFollowUp.js";
import { createCustomerResponseRequest } from "../response/flow.js";

export class EscalationFollowUpResponseError extends Error {
  constructor(code, message = "The escalation follow-up response request is invalid.", { cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "EscalationFollowUpResponseError";
    this.code = /^ESCALATION_FOLLOW_UP_[A-Z0-9_]{2,79}$/.test(code)
      ? code
      : "ESCALATION_FOLLOW_UP_RESPONSE_INVALID";
  }
}

export function createPendingFollowUpResponseRequest({
  followUpResult,
  normalizedTurnId,
  channel = "whatsapp",
  languagePolicyResult,
  responseRequestId,
  createdAt,
} = {}) {
  let result;
  try {
    result = validateEscalationFollowUpResult(followUpResult);
  } catch (cause) {
    throw new EscalationFollowUpResponseError(
      "ESCALATION_FOLLOW_UP_RESPONSE_INVALID",
      "The escalation follow-up result is invalid.",
      { cause },
    );
  }
  if (!result.directive || result.action === "no_follow_up" || result.errorCode) {
    throw new EscalationFollowUpResponseError(
      "ESCALATION_FOLLOW_UP_RESPONSE_INVALID",
      "The escalation follow-up result does not contain an approved customer directive.",
    );
  }
  try {
    return createCustomerResponseRequest({
      conversationId: result.directive.conversationId,
      workflowType: "escalation_follow_up",
      workflowId: result.directive.ticketId,
      workflowVersion: result.directive.stateVersion,
      directive: result.directive,
      locale: result.directive.locale,
      languagePolicyResult,
      normalizedTurnId,
      channel,
      responseRequestId,
      createdAt,
    });
  } catch (cause) {
    throw new EscalationFollowUpResponseError(
      "ESCALATION_FOLLOW_UP_RESPONSE_INVALID",
      "The escalation follow-up response request could not be created.",
      { cause },
    );
  }
}
