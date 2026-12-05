import { createHash, randomUUID } from "node:crypto";
import {
  STATUS_FLOW_VERSION,
  statusWorkflowStateSchema,
  validateStatusWorkflowState,
} from "../../../shared/contracts/statusConversation.js";
import { assertInternalUuid, deriveThreadId } from "../graph/threadIdentity.js";
import { StatusFlowError } from "./errors.js";

export function isoNow(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new StatusFlowError("STATUS_FLOW_CLOCK_INVALID", "The status workflow clock is invalid.");
  return date.toISOString();
}

function isoAfter(clock, durationMs) {
  const value = new Date(isoNow(clock));
  value.setTime(value.getTime() + durationMs);
  return value.toISOString();
}

function source(sourceName, turnId, recordedAt) {
  return { source: sourceName, ...(turnId ? { turnId } : {}), recordedAt };
}

export function createStatusSource(sourceName, turnId, clock) {
  return source(sourceName, turnId, isoNow(clock));
}

export function statusReferenceFingerprint(reference) {
  return createHash("sha256").update(String(reference)).digest("hex");
}

export function createInitialStatusWorkflowState({ conversationId, workflowId = randomUUID(), clock, flowVersion = STATUS_FLOW_VERSION, inactivityTtlMs = 24 * 60 * 60 * 1_000 } = {}) {
  const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
  const normalizedWorkflowId = assertInternalUuid(workflowId, "workflowId");
  const timestamp = isoNow(clock);
  return validateStatusWorkflowState({
    workflowId: normalizedWorkflowId,
    conversationId: normalizedConversationId,
    threadId: deriveThreadId(normalizedConversationId),
    status: "collecting",
    version: 1,
    flowVersion,
    sourceTurnIds: [],
    lastAppliedTurnId: null,
    lookup: {
      reference: null,
      referenceSource: null,
      verification: null,
      verificationSource: null,
      referenceFingerprint: null,
    },
    verificationPolicy: "gateway_reference_only",
    attempts: {
      lookupAttempts: 0,
      invalidReferenceAttempts: 0,
      correctionCount: 0,
    },
    result: null,
    nextAction: "ASK_STATUS_REFERENCE",
    nextStep: "WAIT",
    safeErrorCode: null,
    expiresAt: isoAfter(clock, inactivityTtlMs),
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

export function assertStatusWorkflowState(value) {
  const parsed = statusWorkflowStateSchema.safeParse(value);
  if (!parsed.success) {
    throw new StatusFlowError("STATUS_FLOW_STATE_INVALID", "The status workflow state is invalid.", {
      category: "validation",
      cause: parsed.error,
    });
  }
  if (parsed.data.threadId !== deriveThreadId(parsed.data.conversationId)) {
    throw new StatusFlowError("STATUS_FLOW_STATE_INVALID", "The status workflow thread is invalid.", { category: "validation" });
  }
  return parsed.data;
}

export function touchStatusState(state, clock, changes = {}) {
  return assertStatusWorkflowState({ ...state, ...changes, updatedAt: isoNow(clock) });
}

export function advanceStatusVersion(state, clock, changes = {}) {
  return touchStatusState(state, clock, { ...changes, version: state.version + 1 });
}

export function appendStatusTurn(state, turnId, clock, maxSourceTurns = 64) {
  const normalizedTurnId = assertInternalUuid(turnId, "normalizedTurnId");
  if (state.sourceTurnIds.includes(normalizedTurnId)) return state;
  return touchStatusState(state, clock, {
    sourceTurnIds: [...state.sourceTurnIds, normalizedTurnId].slice(-maxSourceTurns),
    lastAppliedTurnId: normalizedTurnId,
  });
}

export function isStatusTerminal(state) {
  return ["completed", "cancelled", "expired"].includes(state.status);
}

export function isStatusExpired(state, clock) {
  return Date.parse(isoNow(clock)) >= Date.parse(state.expiresAt);
}

export { statusWorkflowStateSchema };
