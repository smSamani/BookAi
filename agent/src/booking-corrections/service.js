import { createHash } from "node:crypto";
import {
  emailSchema,
  phoneSchema,
  postcodeSchema,
  publicSafeText,
  serviceMethodSchema,
} from "../../../shared/contracts/common.js";
import {
  BOOKING_CORRECTION_FIELDS,
  BOOKING_CORRECTION_STATE_VERSION,
  BOOKING_CORRECTION_VERSION,
  BOOKING_INVALIDATION_MATRIX_VERSION,
  applyBookingCorrectionCommandSchema,
  bookingCorrectionResultSchema,
  correctionItemFromStructuredExtraction,
  getBookingInvalidationTargets,
  normalizeBookingCorrectionItems,
} from "../../../shared/contracts/bookingCorrection.js";
import { REQUIRED_FIELD_NAMES } from "../../../shared/contracts/requiredField.js";
import { validateStructuredBookingExtractionResult } from "../../../shared/contracts/structuredExtraction.js";
import { buildBookingDraftState, validateBookingDraftRecord } from "../../../shared/contracts/bookingDraft.js";
import { evaluateRequiredFields } from "../required-fields/engine.js";
import { projectBookingStateToRequiredFieldContext } from "../required-fields/adapter.js";
import {
  appendBookingTurn,
  advanceBookingVersion,
  assertBookingWorkflowState,
  createBookingSource,
  touchBookingState,
} from "../booking/state.js";
import { BookingCorrectionError, safeBookingCorrectionError } from "./errors.js";

const CORRECTION_OPERATION_MAP = Object.freeze({
  device: ["replace", "clear"],
  issues: ["replace", "clear", "add", "remove"],
  service_mode: ["replace", "clear"],
  postcode: ["replace", "clear"],
  customer_name: ["replace", "clear"],
  phone: ["replace", "clear"],
  email: ["replace", "clear"],
  address: ["replace", "clear"],
  requested_date: ["replace", "clear"],
  requested_window: ["replace", "clear"],
});

function fail(code, message, options) {
  throw new BookingCorrectionError(code, message, options);
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function fingerprint(value) {
  return createHash("sha256").update(stableStringify(value), "utf8").digest("hex");
}

function nowDate(now) {
  const value = new Date(now);
  if (!Number.isFinite(value.getTime())) fail("BOOKING_CORRECTION_INVALID", "The correction timestamp is invalid.");
  return value;
}

function normalizeText(value, field, maximum = 320) {
  try {
    return publicSafeText.min(1).max(maximum).parse(value).normalize("NFKC").replace(/\s+/gu, " ").trim();
  } catch (cause) {
    fail("BOOKING_CORRECTION_INVALID", `The ${field} correction candidate is invalid.`, { cause });
  }
}

function candidateText(candidate, field) {
  const value = candidate?.text ?? candidate?.label;
  if (typeof value !== "string") fail("BOOKING_CORRECTION_INVALID", `The ${field} correction candidate is invalid.`);
  return value;
}

function normalizeCandidate(field, operation, candidate) {
  if (operation === "clear") return null;
  if (!candidate || typeof candidate !== "object") fail("BOOKING_CORRECTION_INVALID", `The ${field} correction candidate is missing.`);

  try {
    if (field === "device") return { query: normalizeText(candidate.query || candidateText(candidate, field), field, 120) };
    if (field === "issues") return { label: normalizeText(candidate.label || candidateText(candidate, field), field, 200) };
    if (field === "service_mode") return { mode: serviceMethodSchema.parse(String(candidate.text || candidate.label || "").trim().toLowerCase()) };
    if (field === "postcode") {
      const postcode = String(candidate.postcode || candidate.text || "").trim().toUpperCase();
      if (!postcode) fail("BOOKING_CORRECTION_INVALID", "The postcode correction candidate is empty.");
      return { postcode: postcodeSchema.parse(postcode) };
    }
    if (field === "customer_name") return { text: normalizeText(candidateText(candidate, field), field, 200) };
    if (field === "phone") {
      const value = phoneSchema.parse(candidateText(candidate, field));
      return { text: value.replace(/[().\s-]+/gu, "") };
    }
    if (field === "email") return { text: emailSchema.parse(candidateText(candidate, field)).toLowerCase() };
    if (field === "address") {
      const address = Object.fromEntries(Object.entries(candidate).filter(([key]) => ["line1", "line2", "city", "postcode", "country"].includes(key)));
      if (!Object.values(address).some((value) => value)) fail("BOOKING_CORRECTION_INVALID", "The address correction candidate is empty.");
      return Object.fromEntries(Object.entries(address).map(([key, value]) => [key, normalizeText(value, "address", key === "country" ? 160 : 320)]));
    }
    if (field === "requested_date") {
      if (typeof candidate.requestedDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.requestedDate)) fail("BOOKING_CORRECTION_INVALID", "The requested date correction candidate is invalid.");
      const date = new Date(`${candidate.requestedDate}T00:00:00.000Z`);
      if (date.toISOString().slice(0, 10) !== candidate.requestedDate) fail("BOOKING_CORRECTION_INVALID", "The requested date correction candidate is invalid.");
      return { requestedDate: candidate.requestedDate };
    }
    if (field === "requested_window") {
      const value = candidate.requestedWindow || candidate.text;
      return { requestedWindow: normalizeText(value, field, 120) };
    }
  } catch (cause) {
    if (cause instanceof BookingCorrectionError) throw cause;
    fail("BOOKING_CORRECTION_INVALID", `The ${field} correction candidate is invalid.`, { cause });
  }
  fail("BOOKING_CORRECTION_FIELD_UNSUPPORTED", "The correction field is unsupported.");
}

function canonicalizeItem(item) {
  const operations = CORRECTION_OPERATION_MAP[item.field];
  if (!operations || !operations.includes(item.operation)) {
    fail("BOOKING_CORRECTION_OPERATION_UNSUPPORTED", "The correction operation is unsupported for this field.");
  }
  return {
    field: item.field,
    operation: item.operation,
    candidate: normalizeCandidate(item.field, item.operation, item.candidate),
  };
}

function stableIssueLabel(value) {
  return String(value).normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("en-US");
}

function issueIdForLabel(state, label) {
  const normalized = stableIssueLabel(label);
  return state.issues.availableIssues.find((item) => stableIssueLabel(item.displayName) === normalized)?.issueId || null;
}

function sourceFor(turnId, at) {
  return createBookingSource("customer_explicit", turnId, () => at);
}

function resetConfirmation() {
  return { reviewVersion: null, requestedAt: null, trusted: null };
}

function applyItem(state, item, turnId, at, { addressCandidate = null } = {}) {
  const source = sourceFor(turnId, at);
  if (item.field === "address") {
    // P5-T04 has no authoritative address slot. Keep only a bounded draft candidate.
    return {
      state,
      addressCandidate: item.candidate,
      changed: stableStringify(addressCandidate) !== stableStringify(item.candidate),
    };
  }

  if (item.field === "device") {
    const nextQuery = item.candidate?.query ?? null;
    if (state.device.query === nextQuery && !state.device.selectedDevice && state.device.candidateDevices.length === 0) return { state, changed: false };
    return {
      changed: true,
      state: {
        ...state,
        device: { query: nextQuery, querySource: nextQuery ? source : null, selectedDevice: null, selectedDeviceSource: null, candidateDevices: [], confirmed: false },
        issues: { ...state.issues, selectedIssueIds: [], selectedIssueSource: null, availableIssues: [], confirmed: false },
      },
    };
  }

  if (item.field === "issues") {
    if (item.operation === "clear") {
      if (state.issues.selectedIssueIds.length === 0 && !state.issues.confirmed) return { state, changed: false };
      return { changed: true, state: { ...state, issues: { ...state.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false } } };
    }
    const issueId = issueIdForLabel(state, item.candidate.label);
    if (item.operation === "remove") {
      if (!issueId || !state.issues.selectedIssueIds.includes(issueId)) return { state, changed: false };
      const selectedIssueIds = state.issues.selectedIssueIds.filter((value) => value !== issueId);
      return { changed: true, state: { ...state, issues: { ...state.issues, selectedIssueIds, selectedIssueSource: selectedIssueIds.length ? source : null, confirmed: selectedIssueIds.length > 0 } } };
    }
    if (!issueId) {
      if (state.issues.selectedIssueIds.length === 0) return { state, changed: false };
      return { changed: true, state: { ...state, issues: { ...state.issues, selectedIssueIds: [], selectedIssueSource: null, confirmed: false } } };
    }
    if (item.operation === "add" && state.issues.selectedIssueIds.includes(issueId)) return { state, changed: false };
    const selectedIssueIds = item.operation === "add"
      ? [...new Set([...state.issues.selectedIssueIds, issueId])]
      : [issueId];
    if (stableStringify(selectedIssueIds) === stableStringify(state.issues.selectedIssueIds)) return { state, changed: false };
    return { changed: true, state: { ...state, issues: { ...state.issues, selectedIssueIds, selectedIssueSource: source, confirmed: true } } };
  }

  if (item.field === "service_mode") {
    const mode = item.candidate?.mode ?? null;
    if (state.service.mode === mode) return { state, changed: false };
    return { changed: true, state: { ...state, service: { ...state.service, mode, modeSource: mode ? source : null, serviceArea: null, serviceAreaSource: null } } };
  }

  const fieldMap = {
    postcode: ["service", "postcode", "postcodeSource"],
    customer_name: ["contact", "name", "nameSource"],
    phone: ["contact", "phone", "phoneSource"],
    email: ["contact", "email", "emailSource"],
    requested_date: ["schedule", "requestedDate", "requestedDateSource"],
    requested_window: ["schedule", "requestedWindow", "requestedWindowSource"],
  };
  const mapping = fieldMap[item.field];
  const [container, property, sourceProperty] = mapping;
  const valueKey = item.field === "postcode" ? "postcode" : item.field === "customer_name" || item.field === "phone" || item.field === "email" ? "text" : item.field === "requested_date" ? "requestedDate" : "requestedWindow";
  const nextValue = item.candidate?.[valueKey] ?? null;
  const currentValue = state[container][property];
  if (currentValue === nextValue) return { state, changed: false };
  return {
    changed: true,
    state: {
      ...state,
      [container]: {
        ...state[container],
        [property]: nextValue,
        [sourceProperty]: nextValue === null ? null : source,
        ...(item.field === "postcode" ? { serviceArea: null, serviceAreaSource: null } : {}),
      },
    },
  };
}

function correctionFingerprint(items) {
  return fingerprint(items.map((item) => ({ field: item.field, operation: item.operation, candidate: item.candidate })));
}

function assertNoConflictingItems(items) {
  const byField = new Map();
  for (const item of items) {
    const previous = byField.get(item.field) || [];
    previous.push(item);
    byField.set(item.field, previous);
  }
  for (const [field, values] of byField) {
    if (values.length < 2) continue;
    if (field !== "issues" || values.some((item) => ["replace", "clear"].includes(item.operation))) {
      fail("BOOKING_CORRECTION_CONFLICT", "The correction set contains incompatible changes to one field.");
    }
  }
}

function evaluationFor(state, changedFields) {
  const requiredFields = changedFields.filter((field) => REQUIRED_FIELD_NAMES.includes(field));
  const context = projectBookingStateToRequiredFieldContext(state, { changedFields: requiredFields });
  return evaluateRequiredFields(context);
}

function actionDirective(evaluation) {
  const directives = {
    resolve_device: { action: "ASK_DEVICE", step: "RESOLVE_DEVICE" },
    load_issues: { action: "ASK_ISSUE", step: "LOAD_ISSUES" },
    calculate_estimate: { action: "SHOW_ESTIMATE", step: "CALCULATE_ESTIMATE" },
    validate_service_area: { action: "ASK_POSTCODE", step: "VALIDATE_SERVICE_AREA" },
    build_review: { action: "SHOW_BOOKING_REVIEW", step: "WAIT" },
    await_confirmation: { action: "ASK_CONFIRMATION", step: "WAIT" },
    ready_for_booking_creation: { action: "ASK_CONFIRMATION", step: "WAIT" },
    none: { action: "WAIT", step: "WAIT" },
  };
  return directives[evaluation.nextSystemAction] || directives.none;
}

function withEvaluationDirective(state, evaluation, at) {
  const directive = actionDirective(evaluation);
  return touchBookingState(state, {
    status: evaluation.nextSystemAction === "await_confirmation" ? "awaiting_confirmation" : "collecting",
    missingFields: evaluation.missingFields,
    nextAction: directive.action,
    nextStep: directive.step,
    safeErrorCode: null,
    bookingResult: null,
    updatedAt: at.toISOString(),
  });
}

function resultFor({ draft, previousDraftVersion, changed, duplicate, changedFields, invalidatedFields, evaluation }) {
  const staleFields = draft.correctionState?.staleFields || [];
  return bookingCorrectionResultSchema.parse({
    correctionVersion: BOOKING_CORRECTION_VERSION,
    invalidationMatrixVersion: BOOKING_INVALIDATION_MATRIX_VERSION,
    changed,
    duplicate,
    draftVersion: draft.draftVersion,
    previousDraftVersion,
    changedFields,
    invalidatedFields,
    staleFields,
    nextCustomerField: evaluation.nextCustomerField,
    nextSystemAction: evaluation.nextSystemAction,
    requiredFieldEvaluation: evaluation,
    draft,
  });
}

function mapDraftError(error) {
  const mapped = {
    BOOKING_DRAFT_NOT_FOUND: ["BOOKING_CORRECTION_DRAFT_NOT_FOUND", "The booking draft was not found."],
    BOOKING_DRAFT_EXPIRED: ["BOOKING_CORRECTION_DRAFT_EXPIRED", "The booking draft has expired."],
    BOOKING_DRAFT_PAUSED: ["BOOKING_CORRECTION_DRAFT_PAUSED", "The booking draft is paused."],
    BOOKING_DRAFT_TERMINAL: ["BOOKING_CORRECTION_DRAFT_TERMINAL", "The booking draft is terminal."],
    BOOKING_DRAFT_VERSION_CONFLICT: ["BOOKING_CORRECTION_VERSION_CONFLICT", "The booking draft version is stale."],
    BOOKING_DRAFT_OWNERSHIP_MISMATCH: ["BOOKING_CORRECTION_DRAFT_NOT_FOUND", "The booking draft was not found."],
  }[error?.code];
  return mapped ? new BookingCorrectionError(mapped[0], mapped[1], { retryable: error.retryable, category: error.category, cause: error }) : safeBookingCorrectionError(error);
}

export function createBookingCorrectionService({ draftService, clock = () => new Date(), logger } = {}) {
  if (!draftService || typeof draftService.getDraft !== "function" || typeof draftService.updateDraft !== "function") {
    throw new TypeError("A booking draft service is required.");
  }

  async function evaluateCurrent(draft, changedFields = []) {
    return evaluationFor(assertBookingWorkflowState(draft.workflowState), changedFields);
  }

  async function applyCorrection(rawCommand) {
    let command;
    try {
      command = applyBookingCorrectionCommandSchema.parse(rawCommand);
    } catch (cause) {
      throw new BookingCorrectionError("BOOKING_CORRECTION_INVALID", "The correction command is invalid.", { cause });
    }
    const items = normalizeBookingCorrectionItems(command).map(canonicalizeItem);
    assertNoConflictingItems(items);
    const correctionHash = correctionFingerprint(items);
    const at = nowDate(command.now);
    let draft;
    try {
      draft = await draftService.getDraft({ draftId: command.draftId, conversationId: command.conversationId });
    } catch (cause) {
      throw mapDraftError(cause);
    }
    if (!draft) throw new BookingCorrectionError("BOOKING_CORRECTION_DRAFT_NOT_FOUND", "The booking draft was not found.", { category: "not_found" });
    validateBookingDraftRecord(draft);

    const correctionState = draft.correctionState;
    if (draft.status === "expired") throw new BookingCorrectionError("BOOKING_CORRECTION_DRAFT_EXPIRED", "The booking draft has expired.");
    if (draft.status === "paused") throw new BookingCorrectionError("BOOKING_CORRECTION_DRAFT_PAUSED", "The booking draft is paused.");
    if (["completed", "cancelled"].includes(draft.status)) throw new BookingCorrectionError("BOOKING_CORRECTION_DRAFT_TERMINAL", "The booking draft is terminal.");
    if (new Date(draft.expiresAt).getTime() <= at.getTime()) {
      throw new BookingCorrectionError("BOOKING_CORRECTION_DRAFT_EXPIRED", "The booking draft has expired.");
    }
    const duplicate = correctionState.applied.some((item) => item.normalizedTurnId === command.normalizedTurnId || item.fingerprint === correctionHash);
    if (duplicate) {
      const evaluation = await evaluateCurrent(draft);
      return resultFor({ draft, previousDraftVersion: draft.draftVersion, changed: false, duplicate: true, changedFields: [], invalidatedFields: [], evaluation });
    }
    if (draft.draftVersion !== command.expectedDraftVersion) throw new BookingCorrectionError("BOOKING_CORRECTION_VERSION_CONFLICT", "The booking draft version is stale.", { retryable: true, category: "conflict" });

    let nextWorkflow = assertBookingWorkflowState(draft.workflowState);
    let addressCandidate = correctionState.addressCandidate || null;
    const changedFields = [];
    for (const item of items) {
      const applied = applyItem(nextWorkflow, item, command.normalizedTurnId, at, { addressCandidate });
      nextWorkflow = applied.state;
      if (item.field === "address") addressCandidate = applied.addressCandidate;
      if (applied.changed && !changedFields.includes(item.field)) changedFields.push(item.field);
    }
    if (changedFields.length === 0) {
      const evaluation = await evaluateCurrent(draft);
      return resultFor({ draft, previousDraftVersion: draft.draftVersion, changed: false, duplicate: false, changedFields: [], invalidatedFields: [], evaluation });
    }

    const invalidatedFields = getBookingInvalidationTargets(changedFields);
    const invalidated = new Set(invalidatedFields);
    nextWorkflow = {
      ...nextWorkflow,
      ...(invalidated.has("estimate") ? { estimate: null } : {}),
      ...(invalidated.has("service_area") ? { service: { ...nextWorkflow.service, serviceArea: null, serviceAreaSource: null } } : {}),
      ...(invalidated.has("review") ? { review: null, confirmation: resetConfirmation() } : {}),
    };
    nextWorkflow = appendBookingTurn(nextWorkflow, command.normalizedTurnId, () => at, 64);
    const authoritativeChanged = changedFields.some((field) => field !== "address");
    nextWorkflow = authoritativeChanged
      ? advanceBookingVersion(nextWorkflow, () => at, { correctionCount: Math.min(32, nextWorkflow.correctionCount + 1) })
      : touchBookingState(nextWorkflow, () => at, { correctionCount: Math.min(32, nextWorkflow.correctionCount + 1) });
    const staleFields = [...new Set([...(correctionState.staleFields || []), ...invalidatedFields])];
    const nextCorrectionState = {
      version: BOOKING_CORRECTION_STATE_VERSION,
      addressCandidate,
      lastNormalizedTurnId: command.normalizedTurnId,
      lastFingerprint: correctionHash,
      applied: [...correctionState.applied, {
        normalizedTurnId: command.normalizedTurnId,
        fingerprint: correctionHash,
        appliedAt: at.toISOString(),
        changedFields,
        invalidatedFields,
      }].slice(-32),
      staleFields,
    };
    const evaluationBeforeDirective = evaluationFor(assertBookingWorkflowState(nextWorkflow), changedFields);
    nextWorkflow = withEvaluationDirective(nextWorkflow, evaluationBeforeDirective, at);
    const nextDraftState = buildBookingDraftState(nextWorkflow, { correctionState: nextCorrectionState });
    let updated;
    try {
      updated = await draftService.updateDraft({
        draftId: command.draftId,
        conversationId: command.conversationId,
        expectedDraftVersion: command.expectedDraftVersion,
        workflowState: nextWorkflow,
        draftState: nextDraftState,
        normalizedTurnId: command.normalizedTurnId,
        now: command.now,
        lastExtractionVersion: draft.lastExtractionVersion,
        requiredFieldEvaluationVersion: draft.requiredFieldEvaluationVersion,
      });
    } catch (cause) {
      throw mapDraftError(cause);
    }
    const persisted = validateBookingDraftRecord(updated.draft);
    if (updated.duplicate) {
      const evaluation = await evaluateCurrent(persisted, changedFields);
      return resultFor({
        draft: persisted,
        previousDraftVersion: persisted.draftVersion,
        changed: false,
        duplicate: true,
        changedFields: [],
        invalidatedFields: [],
        evaluation,
      });
    }
    const evaluation = await evaluateCurrent(persisted, changedFields);
    logger?.info?.("booking_correction_applied", {
      draftId: persisted.draftId,
      conversationId: persisted.conversationId,
      normalizedTurnId: command.normalizedTurnId,
      oldDraftVersion: draft.draftVersion,
      newDraftVersion: persisted.draftVersion,
      changedFields,
      invalidatedFields,
      estimateStale: invalidated.includes("estimate"),
      serviceAreaStale: invalidated.includes("service_area"),
      reviewInvalidated: invalidated.includes("review"),
      confirmationInvalidated: invalidated.includes("confirmation"),
      nextSystemAction: evaluation.nextSystemAction,
    });
    return resultFor({ draft: persisted, previousDraftVersion: draft.draftVersion, changed: true, duplicate: false, changedFields, invalidatedFields, evaluation });
  }

  async function applyStructuredExtractionCorrections({ extraction, conversationId, draftId, expectedDraftVersion, normalizedTurnId, now } = {}) {
    let parsed;
    try {
      parsed = validateStructuredBookingExtractionResult(extraction);
    } catch (cause) {
      throw new BookingCorrectionError("BOOKING_CORRECTION_INVALID", "The structured correction result is invalid.", { cause });
    }
    const items = parsed.corrections.map(correctionItemFromStructuredExtraction);
    if (!items.length) fail("BOOKING_CORRECTION_NO_CHANGE", "The extraction result contains no corrections.");
    const currentTime = now || new Date(typeof clock === "function" ? clock() : Date.now()).toISOString();
    return applyCorrection({ conversationId, draftId, expectedDraftVersion, normalizedTurnId: normalizedTurnId || parsed.sourceTurnId, corrections: items, now: currentTime });
  }

  return Object.freeze({ applyCorrection, applyStructuredExtractionCorrections, evaluateCurrent });
}

export { BOOKING_CORRECTION_FIELDS };
export { BookingCorrectionError };
