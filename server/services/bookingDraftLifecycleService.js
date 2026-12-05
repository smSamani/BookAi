import { randomUUID } from "node:crypto";
import {
  appendBookingDraftLifecycleEvent,
  bookingDraftLifecycleCommandSchema,
  bookingDraftLifecycleResultSchema,
  lifecycleTargetFor,
} from "../../shared/contracts/bookingDraftLifecycle.js";
import { bookingDraftLifecycleCommandFingerprint } from "./bookingDraftLifecycleFingerprint.js";
import { buildBookingDraftState, validateBookingDraftRecord, validateBookingDraftState } from "../../shared/contracts/bookingDraft.js";
import { bookingWorkflowStateSchema } from "../../shared/contracts/bookingConversation.js";
import { createInitialBookingWorkflowState } from "../../agent/src/booking/state.js";
import { projectBookingDraftToRequiredFieldContext } from "../../agent/src/required-fields/adapter.js";
import { evaluateRequiredFields } from "../../agent/src/required-fields/engine.js";

export const BOOKING_DRAFT_LIFECYCLE_ERROR_CODES = Object.freeze([
  "BOOKING_DRAFT_LIFECYCLE_INVALID",
  "BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID",
  "BOOKING_DRAFT_LIFECYCLE_NOT_FOUND",
  "BOOKING_DRAFT_LIFECYCLE_OWNERSHIP_MISMATCH",
  "BOOKING_DRAFT_LIFECYCLE_VERSION_CONFLICT",
  "BOOKING_DRAFT_LIFECYCLE_EXPIRED",
  "BOOKING_DRAFT_LIFECYCLE_TERMINAL",
  "BOOKING_DRAFT_LIFECYCLE_PERSISTENCE_FAILED",
]);

export class BookingDraftLifecycleError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, { cause });
    this.name = "BookingDraftLifecycleError";
    this.code = code;
    this.retryable = retryable;
  }
}

function fail(code, message, options) {
  return new BookingDraftLifecycleError(code, message, options);
}

function dateValue(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw fail("BOOKING_DRAFT_LIFECYCLE_INVALID", "The lifecycle timestamp is invalid.");
  return date;
}

function iso(value) {
  return dateValue(value).toISOString();
}

function errorFromDraft(cause) {
  const mapped = {
    BOOKING_DRAFT_NOT_FOUND: ["BOOKING_DRAFT_LIFECYCLE_NOT_FOUND", "The booking draft was not found."],
    BOOKING_DRAFT_OWNERSHIP_MISMATCH: ["BOOKING_DRAFT_LIFECYCLE_NOT_FOUND", "The booking draft was not found."],
    BOOKING_DRAFT_VERSION_CONFLICT: ["BOOKING_DRAFT_LIFECYCLE_VERSION_CONFLICT", "The booking draft was changed by another workflow."],
    BOOKING_DRAFT_EXPIRED: ["BOOKING_DRAFT_LIFECYCLE_EXPIRED", "The booking draft has expired."],
    BOOKING_DRAFT_TERMINAL: ["BOOKING_DRAFT_LIFECYCLE_TERMINAL", "The booking draft is terminal."],
    BOOKING_DRAFT_PAUSED: ["BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The booking draft is paused and requires an explicit lifecycle action."],
    BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID: ["BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The booking draft lifecycle transition is not allowed."],
  }[cause?.code];
  return mapped
    ? fail(mapped[0], mapped[1], { cause, retryable: cause.retryable })
    : cause instanceof BookingDraftLifecycleError
      ? cause
      : fail("BOOKING_DRAFT_LIFECYCLE_PERSISTENCE_FAILED", "The booking draft lifecycle operation failed.", { cause, retryable: true });
}

function workflowForCancel(workflowState) {
  return bookingWorkflowStateSchema.parse({
    ...workflowState,
    status: "cancelled",
    nextAction: "BOOKING_CANCELLED",
    nextStep: "WAIT",
    safeErrorCode: null,
  });
}

function stateForDraft(draft, workflowState, lifecycleState) {
  return validateBookingDraftState({
    workflowState,
    fieldState: draft.fieldState,
    authorityState: draft.authorityState,
    reviewState: draft.reviewState,
    confirmationState: draft.confirmationState,
    lifecycleState,
    correctionState: draft.correctionState,
  });
}

function eventState(draft, { commandFingerprint, normalizedTurnId, action, statusAfter, appliedAt, replacementDraftId = null }) {
  return appendBookingDraftLifecycleEvent(draft.lifecycleState, {
    commandFingerprint,
    normalizedTurnId,
    action,
    statusBefore: draft.status,
    statusAfter,
    appliedAt,
    replacementDraftId,
  });
}

function evaluationFor(draft) {
  return evaluateRequiredFields(projectBookingDraftToRequiredFieldContext(draft));
}

function resultFor({ action, changed, duplicate, previousDraftVersion, previousDraft, draft, evaluation }) {
  return Object.freeze(bookingDraftLifecycleResultSchema.parse({
    action,
    previousStatus: previousDraft.status,
    currentStatus: draft.status,
    previousDraftId: previousDraft.draftId,
    currentDraftId: draft.draftId,
    previousDraftVersion,
    currentDraftVersion: draft.draftVersion,
    changed,
    duplicate,
    createdNewDraft: changed && previousDraft.draftId !== draft.draftId,
    lifecycleStatus: draft.status,
    nextCustomerField: evaluation.nextCustomerField,
    nextSystemAction: evaluation.nextSystemAction,
    requiredFieldEvaluation: evaluation,
  }));
}

export function createBookingDraftLifecycleService({ draftService, logger } = {}) {
  if (!draftService || typeof draftService.getDraft !== "function" || typeof draftService.applyLifecycle !== "function" || typeof draftService.prepareDraftValues !== "function") {
    throw new TypeError("A booking draft service with lifecycle support is required.");
  }

  async function replayResult(command, current, fingerprint, previousDraftVersion) {
    const event = current.lifecycleState.applied.find((item) => item.commandFingerprint === fingerprint);
    if (!event) return null;
    const replacement = event.replacementDraftId
      ? await draftService.getDraft({ draftId: event.replacementDraftId, conversationId: command.conversationId })
      : null;
    const draft = replacement || current;
    return resultFor({
      action: command.action,
      changed: false,
      duplicate: true,
      previousDraftVersion,
      previousDraft: current,
      draft,
      evaluation: evaluationFor(draft),
    });
  }

  async function applyLifecycle(rawCommand = {}) {
    let command;
    try {
      command = bookingDraftLifecycleCommandSchema.parse(rawCommand);
    } catch (cause) {
      throw fail("BOOKING_DRAFT_LIFECYCLE_INVALID", "The booking draft lifecycle command is invalid.", { cause });
    }
    const fingerprint = bookingDraftLifecycleCommandFingerprint(command);
    let current;
    try {
      current = await draftService.getDraft({ draftId: command.draftId, conversationId: command.conversationId });
    } catch (cause) {
      throw errorFromDraft(cause);
    }
    if (!current) throw fail("BOOKING_DRAFT_LIFECYCLE_NOT_FOUND", "The booking draft was not found.");
    validateBookingDraftRecord(current);
    const replay = await replayResult(command, current, fingerprint, current.draftVersion);
    if (replay) return replay;

    const at = iso(command.now);
    const target = lifecycleTargetFor(current.status, command.action);
    if (command.action !== "restart" && !target) {
      throw fail("BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The requested lifecycle transition is not allowed.");
    }
    if (command.action === "restart" && current.status === "completed") {
      throw fail("BOOKING_DRAFT_LIFECYCLE_TERMINAL", "A completed booking draft cannot be restarted.");
    }
    if (command.action === "restart" && !["active", "paused", "expired", "cancelled"].includes(current.status)) {
      throw fail("BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The booking draft cannot be restarted from its current state.");
    }
    if (command.action === "restart" && current.lifecycleState.supersededByDraftId) {
      throw fail("BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The booking draft already has a replacement draft.");
    }

    const ttl = draftService.config.inactivityTtlMs;
    const nextExpiresAt = new Date(dateValue(at).getTime() + ttl).toISOString();
    let payload;

    if (command.action === "restart") {
      const replacementDraftId = randomUUID();
      const freshWorkflow = createInitialBookingWorkflowState({ conversationId: command.conversationId, clock: () => dateValue(at), workflowId: randomUUID() });
      const freshState = buildBookingDraftState(freshWorkflow);
      const restartValues = draftService.prepareDraftValues({
        draftId: replacementDraftId,
        conversationId: command.conversationId,
        workflowState: freshWorkflow,
        draftState: freshState,
        normalizedTurnId: command.normalizedTurnId,
        createIdempotencyKey: `booking-draft:${fingerprint}`,
        now: at,
        lastExtractionVersion: null,
        requiredFieldEvaluationVersion: current.requiredFieldEvaluationVersion,
      });
      const expiresNow = ["active", "paused"].includes(current.status) && new Date(current.expiresAt).getTime() <= dateValue(at).getTime();
      const cancelledState = stateForDraft(
        current,
        workflowForCancel(current.workflowState),
        eventState(current, {
          commandFingerprint: fingerprint,
          normalizedTurnId: command.normalizedTurnId,
          action: "restart",
          statusAfter: "cancelled",
          appliedAt: at,
          replacementDraftId,
        }),
      );
      const expiredState = stateForDraft(
        current,
        current.workflowState,
        eventState(current, {
          commandFingerprint: fingerprint,
          normalizedTurnId: command.normalizedTurnId,
          action: "restart",
          statusAfter: expiresNow ? "expired" : current.status,
          appliedAt: at,
          replacementDraftId,
        }),
      );
      payload = {
        restartCancelledState: cancelledState,
        restartExpiredState: expiredState,
        restartDraftValues: restartValues,
      };
    } else {
      const nextWorkflow = command.action === "cancel" ? workflowForCancel(current.workflowState) : current.workflowState;
      const nextState = stateForDraft(
        current,
        nextWorkflow,
        eventState(current, {
          commandFingerprint: fingerprint,
          normalizedTurnId: command.normalizedTurnId,
          action: command.action,
          statusAfter: target,
          appliedAt: at,
        }),
      );
      payload = {
        nextState,
        nextStatus: target,
        nextLastActivityAt: at,
        nextExpiresAt: ["active", "paused"].includes(target) ? nextExpiresAt : current.expiresAt,
      };
    }

    let persisted;
    try {
      persisted = await draftService.applyLifecycle({
        command,
        commandFingerprint: fingerprint,
        ...payload,
      });
    } catch (cause) {
      throw errorFromDraft(cause);
    }
    if (persisted.outcome === "expired") throw fail("BOOKING_DRAFT_LIFECYCLE_EXPIRED", "The booking draft has expired.");
    if (persisted.outcome === "duplicate") {
      const duplicateDraft = persisted.replacementDraft || persisted.draft;
      return resultFor({
        action: command.action,
        changed: false,
        duplicate: true,
        previousDraftVersion: current.draftVersion,
        previousDraft: current,
        draft: duplicateDraft,
        evaluation: evaluationFor(duplicateDraft),
      });
    }
    const draft = persisted.replacementDraft || persisted.draft;
    const evaluation = evaluationFor(draft);
    logger?.info?.("booking_draft_lifecycle_applied", {
      draftId: persisted.draft.draftId,
      conversationId: persisted.draft.conversationId,
      action: command.action,
      oldStatus: current.status,
      newStatus: persisted.draft.status,
      oldDraftVersion: current.draftVersion,
      newDraftVersion: draft.draftVersion,
      replacementDraftId: persisted.replacementDraft?.draftId || null,
      nextSystemAction: evaluation.nextSystemAction,
    });
    return resultFor({
      action: command.action,
      changed: true,
      duplicate: false,
      previousDraftVersion: current.draftVersion,
      previousDraft: current,
      draft,
      evaluation,
    });
  }

  return Object.freeze({ applyLifecycle });
}
