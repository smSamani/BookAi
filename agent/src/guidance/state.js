import { randomUUID } from "node:crypto";
import {
  REPAIR_GUIDANCE_EVIDENCE_KINDS,
  REPAIR_GUIDANCE_FLOW_VERSION,
  REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES,
  repairGuidanceStateSchema,
  validateRepairGuidanceState,
} from "../../../shared/contracts/repairGuidance.js";
import { assertInternalUuid, deriveThreadId } from "../graph/threadIdentity.js";
import { RepairGuidanceError } from "./errors.js";

export function isoNow(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RepairGuidanceError("REPAIR_GUIDANCE_CLOCK_INVALID", "The repair guidance workflow clock is invalid.");
  return date.toISOString();
}

function isoAfter(clock, durationMs) {
  const value = new Date(isoNow(clock));
  value.setTime(value.getTime() + durationMs);
  return value.toISOString();
}

function source(trust, turnId, recordedAt) {
  return { trust, sourceTurnId: turnId, recordedAt };
}

export function createGuidanceSource(trust, turnId, clock) {
  return source(trust, assertInternalUuid(turnId, "sourceTurnId"), isoNow(clock));
}

function emptyEvidence() {
  return {
    deviceCategory: null,
    deviceCategorySource: null,
    deviceText: null,
    issueScope: null,
    issueScopeSource: null,
    customerSymptoms: [],
    generatedObservations: [],
    customerQuestions: [],
  };
}

export function createInitialRepairGuidanceWorkflowState({
  conversationId,
  workflowId = randomUUID(),
  clock,
  flowVersion = REPAIR_GUIDANCE_FLOW_VERSION,
  inactivityTtlMs = 24 * 60 * 60 * 1_000,
} = {}) {
  const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
  const normalizedWorkflowId = assertInternalUuid(workflowId, "workflowId");
  const timestamp = isoNow(clock);
  return validateRepairGuidanceState({
    workflowId: normalizedWorkflowId,
    conversationId: normalizedConversationId,
    threadId: deriveThreadId(normalizedConversationId),
    status: "collecting",
    version: 1,
    flowVersion,
    language: null,
    sourceTurnIds: [],
    lastAppliedTurnId: null,
    evidence: emptyEvidence(),
    safety: { level: "none", signalCodes: [], clarificationRequired: false, highRiskRequest: false },
    knowledgeQuery: null,
    approvedSources: [],
    guidancePlan: null,
    nextAction: "ASK_DEVICE_CATEGORY",
    nextStep: "WAIT",
    clarificationCount: 0,
    correctionCount: 0,
    safeErrorCode: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: isoAfter(clock, inactivityTtlMs),
  });
}

export function assertRepairGuidanceState(value) {
  const parsed = repairGuidanceStateSchema.safeParse(value);
  if (!parsed.success) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_STATE_INVALID", "The repair guidance workflow state is invalid.", { category: "validation", cause: parsed.error });
  }
  if (parsed.data.threadId !== deriveThreadId(parsed.data.conversationId)) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_STATE_INVALID", "The repair guidance workflow thread is invalid.", { category: "validation" });
  }
  return parsed.data;
}

export function touchRepairGuidanceState(state, clock, changes = {}) {
  return assertRepairGuidanceState({ ...state, ...changes, updatedAt: isoNow(clock) });
}

export function advanceRepairGuidanceVersion(state, clock, changes = {}) {
  return touchRepairGuidanceState(state, clock, { ...changes, version: state.version + 1 });
}

export function appendGuidanceTurn(state, turnId, clock, maxSourceTurns = 64) {
  const normalizedTurnId = assertInternalUuid(turnId, "normalizedTurnId");
  if (state.sourceTurnIds.includes(normalizedTurnId)) return state;
  return touchRepairGuidanceState(state, clock, {
    sourceTurnIds: [...state.sourceTurnIds, normalizedTurnId].slice(-maxSourceTurns),
    lastAppliedTurnId: normalizedTurnId,
  });
}

export function isRepairGuidanceTerminal(state) {
  return ["ready", "escalation_required", "cancelled", "failed", "expired"].includes(state.status);
}

export function isRepairGuidanceExpired(state, clock) {
  return Date.parse(isoNow(clock)) >= Date.parse(state.expiresAt);
}

function claimFromItem(item, turnId) {
  return {
    id: item.id,
    sourceTurnId: turnId,
    sourcePartId: item.sourcePartId,
    trust: item.trust,
    kind: REPAIR_GUIDANCE_EVIDENCE_KINDS.includes(item.kind) ? item.kind : "unknown_media",
    text: item.durableContent,
  };
}

function uniqueClaims(existing, items, turnId, generated) {
  const claims = items
    .filter((item) => (item.trust !== "customer_explicit") === generated)
    .map((item) => claimFromItem(item, turnId));
  const seen = new Set(existing.map((claim) => claim.sourcePartId));
  return [...existing, ...claims.filter((claim) => !seen.has(claim.sourcePartId))].slice(-16);
}

function safeSafety(state, input) {
  const negatedSafetySignalCodes = input.negatedSafetySignalCodes || [];
  const retainedSignals = input.safetyCorrection
    ? state.safety.signalCodes.filter((code) => !negatedSafetySignalCodes.includes(code))
    : state.safety.signalCodes;
  const signals = [...new Set([...retainedSignals, ...input.safetySignalCodes])]
    .filter((code) => REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES.includes(code));
  const priorLevel = input.safetyCorrection && retainedSignals.length === 0 ? "none" : state.safety.level;
  const level = priorLevel === "urgent" || input.safetyLevel === "urgent"
    ? "urgent"
    : priorLevel === "unknown" || input.safetyLevel === "unknown"
      ? "unknown"
      : "none";
  return {
    level,
    signalCodes: signals,
    clarificationRequired: level === "unknown",
    highRiskRequest: state.safety.highRiskRequest || input.highRiskRequest,
  };
}

export function applyRepairGuidanceInput(state, input, { clock, maxSourceTurns = 64, maxCorrections = 8 } = {}) {
  const current = assertRepairGuidanceState(state);
  if (current.sourceTurnIds.includes(input.normalizedTurnId) || isRepairGuidanceTerminal(current)) return current;
  let working = appendGuidanceTurn(current, input.normalizedTurnId, clock, maxSourceTurns);
  const correction = input.correction && (current.evidence.deviceCategory || current.evidence.issueScope || current.guidancePlan);
  let correctionCount = current.correctionCount;
  if (correction) {
    correctionCount += 1;
    if (correctionCount > maxCorrections) {
      return advanceRepairGuidanceVersion(working, clock, {
        status: "failed",
        nextAction: "SAFE_FAILURE",
        nextStep: "WAIT",
        safeErrorCode: "REPAIR_GUIDANCE_CORRECTIONS_EXHAUSTED",
        guidancePlan: null,
        approvedSources: [],
        knowledgeQuery: null,
        correctionCount,
      });
    }
  }

  const evidence = {
    ...working.evidence,
    customerSymptoms: uniqueClaims(working.evidence.customerSymptoms, input.items, input.normalizedTurnId, false),
    generatedObservations: uniqueClaims(working.evidence.generatedObservations, input.items, input.normalizedTurnId, true),
    customerQuestions: uniqueClaims(
      working.evidence.customerQuestions,
      input.items.filter((item) => item.trust === "customer_explicit" && /\?/.test(item.content)),
      input.normalizedTurnId,
      false,
    ),
    ...(input.deviceCategory ? {
      deviceCategory: input.deviceCategory,
      deviceCategorySource: createGuidanceSource(input.generatedOnly ? "generated_image_observation" : "customer_explicit", input.normalizedTurnId, clock),
    } : {}),
    ...(input.issueScope ? {
      issueScope: input.issueScope,
      issueScopeSource: createGuidanceSource(input.generatedOnly ? "generated_image_observation" : "customer_explicit", input.normalizedTurnId, clock),
    } : {}),
  };
  const reset = correction ? {
    approvedSources: [],
    guidancePlan: null,
    knowledgeQuery: null,
  } : {};
  working = advanceRepairGuidanceVersion(working, clock, {
    evidence,
    safety: safeSafety(working, input),
    language: input.language || working.language,
    correctionCount,
    ...reset,
    status: "collecting",
    nextAction: "ASK_DEVICE_CATEGORY",
    nextStep: "WAIT",
    safeErrorCode: null,
  });
  if (input.promptInjection) {
    return touchRepairGuidanceState(working, clock, {
      status: "failed",
      nextAction: "UNSUPPORTED_GUIDANCE_REQUEST",
      nextStep: "WAIT",
      safeErrorCode: "REPAIR_GUIDANCE_PROMPT_INJECTION",
      guidancePlan: null,
      approvedSources: [],
      knowledgeQuery: null,
    });
  }
  if (input.cancelled) {
    return touchRepairGuidanceState(working, clock, {
      status: "cancelled",
      nextAction: "GUIDANCE_FLOW_CANCELLED",
      nextStep: "WAIT",
      safeErrorCode: null,
      guidancePlan: null,
      approvedSources: [],
      knowledgeQuery: null,
    });
  }
  if (input.humanRequested) {
    return touchRepairGuidanceState(working, clock, {
      status: "escalation_required",
      nextAction: "TECHNICIAN_INSPECTION_REQUIRED",
      nextStep: "WAIT",
      guidancePlan: buildGuidanceEscalationPlan({ reasonCodes: ["CUSTOMER_REQUESTED_HUMAN"] }),
      approvedSources: [],
      knowledgeQuery: null,
    });
  }
  if (input.unsupportedRequest) {
    return touchRepairGuidanceState(working, clock, {
      status: "escalation_required",
      nextAction: "UNSUPPORTED_GUIDANCE_REQUEST",
      nextStep: "WAIT",
      guidancePlan: buildGuidanceEscalationPlan({ reasonCodes: ["TECHNICIAN_INSPECTION_REQUIRED"] }),
      approvedSources: [],
      knowledgeQuery: null,
    });
  }
  return working;
}

export function buildGuidanceEscalationPlan({ safetyLevel = "none", reasonCodes = [], policyVersion = REPAIR_GUIDANCE_FLOW_VERSION } = {}) {
  return {
    summaryCode: safetyLevel === "urgent" || safetyLevel === "unknown" ? "APPROVED_SAFETY_POLICY" : "UNSUPPORTED_GUIDANCE",
    safetyLevel,
    steps: [],
    avoidActions: ["NO_DIAGNOSIS", "NO_DISASSEMBLY", "NO_BATTERY_OPENING", "NO_ELECTRICAL_REPAIR", "NO_PRICE_OR_WARRANTY", "NO_PART_OR_TIME_PROMISE", "NO_SAFETY_CERTIFICATION"],
    uncertaintyCodes: ["CUSTOMER_REPORT_UNVERIFIED", "TECHNICIAN_INSPECTION_REQUIRED"],
    escalation: { required: true, reasonCodes: [...new Set(reasonCodes)] },
    sourceReferences: [],
    policyVersion,
    guidanceVersion: policyVersion,
  };
}

export { repairGuidanceStateSchema };
