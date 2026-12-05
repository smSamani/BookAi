import { createHash, randomUUID } from "node:crypto";
import {
  BOOKING_FLOW_VERSION,
  BOOKING_NEXT_ACTIONS,
  BOOKING_WORKFLOW_STATUSES,
  bookingWorkflowStateSchema,
  validateBookingWorkflowState,
} from "../../../shared/contracts/bookingConversation.js";
import { assertInternalUuid, deriveThreadId } from "../graph/threadIdentity.js";
import { BookingFlowError } from "./errors.js";

function isoNow(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new BookingFlowError("BOOKING_FLOW_CLOCK_INVALID", "The booking workflow clock is invalid.");
  return date.toISOString();
}

function source(source, turnId, recordedAt) {
  return { source, ...(turnId ? { turnId } : {}), recordedAt };
}

export function createBookingSource(sourceName, turnId, clock) {
  return source(sourceName, turnId, isoNow(clock));
}

export function createInitialBookingWorkflowState({ conversationId, workflowId = randomUUID(), clock, flowVersion = BOOKING_FLOW_VERSION } = {}) {
  const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
  const normalizedWorkflowId = assertInternalUuid(workflowId, "workflowId");
  const timestamp = isoNow(clock);
  return validateBookingWorkflowState({
    workflowId: normalizedWorkflowId,
    conversationId: normalizedConversationId,
    threadId: deriveThreadId(normalizedConversationId),
    status: "collecting",
    version: 1,
    flowVersion,
    sourceTurnIds: [],
    lastAppliedTurnId: null,
    device: {
      query: null,
      querySource: null,
      selectedDevice: null,
      selectedDeviceSource: null,
      candidateDevices: [],
      confirmed: false,
    },
    issues: {
      selectedIssueIds: [],
      selectedIssueSource: null,
      availableIssues: [],
      confirmed: false,
    },
    service: {
      mode: null,
      modeSource: null,
      postcode: null,
      postcodeSource: null,
      serviceArea: null,
      serviceAreaSource: null,
    },
    contact: {
      name: null,
      nameSource: null,
      phone: null,
      phoneSource: null,
      email: null,
      emailSource: null,
    },
    schedule: {
      requestedDate: null,
      requestedDateSource: null,
      requestedWindow: null,
      requestedWindowSource: null,
    },
    estimate: null,
    review: null,
    confirmation: {
      reviewVersion: null,
      requestedAt: null,
      trusted: null,
    },
    bookingResult: null,
    missingFields: ["device", "issues", "service_mode"],
    nextAction: BOOKING_NEXT_ACTIONS[0],
    nextStep: "WAIT",
    safeErrorCode: null,
    correctionCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

export function assertBookingWorkflowState(value) {
  const parsed = bookingWorkflowStateSchema.safeParse(value);
  if (!parsed.success) {
    throw new BookingFlowError("BOOKING_FLOW_STATE_INVALID", "The booking workflow state is invalid.", {
      category: "validation",
      cause: parsed.error,
    });
  }
  if (!BOOKING_WORKFLOW_STATUSES.includes(parsed.data.status)) {
    throw new BookingFlowError("BOOKING_FLOW_STATE_INVALID", "The booking workflow status is invalid.", { category: "validation" });
  }
  if (parsed.data.threadId !== deriveThreadId(parsed.data.conversationId)) {
    throw new BookingFlowError("BOOKING_FLOW_STATE_INVALID", "The booking workflow thread is invalid.", { category: "validation" });
  }
  return parsed.data;
}

export function touchBookingState(state, clock, changes = {}) {
  return assertBookingWorkflowState({
    ...state,
    ...changes,
    updatedAt: isoNow(clock),
  });
}

export function advanceBookingVersion(state, clock, changes = {}) {
  return touchBookingState(state, clock, {
    ...changes,
    version: state.version + 1,
  });
}

export function appendBookingTurn(state, turnId, clock, maxSourceTurns = 64) {
  const normalizedTurnId = assertInternalUuid(turnId, "normalizedTurnId");
  if (state.sourceTurnIds.includes(normalizedTurnId)) return state;
  const sourceTurnIds = [...state.sourceTurnIds, normalizedTurnId].slice(-maxSourceTurns);
  return touchBookingState(state, clock, { sourceTurnIds, lastAppliedTurnId: normalizedTurnId });
}

export function stableBookingFingerprint(value) {
  const stableStringify = (input) => {
    if (Array.isArray(input)) return `[${input.map(stableStringify).join(",")}]`;
    if (input && typeof input === "object") return `{${Object.keys(input).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(input[key])}`).join(",")}}`;
    return JSON.stringify(input);
  };
  const normalized = stableStringify(value);
  return createHash("sha256").update(normalized).digest("hex");
}

export function stableBookingIdempotencyKey({ workflowId, reviewVersion, flowVersion }) {
  const digest = createHash("sha256")
    .update(JSON.stringify({ workflowId, reviewVersion, flowVersion }))
    .digest("hex");
  return `booking-flow-${digest}`;
}

export function maskBookingPhone(phone) {
  const value = String(phone || "").trim();
  if (value.length <= 4) return "****";
  return `${"*".repeat(Math.max(3, value.length - 4))}${value.slice(-4)}`;
}

export function buildBookingReview(state) {
  if (!state.device.selectedDevice || state.issues.selectedIssueIds.length === 0 || !state.service.mode || !state.estimate || !state.contact.name || !state.contact.phone) {
    throw new BookingFlowError("BOOKING_FLOW_REVIEW_INCOMPLETE", "The booking review is incomplete.", { category: "validation" });
  }
  const issueById = new Map(state.issues.availableIssues.map((issue) => [issue.issueId, issue]));
  const issues = state.issues.selectedIssueIds.map((issueId) => issueById.get(issueId)).filter(Boolean);
  if (issues.length !== state.issues.selectedIssueIds.length) {
    throw new BookingFlowError("BOOKING_FLOW_REVIEW_INCOMPLETE", "The selected repair issue is no longer available.", { category: "validation" });
  }
  return {
    reviewVersion: state.version,
    device: { displayName: state.device.selectedDevice.displayName },
    issues: issues.map((issue) => ({ displayName: issue.displayName, ...(issue.description !== null ? { description: issue.description } : {}) })),
    serviceMode: state.service.mode,
    serviceAreaEligible: state.service.serviceArea?.eligible ?? null,
    ...(state.service.serviceArea?.coverageAreaLabel ? { coverageAreaLabel: state.service.serviceArea.coverageAreaLabel } : {}),
    estimate: state.estimate.authoritativeResult,
    customerName: state.contact.name,
    maskedPhone: maskBookingPhone(state.contact.phone),
    ...(state.schedule.requestedDate ? { requestedDate: state.schedule.requestedDate } : {}),
    ...(state.schedule.requestedWindow ? { requestedWindow: state.schedule.requestedWindow } : {}),
  };
}

export { isoNow };
