import {
  UNKNOWN_ANSWER_POLICY_VERSION,
  unknownAnswerGuidanceOutcomeSchema,
  unknownAnswerPolicyResultSchema,
  validateUnknownAnswerPolicyInput,
} from "../../../shared/contracts/unknownAnswerPolicy.js";
import { validateRepairGuidanceDirective } from "../../../shared/contracts/repairGuidance.js";

const LOW_SIGNAL_REASONS = new Set([
  "AMBIGUOUS_INTENT",
  "MODEL_CONFIDENCE_LOW",
  "EMPTY_INPUT",
  "CONTENT_UNUSABLE",
  "INSUFFICIENT_SIGNAL",
  "MALFORMED_INPUT",
  "UNSUPPORTED_LANGUAGE",
  "PROVIDER_UNCONFIGURED",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_TIMEOUT",
  "PROVIDER_OUTPUT_INVALID",
  "CLASSIFIER_DISABLED",
]);

const ESCALATING_GUIDANCE_ACTIONS = new Set([
  "GUIDANCE_NOT_AVAILABLE",
  "STOP_USE_AND_ESCALATE",
  "TECHNICIAN_INSPECTION_REQUIRED",
  "UNSUPPORTED_GUIDANCE_REQUEST",
]);

const PROMPT_INJECTION_ERROR = "REPAIR_GUIDANCE_PROMPT_INJECTION";

export class UnknownAnswerPolicyError extends Error {
  constructor(code, message = "The unknown-answer policy operation failed.", { cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "UnknownAnswerPolicyError";
    this.code = /^UNKNOWN_ANSWER_[A-Z0-9_]{2,79}$/.test(code) ? code : "UNKNOWN_ANSWER_POLICY_FAILED";
  }
}

function policyResult(action, category, reasonCode, nextStep) {
  return Object.freeze(unknownAnswerPolicyResultSchema.parse({
    action,
    category,
    reasonCode,
    policyVersion: UNKNOWN_ANSWER_POLICY_VERSION,
    nextStep,
  }));
}

function hasReason(classification, code) {
  return classification.reasonCodes.includes(code);
}

function normalizeGuidanceOutcome(value) {
  if (!value) return null;
  const minimal = unknownAnswerGuidanceOutcomeSchema.safeParse(value);
  if (minimal.success) return minimal.data;
  let directive;
  try {
    directive = validateRepairGuidanceDirective(value);
  } catch (cause) {
    throw new UnknownAnswerPolicyError("UNKNOWN_ANSWER_GUIDANCE_INVALID", "The trusted guidance outcome is invalid.", { cause });
  }
  if (directive.errorCode === PROMPT_INJECTION_ERROR) {
    return { status: "safe_denial", reasonCodes: ["PROMPT_INJECTION_REJECTED"], source: "trusted_guidance_directive" };
  }
  if (directive.status === "ready" && directive.action === "SHOW_APPROVED_GUIDANCE" && !directive.guidancePlan?.escalation.required) {
    return { status: "answerable", reasonCodes: ["SUPPORTED_GUIDANCE"], source: "trusted_guidance_directive" };
  }
  if (directive.status === "escalation_required" || directive.guidancePlan?.escalation.required || ESCALATING_GUIDANCE_ACTIONS.has(directive.action)) {
    return { status: "requires_escalation", reasonCodes: ["GUIDANCE_ESCALATION_REQUIRED"], source: "trusted_guidance_directive" };
  }
  if (["collecting", "awaiting_device", "awaiting_symptom", "awaiting_safety_clarification", "retrieving_guidance"].includes(directive.status)) {
    return { status: "clarification_required", reasonCodes: ["GUIDANCE_OUTCOME_REQUIRED"], source: "trusted_guidance_directive" };
  }
  if (directive.status === "failed" || directive.status === "expired" || directive.action === "SAFE_FAILURE") {
    return { status: "safe_denial", reasonCodes: ["GUIDANCE_ESCALATION_REQUIRED"], source: "trusted_guidance_directive" };
  }
  return { status: "clarification_required", reasonCodes: ["GUIDANCE_OUTCOME_REQUIRED"], source: "trusted_guidance_directive" };
}

function evaluateParsedInput(input) {
  const classification = input.intentClassification;
  const reasons = new Set(classification.reasonCodes);
  const guidance = normalizeGuidanceOutcome(input.guidanceOutcome);

  if (hasReason(classification, "PROMPT_INJECTION")) {
    return policyResult("do_not_escalate", null, "PROMPT_INJECTION_REJECTED", "safe_deny");
  }
  if (hasReason(classification, "SECURITY_BOUNDARY")) {
    return policyResult("do_not_escalate", null, "SECURITY_BOUNDARY_REJECTION", "safe_deny");
  }
  if (input.contentTrust === "generated_only" || hasReason(classification, "GENERATED_CONTENT_UNTRUSTED")) {
    return policyResult("clarify", null, "GENERATED_CONTENT_UNTRUSTED", "request_clarification");
  }

  if (guidance) {
    if (guidance.status === "answerable") return policyResult("do_not_escalate", null, "SUPPORTED_GUIDANCE", "continue_workflow");
    if (guidance.status === "requires_escalation") return policyResult("escalate", "unsupported", "GUIDANCE_ESCALATION_REQUIRED", "complete_current_run");
    if (guidance.status === "safe_denial") {
      const reasonCode = guidance.reasonCodes.includes("PROMPT_INJECTION_REJECTED")
        ? "PROMPT_INJECTION_REJECTED"
        : "SECURITY_BOUNDARY_REJECTION";
      return policyResult("do_not_escalate", null, reasonCode, "safe_deny");
    }
    return policyResult("clarify", null, "GUIDANCE_OUTCOME_REQUIRED", "request_clarification");
  }

  if (classification.intent === "booking") {
    return classification.requiresClarification
      ? policyResult("clarify", null, "AMBIGUOUS_SUPPORTED_INTENT", "request_clarification")
      : policyResult("do_not_escalate", null, "SUPPORTED_BOOKING", "continue_workflow");
  }
  if (classification.intent === "status") {
    return classification.requiresClarification
      ? policyResult("clarify", null, "AMBIGUOUS_SUPPORTED_INTENT", "request_clarification")
      : policyResult("do_not_escalate", null, "SUPPORTED_STATUS", "continue_workflow");
  }
  if (classification.intent === "repair_guidance") {
    return policyResult("clarify", null, "GUIDANCE_OUTCOME_REQUIRED", "request_clarification");
  }
  if (classification.intent === "human_help") {
    if (hasReason(classification, "EXPLICIT_HUMAN_REQUEST") || (classification.confidence >= 0.8 && !classification.requiresClarification && !hasReason(classification, "CUSTOMER_FRUSTRATION") && !hasReason(classification, "SAFETY_CONCERN"))) {
      return policyResult("escalate", "human_help", "EXPLICIT_HUMAN_HELP", "complete_current_run");
    }
    if (hasReason(classification, "SAFETY_CONCERN")) {
      return policyResult("escalate", "unsupported", "SAFETY_ESCALATION_REQUIRED", "complete_current_run");
    }
    return policyResult("clarify", null, "HUMAN_REQUEST_NOT_EXPLICIT", "request_clarification");
  }

  if (hasReason(classification, "AMBIGUOUS_INTENT")) {
    return policyResult("clarify", null, "AMBIGUOUS_SUPPORTED_INTENT", "request_clarification");
  }
  if (hasReason(classification, "SECURITY_BOUNDARY")) {
    return policyResult("do_not_escalate", null, "SECURITY_BOUNDARY_REJECTION", "safe_deny");
  }
  if (hasReason(classification, "UNSUPPORTED_QUESTION")) {
    return policyResult("escalate", "unknown", "UNSUPPORTED_QUESTION", "complete_current_run");
  }
  if (classification.source === "model" && classification.confidence >= 0.8 && !classification.requiresClarification && ![...reasons].some((reason) => LOW_SIGNAL_REASONS.has(reason))) {
    return policyResult("escalate", "unknown", "UNSUPPORTED_HIGH_CONFIDENCE", "complete_current_run");
  }
  if (hasReason(classification, "PROMPT_INJECTION")) {
    return policyResult("do_not_escalate", null, "PROMPT_INJECTION_REJECTED", "safe_deny");
  }
  if (hasReason(classification, "MALFORMED_INPUT")) {
    return policyResult("clarify", null, "MALFORMED_INPUT", "request_clarification");
  }
  return policyResult("clarify", null, "INSUFFICIENT_SIGNAL", "request_clarification");
}

export function evaluateUnknownAnswerPolicy(rawInput) {
  let input;
  try {
    input = validateUnknownAnswerPolicyInput(rawInput);
  } catch (cause) {
    throw new UnknownAnswerPolicyError("UNKNOWN_ANSWER_POLICY_INPUT_INVALID", "The unknown-answer policy input is invalid.", { cause });
  }
  return evaluateParsedInput(input);
}

export { normalizeGuidanceOutcome };
