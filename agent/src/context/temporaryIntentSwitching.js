import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierResultSchema } from "../../../shared/contracts/intentClassification.js";
import {
  conversationWorkflowContextSchema,
  isTemporaryWorkflowTerminal,
  primaryBookingWorkflowSchema,
} from "../../../shared/contracts/conversationWorkflowContext.js";

export const TEMPORARY_INTENT_SWITCH_POLICY_VERSION = "temporary-intent-switching-v1";
export const TEMPORARY_INTENT_SWITCH_ACTIONS = Object.freeze([
  "switch_to_status",
  "continue_status",
  "return_to_booking",
  "preserve_context",
]);
export const TEMPORARY_INTENT_CONFIDENCE_THRESHOLD = 0.8;

function safeDecision(action, reason, context = null) {
  return Object.freeze({
    policyVersion: TEMPORARY_INTENT_SWITCH_POLICY_VERSION,
    action,
    reason,
    primaryPreserved: Boolean(context?.primaryWorkflow),
    temporaryActive: Boolean(context?.temporaryWorkflow && !isTemporaryWorkflowTerminal(context.temporaryWorkflow.status)),
  });
}

export function resolveTemporaryIntentSwitch({ intentClassification, context, primaryWorkflowHint = null, confidenceThreshold = TEMPORARY_INTENT_CONFIDENCE_THRESHOLD } = {}) {
  const classification = intentClassifierResultSchema.safeParse(intentClassification);
  const parsedContext = context === null || context === undefined ? null : conversationWorkflowContextSchema.parse(context);
  const parsedPrimaryHint = primaryWorkflowHint === null || primaryWorkflowHint === undefined
    ? null
    : primaryBookingWorkflowSchema.parse(primaryWorkflowHint);
  const policyContext = parsedContext || (parsedPrimaryHint ? { primaryWorkflow: parsedPrimaryHint, temporaryWorkflow: null } : null);
  if (!classification.success || classification.data.requiresClarification || classification.data.confidence < confidenceThreshold) {
    return safeDecision("preserve_context", "LOW_CONFIDENCE_OR_CLARIFICATION", policyContext);
  }
  const intent = classification.data.intent;
  const primary = policyContext?.primaryWorkflow?.type === "booking";
  const temporary = policyContext?.temporaryWorkflow;
  const temporaryStatusActive = Boolean(temporary && !isTemporaryWorkflowTerminal(temporary.status));

  if (intent === "status" && primary && !temporaryStatusActive) return safeDecision("switch_to_status", parsedContext ? "STATUS_WITH_PRESERVED_BOOKING" : "STATUS_WITH_BOOTSTRAPPED_PRIMARY", policyContext);
  if (intent === "status" && temporaryStatusActive) return safeDecision("continue_status", "STATUS_TEMPORARY_WORKFLOW_ACTIVE", policyContext);
  if (intent === "booking" && temporary && primary) return safeDecision("return_to_booking", "BOOKING_AFTER_STATUS_SWITCH", policyContext);
  return safeDecision("preserve_context", "NO_BOUNDED_CONTEXT_TRANSITION", policyContext);
}

export function createTemporaryIntentSwitchCoordinator({ contextService, statusFlow } = {}) {
  if (!contextService || typeof contextService.getContext !== "function" || typeof contextService.switchToStatus !== "function" || typeof contextService.returnToBooking !== "function") {
    throw new TypeError("A conversation workflow context service is required.");
  }

  async function switchToStatus({ normalizedTurn, intentClassification, sourceWorkflowId, sourceDraftId, expectedContextVersion, now } = {}) {
    const turn = normalizedTurnSchema.parse(normalizedTurn);
    const classification = intentClassifierResultSchema.parse(intentClassification);
    const context = await contextService.getContext({ conversationId: turn.conversationId });
    const decision = resolveTemporaryIntentSwitch({
      intentClassification: classification,
      context,
      primaryWorkflowHint: context ? null : { type: "booking", workflowId: sourceWorkflowId, draftId: sourceDraftId },
    });
    if (decision.action !== "switch_to_status") return Object.freeze({ decision, context });
    const result = await contextService.switchToStatus({
      conversationId: turn.conversationId,
      sourceWorkflowType: "booking",
      sourceWorkflowId,
      sourceDraftId,
      targetIntent: "status",
      normalizedTurnId: turn.id,
      expectedContextVersion,
      now,
    });
    let status = null;
    if (statusFlow && typeof statusFlow.start === "function") {
      status = await statusFlow.start({ normalizedTurn: turn, intentClassification: classification, workflowId: result.context.temporaryWorkflow?.workflowId });
    }
    return Object.freeze({ decision, context: result, status });
  }

  async function returnToBooking({ normalizedTurn, temporaryWorkflowId, expectedContextVersion, now } = {}) {
    const turn = normalizedTurnSchema.parse(normalizedTurn);
    const result = await contextService.returnToBooking({
      conversationId: turn.conversationId,
      temporaryWorkflowId,
      normalizedTurnId: turn.id,
      expectedContextVersion,
      now,
    });
    return Object.freeze({ decision: safeDecision("return_to_booking", "EXPLICIT_BOOKING_RETURN", result.context), context: result });
  }

  return Object.freeze({ switchToStatus, returnToBooking });
}
