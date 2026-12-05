import { createHash, randomUUID } from "node:crypto";
import {
  UNKNOWN_ANSWER_POLICY_VERSION,
  unknownAnswerEscalationResultSchema,
  validateUnknownAnswerEscalationRequest,
} from "../../shared/contracts/unknownAnswerPolicy.js";
import { evaluateUnknownAnswerPolicy, UnknownAnswerPolicyError } from "../../agent/src/policies/unknownAnswerPolicy.js";

export const UNKNOWN_ANSWER_ESCALATION_ERROR_CODES = Object.freeze([
  "UNKNOWN_ANSWER_POLICY_INPUT_INVALID",
  "UNKNOWN_ANSWER_GUIDANCE_INVALID",
  "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED",
]);

function nowIso(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new UnknownAnswerPolicyError("UNKNOWN_ANSWER_POLICY_CLOCK_INVALID", "The unknown-answer policy clock is invalid.");
  return date.toISOString();
}

function fingerprintInput(request, policy) {
  if (request.normalizedQuestionFingerprint) return request.normalizedQuestionFingerprint;
  return createHash("sha256")
    .update([
      "unknown-answer-source-v1",
      request.sourceTurnId,
      policy.category || "none",
      policy.reasonCode,
      policy.policyVersion,
    ].join("\0"), "utf8")
    .digest("hex");
}

function safeIntent(intent) {
  return ["unknown", "human_help", "repair_guidance", "unsupported"].includes(intent) ? intent : null;
}

function policyInputFromRequest(request) {
  const { createOperationId: _createOperationId, normalizedQuestionFingerprint: _normalizedQuestionFingerprint, ...input } = request;
  return input;
}

function safeFailureResult(policy) {
  return unknownAnswerEscalationResultSchema.parse({
    policy,
    created: false,
    ticket: null,
    nextStep: "safe_failure",
    errorCode: "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED",
  });
}

export function createUnknownAnswerEscalationService({ escalationService = null, logger, clock = () => new Date() } = {}) {
  if (escalationService !== null && typeof escalationService.createTicket !== "function") {
    throw new TypeError("The escalation service must expose createTicket.");
  }

  function evaluate(rawInput) {
    return evaluateUnknownAnswerPolicy(rawInput);
  }

  async function process(rawInput = {}) {
    let request;
    try {
      request = validateUnknownAnswerEscalationRequest(rawInput);
    } catch (cause) {
      throw new UnknownAnswerPolicyError("UNKNOWN_ANSWER_POLICY_INPUT_INVALID", "The unknown-answer escalation request is invalid.", { cause });
    }
    const policy = evaluate(policyInputFromRequest(request));
    if (policy.action !== "escalate") {
      return Object.freeze(unknownAnswerEscalationResultSchema.parse({
        policy,
        created: false,
        ticket: null,
        nextStep: policy.nextStep,
        errorCode: null,
      }));
    }
    if (!escalationService) return Object.freeze(safeFailureResult(policy));

    try {
      const command = {
        conversationId: request.conversationId,
        sourceTurnId: request.sourceTurnId,
        sourceWorkflowId: request.sourceWorkflowId,
        sourceRunId: request.sourceRunId,
        category: policy.category,
        normalizedQuestionFingerprint: fingerprintInput(request, policy),
        createOperationId: request.createOperationId || randomUUID(),
        safeContext: {
          intent: safeIntent(request.intentClassification.intent),
          conversationWorkflowType: request.workflowContext,
          language: request.language,
        },
        createdAt: nowIso(clock),
      };
      const result = request.normalizedQuestionFingerprint
        ? await escalationService.createTicketWithPendingDeduplication(command)
        : await escalationService.createTicket(command);
      const output = unknownAnswerEscalationResultSchema.parse({
        policy,
        created: !result.duplicate,
        ticket: {
          ticketId: result.ticketId,
          status: result.status,
          stateVersion: result.stateVersion,
          duplicate: result.duplicate,
        },
        nextStep: "complete_current_run",
        errorCode: null,
      });
      logger?.info?.({
        event: "unknown_answer_escalation_created",
        conversationId: request.conversationId,
        sourceTurnId: request.sourceTurnId,
        category: policy.category,
        reasonCode: policy.reasonCode,
        ticketId: output.ticket.ticketId,
        status: output.ticket.status,
        duplicate: output.ticket.duplicate,
      });
      return Object.freeze(output);
    } catch {
      logger?.warn?.({
        event: "unknown_answer_escalation_failed",
        conversationId: request.conversationId,
        sourceTurnId: request.sourceTurnId,
        category: policy.category,
        reasonCode: policy.reasonCode,
        errorCode: "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED",
      });
      return Object.freeze(safeFailureResult(policy));
    }
  }

  return Object.freeze({ evaluate, process, policyVersion: UNKNOWN_ANSWER_POLICY_VERSION });
}
