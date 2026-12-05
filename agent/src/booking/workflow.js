import { randomUUID } from "node:crypto";
import { END, START, StateGraph, StateSchema, UntrackedValue } from "@langchain/langgraph";
import {
  BOOKING_FLOW_VERSION,
  BOOKING_INTERNAL_STEPS,
  bookingDeviceCandidateSchema,
  bookingIssueOptionSchema,
  bookingServiceAreaProjectionSchema,
  bookingWorkflowStateSchema,
} from "../../../shared/contracts/bookingConversation.js";
import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierResultSchema } from "../../../shared/contracts/intentClassification.js";
import { createBookingRequestSchema } from "../../../shared/contracts/agentTools.js";
import { validateBookingDraftLifecycleStatus } from "../../../shared/contracts/bookingDraftLifecycle.js";
import { assertInternalUuid, deriveThreadId } from "../graph/threadIdentity.js";
import { BOOKING_CHECKPOINT_NAMESPACE } from "../graph/version.js";
import { createSafeGraphExport, invokeGraphSafely } from "../graph/tracingSafety.js";
import { BookingFlowError, safeBookingFlowError } from "./errors.js";
import { buildBookingDirective } from "./directives.js";
import {
  appendBookingTurn,
  advanceBookingVersion,
  assertBookingWorkflowState,
  buildBookingReview,
  createBookingSource,
  createInitialBookingWorkflowState,
  isoNow,
  stableBookingFingerprint,
  stableBookingIdempotencyKey,
  touchBookingState,
} from "./state.js";
import { extractBookingInput, projectBookingTurn, selectDeviceFromText, selectIssuesFromText } from "./input.js";

const BOOKING_GRAPH_STATE = new StateSchema({
  workflow: bookingWorkflowStateSchema,
  latestTurn: new UntrackedValue(normalizedTurnSchema),
  entry: new UntrackedValue(),
});

const TOOL_FAILURE_CODES = new Set([
  "TOOL_GATEWAY_DISABLED",
  "TOOL_CORE_API_UNAVAILABLE",
  "TOOL_CORE_API_TIMEOUT",
  "TOOL_CORE_API_RESPONSE_INVALID",
  "TOOL_INPUT_INVALID",
  "TOOL_CONTEXT_INVALID",
  "TOOL_INTERNAL_ERROR",
]);

function safeNow(clock) {
  return isoNow(clock);
}

function materialChange(state, clock, changes) {
  return advanceBookingVersion(state, clock, changes);
}

function nonMaterialChange(state, clock, changes) {
  return touchBookingState(state, clock, changes);
}

function clearReview() {
  return {
    review: null,
    confirmation: { reviewVersion: null, requestedAt: null, trusted: null },
  };
}

function clearEstimateAndArea(state) {
  return {
    estimate: null,
    service: { ...state.service, serviceArea: null, serviceAreaSource: null },
    ...clearReview(state),
  };
}

function clearArea(state) {
  return {
    service: { ...state.service, serviceArea: null, serviceAreaSource: null },
    ...clearReview(state),
  };
}

function clearAfterContactOrSchedule() {
  return clearReview();
}

function withSafeFailure(state, code, clock) {
  return nonMaterialChange(state, clock, {
    status: "failed",
    nextAction: "SAFE_FAILURE",
    nextStep: BOOKING_INTERNAL_STEPS[0],
    safeErrorCode: code,
  });
}

function inputFromTurn(latestTurn) {
  return extractBookingInput(projectBookingTurn(latestTurn));
}

function hasDistinctTurn(state, turnId) {
  return !state.sourceTurnIds.includes(turnId);
}

function setTurnApplied(state, turnId, clock, maxSourceTurns) {
  return appendBookingTurn(state, turnId, clock, maxSourceTurns);
}

function applyTurnToState(state, input, config, clock) {
  if (!hasDistinctTurn(state, input.normalizedTurnId)) return state;
  if (state.status === "completed" || state.status === "cancelled") {
    const applied = setTurnApplied(state, input.normalizedTurnId, clock, config.maxSourceTurns);
    return nonMaterialChange(applied, clock, {
      nextAction: state.status === "completed" ? "BOOKING_ALREADY_CREATED" : "BOOKING_CANCELLED",
      nextStep: "WAIT",
    });
  }

  let working = setTurnApplied(state, input.normalizedTurnId, clock, config.maxSourceTurns);
  const priorStatus = state.status;
  if (working.status === "failed") {
    working = nonMaterialChange(working, clock, {
      status: "collecting",
      safeErrorCode: null,
      confirmation: { ...working.confirmation, trusted: null },
    });
  }

  if (input.cancelled) {
    return nonMaterialChange(working, clock, {
      status: "cancelled",
      nextAction: "BOOKING_CANCELLED",
      nextStep: "WAIT",
      safeErrorCode: null,
      ...clearReview(working),
    });
  }

  const correction = input.correction;
  if (correction) {
    if (working.correctionCount >= config.maxCorrections) {
      return withSafeFailure(working, "BOOKING_FLOW_CORRECTIONS_EXHAUSTED", clock);
    }
    let corrected = nonMaterialChange(working, clock, { correctionCount: working.correctionCount + 1 });
    if (correction === "device") {
      corrected = materialChange(corrected, clock, {
        device: { query: null, querySource: null, selectedDevice: null, selectedDeviceSource: null, candidateDevices: [], confirmed: false },
        issues: { ...corrected.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false },
        ...clearEstimateAndArea(corrected),
      });
    } else if (correction === "issues") {
      corrected = materialChange(corrected, clock, {
        issues: { ...corrected.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false },
        estimate: null,
        ...clearReview(corrected),
      });
    } else if (correction === "service_mode") {
      corrected = materialChange(corrected, clock, {
        service: { ...corrected.service, mode: null, modeSource: null, serviceArea: null, serviceAreaSource: null },
        estimate: null,
        ...clearReview(corrected),
      });
    } else if (correction === "postcode") {
      corrected = materialChange(corrected, clock, clearArea(corrected));
    } else if (correction === "contact") {
      corrected = materialChange(corrected, clock, {
        contact: { ...corrected.contact, name: null, nameSource: null, phone: null, phoneSource: null, email: null, emailSource: null },
        ...clearReview(corrected),
      });
    }
    working = corrected;
  }

  let material = false;
  let next = working;
  const turnSource = createBookingSource("customer_explicit", input.normalizedTurnId, clock);
  if (input.deviceQuery && !next.device.selectedDevice) {
    next = nonMaterialChange(next, clock, {
      device: { ...next.device, query: input.deviceQuery, querySource: turnSource },
    });
    material = true;
  }
  if (input.serviceMode && !input.serviceModeAmbiguous && input.serviceMode !== next.service.mode) {
    next = nonMaterialChange(next, clock, {
      service: { ...next.service, mode: input.serviceMode, modeSource: turnSource, serviceArea: null, serviceAreaSource: null },
      estimate: null,
      ...clearReview(next),
    });
    material = true;
  } else if (input.serviceModeAmbiguous) {
    next = nonMaterialChange(next, clock, {
      service: { ...next.service, mode: null, modeSource: null, serviceArea: null, serviceAreaSource: null },
      estimate: null,
      ...clearReview(next),
    });
    material = true;
  }
  if (input.postcode && input.postcode !== next.service.postcode) {
    next = nonMaterialChange(next, clock, {
      service: { ...next.service, postcode: input.postcode, postcodeSource: turnSource, serviceArea: null, serviceAreaSource: null },
      ...clearReview(next),
    });
    material = true;
  }
  if (input.name && input.name !== next.contact.name) {
    next = nonMaterialChange(next, clock, { contact: { ...next.contact, name: input.name, nameSource: turnSource }, ...clearAfterContactOrSchedule(next) });
    material = true;
  }
  if (input.phone && input.phone !== next.contact.phone) {
    next = nonMaterialChange(next, clock, { contact: { ...next.contact, phone: input.phone, phoneSource: turnSource }, ...clearAfterContactOrSchedule(next) });
    material = true;
  }
  if (input.email && input.email !== next.contact.email) {
    next = nonMaterialChange(next, clock, { contact: { ...next.contact, email: input.email, emailSource: turnSource }, ...clearAfterContactOrSchedule(next) });
    material = true;
  }
  if (input.requestedDate && input.requestedDate !== next.schedule.requestedDate) {
    next = nonMaterialChange(next, clock, { schedule: { ...next.schedule, requestedDate: input.requestedDate, requestedDateSource: turnSource }, ...clearAfterContactOrSchedule(next) });
    material = true;
  }
  if (input.requestedWindow && input.requestedWindow !== next.schedule.requestedWindow) {
    next = nonMaterialChange(next, clock, { schedule: { ...next.schedule, requestedWindow: input.requestedWindow, requestedWindowSource: turnSource }, ...clearAfterContactOrSchedule(next) });
    material = true;
  }

  if (!next.device.selectedDevice && next.device.candidateDevices.length > 0) {
    const selectedDevices = selectDeviceFromText(input.authoredText, next.device.candidateDevices);
    if (selectedDevices.length === 1) {
      next = materialChange(next, clock, {
        device: { ...next.device, selectedDevice: selectedDevices[0], selectedDeviceSource: turnSource, candidateDevices: [], confirmed: true },
        issues: { ...next.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false },
        ...clearEstimateAndArea(next),
      });
      material = true;
    }
  }
  if (next.issues.availableIssues.length > 0 && next.issues.selectedIssueIds.length === 0) {
    const selectedIssueIds = selectIssuesFromText(input.authoredText, next.issues.availableIssues);
    if (selectedIssueIds.length > 0) {
      next = materialChange(next, clock, {
        issues: { ...next.issues, selectedIssueIds, selectedIssueSource: turnSource, confirmed: true },
        estimate: null,
        ...clearReview(next),
      });
      material = true;
    }
  }

  if (material && next.version === working.version) {
    next = materialChange(next, clock, {});
  }

  const canConfirm = (priorStatus === "awaiting_confirmation" || (priorStatus === "failed" && state.review))
    && state.review
    && input.explicitConfirmation
    && !input.correction
    && !input.generatedOnly
    && state.confirmation.reviewVersion === state.review.reviewVersion;
  if (canConfirm) {
    const requestedAt = state.confirmation.requestedAt ? Date.parse(state.confirmation.requestedAt) : NaN;
    if (Number.isFinite(requestedAt) && Date.parse(safeNow(clock)) - requestedAt > config.confirmationMaxAgeMs) {
      return withSafeFailure(next, "BOOKING_FLOW_CONFIRMATION_EXPIRED", clock);
    }
    const marker = {
      confirmationId: randomUUID(),
      workflowId: next.workflowId,
      normalizedTurnId: input.normalizedTurnId,
      reviewVersion: state.review.reviewVersion,
      confirmedAt: safeNow(clock),
      source: "customer_explicit",
    };
    next = nonMaterialChange(next, clock, {
      status: "creating_booking",
      confirmation: { ...next.confirmation, trusted: marker },
      nextStep: "CREATE_BOOKING",
      nextAction: "ASK_CONFIRMATION",
      safeErrorCode: null,
    });
  }
  return assertBookingWorkflowState(next);
}

function missingFieldsFor(state) {
  const missing = [];
  if (!state.device.selectedDevice) missing.push("device");
  if (state.issues.selectedIssueIds.length === 0) missing.push("issues");
  if (!state.service.mode) missing.push("service_mode");
  if (state.service.mode && state.service.mode !== "post" && !state.service.postcode) missing.push("postcode");
  if (!state.contact.name) missing.push("customer_name");
  if (!state.contact.phone) missing.push("phone");
  return missing;
}

function withDirective(state, clock, changes = {}) {
  return nonMaterialChange(state, clock, changes);
}

function selectDeviceFromLatest(state, latestTurn, clock) {
  if (state.device.candidateDevices.length === 0) return state;
  const input = inputFromTurn(latestTurn);
  const matches = selectDeviceFromText(input.authoredText, state.device.candidateDevices);
  if (matches.length !== 1) return state;
  const selected = matches[0];
  return materialChange(state, clock, {
    device: { ...state.device, selectedDevice: selected, selectedDeviceSource: createBookingSource("customer_explicit", input.normalizedTurnId, clock), candidateDevices: [], confirmed: true },
    issues: { ...state.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false },
    ...clearEstimateAndArea(state),
  });
}

function selectIssuesFromLatest(state, latestTurn, clock) {
  if (state.issues.availableIssues.length === 0 || state.issues.selectedIssueIds.length > 0) return state;
  const input = inputFromTurn(latestTurn);
  if (/^\d{1,2}[.!]?$/u.test(input.authoredText.trim())) return state;
  const selectedIssueIds = selectIssuesFromText(input.authoredText, state.issues.availableIssues);
  if (selectedIssueIds.length === 0) return state;
  return materialChange(state, clock, {
    issues: { ...state.issues, selectedIssueIds, selectedIssueSource: createBookingSource("customer_explicit", input.normalizedTurnId, clock), confirmed: true },
    estimate: null,
    ...clearReview(state),
  });
}

async function invokeTool({ gateway, tool, input, state }) {
  if (!gateway || typeof gateway.invoke !== "function" || gateway.enabled === false) {
    return { ok: false, error: { code: "TOOL_GATEWAY_DISABLED", retryable: false } };
  }
  try {
    const result = await gateway.invoke(tool, input, {
      invocationId: state.workflowId,
      conversationId: state.conversationId,
      normalizedTurnId: state.lastAppliedTurnId || undefined,
      requestId: randomUUID(),
      confirmedOperation: tool === "create_booking",
      ...(tool === "create_booking" ? { idempotencyKey: stableBookingIdempotencyKey({
        workflowId: state.workflowId,
        reviewVersion: state.confirmation.reviewVersion,
        flowVersion: state.flowVersion,
      }) } : {}),
    });
    if (!result?.ok) return { ok: false, error: result?.error || { code: "TOOL_INTERNAL_ERROR", retryable: false } };
    return { ok: true, data: result.data };
  } catch (error) {
    const safe = safeBookingFlowError(error, "BOOKING_FLOW_TOOL_FAILED");
    return { ok: false, error: { code: safe.code, retryable: safe.retryable } };
  }
}

function toolFailureCode(tool, error) {
  const code = String(error?.code || "TOOL_INTERNAL_ERROR").toUpperCase();
  if (tool === "create_booking" && /UNKNOWN|AMBIGUOUS|UNCERTAIN/.test(code)) return "BOOKING_FLOW_CREATE_UNCERTAIN";
  if (tool === "create_booking" && error?.retryable) return "BOOKING_FLOW_CREATE_RETRYABLE";
  return TOOL_FAILURE_CODES.has(code) ? `BOOKING_FLOW_${tool.toUpperCase()}_FAILED` : "BOOKING_FLOW_TOOL_FAILED";
}

async function resolveDeviceNode(state, context) {
  const parsed = assertBookingWorkflowState(state.workflow);
  const result = await invokeTool({ gateway: context.gateway, tool: "search_device", input: { query: parsed.device.query, limit: context.config.maxDeviceCandidates }, state: parsed });
  if (!result.ok) return { workflow: withSafeFailure(parsed, toolFailureCode("search_device", result.error), context.clock) };
  const candidates = result.data.items.map((item) => bookingDeviceCandidateSchema.parse(item)).slice(0, context.config.maxDeviceCandidates);
  let next = materialChange(parsed, context.clock, { device: { ...parsed.device, candidateDevices: candidates } });
  if (candidates.length === 1) {
    next = materialChange(next, context.clock, {
      device: { ...next.device, selectedDevice: candidates[0], selectedDeviceSource: createBookingSource("tool_result", next.lastAppliedTurnId, context.clock), candidateDevices: [], confirmed: true },
    });
  } else {
    next = selectDeviceFromLatest(next, context.latestTurn, context.clock);
  }
  return { workflow: next };
}

async function loadIssuesNode(state, context) {
  const parsed = assertBookingWorkflowState(state.workflow);
  const device = parsed.device.selectedDevice;
  if (!device) return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_DEVICE_REQUIRED", context.clock) };
  const result = await invokeTool({ gateway: context.gateway, tool: "list_issues", input: { deviceId: device.deviceId }, state: parsed });
  if (!result.ok) return { workflow: withSafeFailure(parsed, toolFailureCode("list_issues", result.error), context.clock) };
  const availableIssues = result.data.items.map((item) => bookingIssueOptionSchema.parse(item)).slice(0, context.config.maxIssues);
  let next = materialChange(parsed, context.clock, { issues: { ...parsed.issues, availableIssues } });
  next = selectIssuesFromLatest(next, context.latestTurn, context.clock);
  return { workflow: next };
}

async function calculateEstimateNode(state, context) {
  const parsed = assertBookingWorkflowState(state.workflow);
  const { selectedDevice } = parsed.device;
  if (!selectedDevice || parsed.issues.selectedIssueIds.length === 0 || !parsed.service.mode) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_ESTIMATE_INPUT_INCOMPLETE", context.clock) };
  }
  const input = {
    deviceId: selectedDevice.deviceId,
    issueIds: [...parsed.issues.selectedIssueIds],
    serviceMode: parsed.service.mode,
  };
  const result = await invokeTool({ gateway: context.gateway, tool: "calculate_estimate", input, state: parsed });
  if (!result.ok) return { workflow: withSafeFailure(parsed, toolFailureCode("calculate_estimate", result.error), context.clock) };
  return { workflow: materialChange(parsed, context.clock, {
    estimate: {
      authoritativeResult: result.data.estimate,
      retrievedAt: safeNow(context.clock),
      inputFingerprint: stableBookingFingerprint(input),
      source: "tool_result",
    },
    ...clearReview(parsed),
  }) };
}

async function validateServiceAreaNode(state, context) {
  const parsed = assertBookingWorkflowState(state.workflow);
  if (!parsed.service.mode || parsed.service.mode === "post" || !parsed.service.postcode) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_SERVICE_AREA_INPUT_INCOMPLETE", context.clock) };
  }
  const result = await invokeTool({ gateway: context.gateway, tool: "validate_service_area", input: { postcode: parsed.service.postcode, serviceMode: parsed.service.mode }, state: parsed });
  if (!result.ok) return { workflow: withSafeFailure(parsed, toolFailureCode("validate_service_area", result.error), context.clock) };
  const area = bookingServiceAreaProjectionSchema.parse(result.data);
  return { workflow: materialChange(parsed, context.clock, {
    service: { ...parsed.service, serviceArea: area, serviceAreaSource: createBookingSource("tool_result", parsed.lastAppliedTurnId, context.clock) },
    ...clearReview(parsed),
  }) };
}

function buildCreateBookingInput(state) {
  const customer = { name: state.contact.name, phone: state.contact.phone, ...(state.contact.email ? { email: state.contact.email } : {}) };
  const input = {
    customer,
    deviceId: state.device.selectedDevice.deviceId,
    issueIds: [...state.issues.selectedIssueIds],
    serviceMethod: state.service.mode,
    ...(state.service.postcode ? { postcode: state.service.postcode } : {}),
    ...((state.schedule.requestedDate || state.schedule.requestedWindow) ? {
      appointment: {
        ...(state.schedule.requestedDate ? { date: state.schedule.requestedDate } : {}),
        ...(state.schedule.requestedWindow ? { slot: state.schedule.requestedWindow } : {}),
      },
    } : {}),
  };
  return createBookingRequestSchema.parse(input);
}

function hasCurrentEstimate(state) {
  if (!state.estimate || !state.device.selectedDevice || !state.service.mode || state.issues.selectedIssueIds.length === 0) return false;
  return state.estimate.inputFingerprint === stableBookingFingerprint({
    deviceId: state.device.selectedDevice.deviceId,
    issueIds: [...state.issues.selectedIssueIds],
    serviceMode: state.service.mode,
  });
}

function hasEligibleServiceArea(state) {
  if (!state.service.serviceArea || !state.service.serviceArea.eligible) return false;
  return state.service.serviceArea.serviceMode === state.service.mode;
}

async function createBookingNode(state, context) {
  const parsed = assertBookingWorkflowState(state.workflow);
  if (context.bookingDraftStatus && context.bookingDraftStatus !== "active") {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_DRAFT_LIFECYCLE_BLOCKED", context.clock) };
  }
  const marker = parsed.confirmation.trusted;
  if (parsed.status !== "creating_booking" || !marker || !parsed.review || marker.reviewVersion !== parsed.review.reviewVersion || parsed.review.reviewVersion !== parsed.version || marker.workflowId !== parsed.workflowId) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_CONFIRMATION_REQUIRED", context.clock) };
  }
  if (!parsed.device.selectedDevice || parsed.issues.selectedIssueIds.length === 0 || !parsed.service.mode || !parsed.contact.name || !parsed.contact.phone) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_CREATE_INPUT_INVALID", context.clock) };
  }
  if (!hasCurrentEstimate(parsed)) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_ESTIMATE_STALE", context.clock) };
  }
  if (!hasEligibleServiceArea(parsed)) {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_SERVICE_AREA_UNAVAILABLE", context.clock) };
  }
  let input;
  try {
    input = buildCreateBookingInput(parsed);
  } catch {
    return { workflow: withSafeFailure(parsed, "BOOKING_FLOW_CREATE_INPUT_INVALID", context.clock) };
  }
  const result = await invokeTool({ gateway: context.gateway, tool: "create_booking", input, state: parsed });
  if (!result.ok) {
    return { workflow: withSafeFailure(parsed, toolFailureCode("create_booking", result.error), context.clock) };
  }
  return { workflow: nonMaterialChange(parsed, context.clock, {
    bookingResult: result.data,
    status: "completed",
    nextAction: "BOOKING_CREATED",
    nextStep: "WAIT",
    safeErrorCode: null,
  }) };
}

function determineNextRequirement(state, context) {
  let next = assertBookingWorkflowState(state.workflow);
  if (next.status === "completed") return { workflow: withDirective(next, context.clock, { nextAction: next.nextAction === "BOOKING_CREATED" ? "BOOKING_CREATED" : "BOOKING_ALREADY_CREATED", nextStep: "WAIT" }) };
  if (next.status === "cancelled") return { workflow: withDirective(next, context.clock, { nextAction: "BOOKING_CANCELLED", nextStep: "WAIT" }) };
  if (next.status === "failed" && next.safeErrorCode) return { workflow: next };

  if (next.confirmation.trusted && next.review && next.confirmation.reviewVersion === next.review.reviewVersion) {
    next = withDirective(next, context.clock, { status: "creating_booking", nextAction: "ASK_CONFIRMATION", nextStep: "CREATE_BOOKING" });
    return { workflow: next };
  }
  if (next.status === "awaiting_confirmation" && next.review) {
    return { workflow: withDirective(next, context.clock, { nextAction: "ASK_CONFIRMATION", nextStep: "WAIT" }) };
  }

  const missing = missingFieldsFor(next);
  if (!next.device.selectedDevice) {
    if (next.device.candidateDevices.length > 1) return { workflow: withDirective(next, context.clock, { status: "awaiting_clarification", missingFields: missing, nextAction: "ASK_DEVICE_DISAMBIGUATION", nextStep: "WAIT" }) };
    if (next.device.query) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_DEVICE", nextStep: "RESOLVE_DEVICE" }) };
    return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_DEVICE", nextStep: "WAIT" }) };
  }
  if (next.issues.availableIssues.length === 0) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_ISSUE", nextStep: "LOAD_ISSUES" }) };
  if (next.issues.selectedIssueIds.length === 0) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_ISSUE", nextStep: "WAIT" }) };
  if (!next.service.mode) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_SERVICE_MODE", nextStep: "WAIT" }) };
  if (!next.estimate) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "SHOW_ESTIMATE", nextStep: "CALCULATE_ESTIMATE" }) };
  if (next.service.mode !== "post") {
    if (!next.service.postcode) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_POSTCODE", nextStep: "WAIT" }) };
    if (!next.service.serviceArea) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: missing, nextAction: "ASK_POSTCODE", nextStep: "VALIDATE_SERVICE_AREA" }) };
    if (!next.service.serviceArea.eligible) return { workflow: withDirective(next, context.clock, { status: "awaiting_clarification", missingFields: missing, nextAction: "SERVICE_AREA_UNAVAILABLE", nextStep: "WAIT" }) };
  } else if (!next.service.serviceArea) {
    next = nonMaterialChange(next, context.clock, {
      service: {
        ...next.service,
        serviceArea: { eligible: true, serviceMode: "post", reasonCode: "ELIGIBLE", coverageAreaLabel: "Nationwide postal service" },
        serviceAreaSource: createBookingSource("system_default", undefined, context.clock),
      },
    });
  }
  const afterAreaMissing = missingFieldsFor(next);
  if (!next.contact.name) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: afterAreaMissing, nextAction: "ASK_CUSTOMER_NAME", nextStep: "WAIT" }) };
  if (!next.contact.phone) return { workflow: withDirective(next, context.clock, { status: "collecting", missingFields: afterAreaMissing, nextAction: "ASK_PHONE", nextStep: "WAIT" }) };
  if (!next.review) {
    const review = buildBookingReview(next);
    return { workflow: withDirective(next, context.clock, {
      status: "awaiting_confirmation",
      missingFields: [],
      review,
      confirmation: { reviewVersion: review.reviewVersion, requestedAt: safeNow(context.clock), trusted: null },
      nextAction: "SHOW_BOOKING_REVIEW",
      nextStep: "WAIT",
      safeErrorCode: null,
    }) };
  }
  return { workflow: withDirective(next, context.clock, { status: "awaiting_confirmation", missingFields: [], nextAction: "ASK_CONFIRMATION", nextStep: "WAIT" }) };
}

function routeNext(state) {
  switch (state.workflow.nextStep) {
    case "RESOLVE_DEVICE": return "resolve_device";
    case "LOAD_ISSUES": return "load_issues";
    case "CALCULATE_ESTIMATE": return "calculate_estimate";
    case "VALIDATE_SERVICE_AREA": return "validate_service_area";
    case "CREATE_BOOKING": return "create_booking";
    default: return END;
  }
}

export function createBookingConversationGraph({ gateway, checkpointer = false, config, clock = () => new Date(), bookingDraftStatus = null } = {}) {
  if (!config?.enabled) throw new BookingFlowError("BOOKING_FLOW_DISABLED", "The booking conversation flow is disabled.", { category: "unsupported" });
  if (!gateway || gateway.enabled === false || typeof gateway.invoke !== "function") throw new BookingFlowError("BOOKING_FLOW_GATEWAY_REQUIRED", "The enabled booking flow requires the Tool Gateway.", { category: "dependency" });
  const context = { gateway, config, clock, bookingDraftStatus: bookingDraftStatus === null ? null : validateBookingDraftLifecycleStatus(bookingDraftStatus) };
  const graph = new StateGraph(BOOKING_GRAPH_STATE)
    .addNode("load_or_create_booking_state", async (state) => {
      const entry = state.entry || {};
      if (state.workflow) {
        const existing = assertBookingWorkflowState(state.workflow);
        if (entry.conversationId && existing.conversationId !== entry.conversationId) throw new BookingFlowError("BOOKING_FLOW_CONVERSATION_MISMATCH", "The booking workflow conversation does not match the turn.", { category: "authorization" });
        return { workflow: existing };
      }
      if (!entry.conversationId) throw new BookingFlowError("BOOKING_FLOW_CHECKPOINT_MISSING", "No booking workflow checkpoint exists for this conversation.", { category: "not_found" });
      return { workflow: createInitialBookingWorkflowState({ conversationId: entry.conversationId, flowVersion: config.flowVersion, clock }) };
    })
    .addNode("apply_latest_normalized_turn", async (state) => {
      if (!state.latestTurn) throw new BookingFlowError("BOOKING_FLOW_TURN_REQUIRED", "A normalized turn is required.", { category: "validation" });
    const input = inputFromTurn(state.latestTurn);
      if (input.conversationId && input.conversationId !== state.workflow.conversationId) throw new BookingFlowError("BOOKING_FLOW_CONVERSATION_MISMATCH", "The booking workflow conversation does not match the turn.", { category: "authorization" });
      return { workflow: applyTurnToState(state.workflow, input, config, clock) };
    })
    .addNode("determine_next_requirement", async (state) => determineNextRequirement(state, context))
    .addNode("resolve_device", async (state) => resolveDeviceNode(state, { ...context, latestTurn: state.latestTurn }))
    .addNode("load_issues", async (state) => loadIssuesNode(state, { ...context, latestTurn: state.latestTurn }))
    .addNode("calculate_estimate", async (state) => calculateEstimateNode(state, context))
    .addNode("validate_service_area", async (state) => validateServiceAreaNode(state, context))
    .addNode("create_booking", async (state) => createBookingNode(state, context))
    .addEdge(START, "load_or_create_booking_state")
    .addEdge("load_or_create_booking_state", "apply_latest_normalized_turn")
    .addEdge("apply_latest_normalized_turn", "determine_next_requirement")
    .addConditionalEdges("determine_next_requirement", routeNext)
    .addEdge("resolve_device", "determine_next_requirement")
    .addEdge("load_issues", "determine_next_requirement")
    .addEdge("calculate_estimate", "determine_next_requirement")
    .addEdge("validate_service_area", "determine_next_requirement")
    .addEdge("create_booking", "determine_next_requirement")
    .compile({ checkpointer: fixedNamespaceCheckpointer(checkpointer, BOOKING_CHECKPOINT_NAMESPACE) });
  return createSafeGraphExport(graph);
}

function checkpointConfig(conversationId) {
  return { configurable: { thread_id: deriveThreadId(conversationId), checkpoint_ns: "" } };
}

function fixedNamespaceCheckpointer(checkpointer, namespace) {
  if (!checkpointer || checkpointer === false || checkpointer === true) return checkpointer;
  return {
    serde: checkpointer.serde,
    getNextVersion: checkpointer.getNextVersion?.bind(checkpointer),
    getTuple(config) {
      return checkpointer.getTuple({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } });
    },
    list(config, options) {
      return checkpointer.list({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, options);
    },
    put(config, checkpoint, metadata, newVersions) {
      return checkpointer.put({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, checkpoint, metadata, newVersions);
    },
    putWrites(config, writes, taskId) {
      return checkpointer.putWrites({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, writes, taskId);
    },
  };
}

function safeOutput(state) {
  const parsed = assertBookingWorkflowState(state);
  return Object.freeze({
    ok: !["failed"].includes(parsed.status),
    state: parsed,
    directive: buildBookingDirective(parsed),
  });
}

/** Deterministic domain executor for the BookAi Agents SDK orchestrator.
 * Reuses the exact legacy transition functions without invoking LangGraph. */
export async function advanceBookingWorkflow({ normalizedTurn, previousState = null, workflowId, gateway, config, clock = () => new Date(), bookingDraftStatus = null } = {}) {
  if (!config?.enabled || typeof gateway?.invoke !== "function") throw new BookingFlowError("BOOKING_FLOW_DISABLED", "The booking flow is unavailable.");
  const turn = normalizedTurnSchema.parse(normalizedTurn);
  let workflow = previousState ? assertBookingWorkflowState(previousState)
    : createInitialBookingWorkflowState({ conversationId: turn.conversationId, workflowId: workflowId || turn.id, flowVersion: config.flowVersion, clock });
  if (workflow.conversationId !== turn.conversationId) throw new BookingFlowError("BOOKING_FLOW_CONVERSATION_MISMATCH", "The booking workflow does not match this conversation.");
  const context = { gateway, config, clock, bookingDraftStatus: bookingDraftStatus === null ? null : validateBookingDraftLifecycleStatus(bookingDraftStatus), latestTurn: turn };
  workflow = applyTurnToState(workflow, inputFromTurn(turn), config, clock);
  const steps = Object.freeze({
    RESOLVE_DEVICE: resolveDeviceNode, LOAD_ISSUES: loadIssuesNode, CALCULATE_ESTIMATE: calculateEstimateNode,
    VALIDATE_SERVICE_AREA: validateServiceAreaNode, CREATE_BOOKING: createBookingNode,
  });
  for (let index = 0; index < 12; index++) {
    workflow = determineNextRequirement({ workflow, latestTurn: turn }, context).workflow;
    if (workflow.nextStep === "WAIT") return safeOutput(workflow);
    const step = steps[workflow.nextStep];
    if (typeof step !== "function") break;
    workflow = (await step({ workflow, latestTurn: turn }, context)).workflow;
  }
  return safeOutput(withSafeFailure(workflow, "BOOKING_FLOW_STEP_LIMIT", clock));
}

export function createBookingConversationFlow({ gateway, checkpointer = false, config, clock = () => new Date(), bookingDraftStatus = null } = {}) {
  const flowConfig = config || { enabled: false };
  const graph = createBookingConversationGraph({ gateway, checkpointer, config: flowConfig, clock, bookingDraftStatus });
  const localStates = new Map();
  const persistent = Boolean(checkpointer && checkpointer !== false && checkpointer !== true);

  async function run(input, conversationId, initial = false) {
    const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
    const threadConfig = checkpointConfig(normalizedConversationId);
    const payload = {
      latestTurn: input,
      entry: { conversationId: normalizedConversationId, mode: initial ? "start" : "resume" },
    };
    if (initial) {
      const existing = persistent
        ? (await graph.getState(threadConfig))?.values?.workflow
        : localStates.get(normalizedConversationId);
      payload.workflow = existing || createInitialBookingWorkflowState({ conversationId: normalizedConversationId, flowVersion: flowConfig.flowVersion || BOOKING_FLOW_VERSION, clock });
    } else if (!persistent && localStates.has(normalizedConversationId)) {
      payload.workflow = localStates.get(normalizedConversationId);
    }
    const output = await invokeGraphSafely(graph, payload, threadConfig);
    const result = safeOutput(output.workflow);
    localStates.set(normalizedConversationId, result.state);
    return result;
  }

  return Object.freeze({
    graph,
    config: flowConfig,
    checkpointNamespace: BOOKING_CHECKPOINT_NAMESPACE,
    async start({ normalizedTurn, intentClassification, explicitBookingInvocation = false } = {}) {
      const parsedTurn = normalizedTurnSchema.parse(normalizedTurn);
      const classification = intentClassifierResultSchema.safeParse(intentClassification);
      if (!explicitBookingInvocation && (!classification.success || classification.data.intent !== "booking" || classification.data.requiresClarification)) {
        throw new BookingFlowError("BOOKING_FLOW_INTENT_REQUIRED", "A trusted booking intent or explicit internal booking invocation is required.", { category: "authorization" });
      }
      return run(parsedTurn, parsedTurn.conversationId, true);
    },
    async resume({ normalizedTurn } = {}) {
      const parsedTurn = normalizedTurnSchema.parse(normalizedTurn);
      return run(parsedTurn, parsedTurn.conversationId, false);
    },
    async getState({ conversationId } = {}) {
      const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
      if (!persistent) return localStates.get(normalizedConversationId) ? safeOutput(localStates.get(normalizedConversationId)) : null;
      const snapshot = await graph.getState(checkpointConfig(normalizedConversationId));
      return snapshot?.values?.workflow ? safeOutput(snapshot.values.workflow) : null;
    },
  });
}

export const bookingGraphMetadata = Object.freeze({
  name: "ifixnow_booking_conversation",
  version: BOOKING_FLOW_VERSION,
  checkpointNamespace: BOOKING_CHECKPOINT_NAMESPACE,
  deterministic: true,
  modelProvider: "not_applicable",
});
