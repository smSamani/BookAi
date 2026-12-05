import { createHash, randomUUID } from "node:crypto";
import {
  BOOKING_DRAFT_SCHEMA_VERSION,
  buildBookingDraftState,
  deriveBookingDraftStatus,
  serializeBookingDraftState,
  validateBookingDraftRecord,
} from "../../shared/contracts/bookingDraft.js";
import { REQUIRED_FIELD_EVALUATION_VERSION } from "../../shared/contracts/requiredField.js";
import { bookingWorkflowStateSchema } from "../../shared/contracts/bookingConversation.js";
import { getBookingDraftConfig } from "../config/bookingDraft.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const BOOKING_DRAFT_ERROR_CODES = Object.freeze([
  "BOOKING_DRAFT_NOT_FOUND",
  "BOOKING_DRAFT_ALREADY_EXISTS",
  "BOOKING_DRAFT_VERSION_CONFLICT",
  "BOOKING_DRAFT_OWNERSHIP_MISMATCH",
  "BOOKING_DRAFT_STATE_INVALID",
  "BOOKING_DRAFT_SCHEMA_UNSUPPORTED",
  "BOOKING_DRAFT_WORKFLOW_UNSUPPORTED",
  "BOOKING_DRAFT_EXPIRED",
  "BOOKING_DRAFT_PAUSED",
  "BOOKING_DRAFT_TERMINAL",
  "BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID",
  "BOOKING_DRAFT_PERSISTENCE_UNAVAILABLE",
  "BOOKING_DRAFT_PERSISTENCE_FAILED",
]);

export class BookingDraftError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, { cause });
    this.name = "BookingDraftError";
    this.code = code;
    this.retryable = retryable;
  }
}

function error(code, message, options) {
  return new BookingDraftError(code, message, options);
}

function uuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw error("BOOKING_DRAFT_STATE_INVALID", `${field} is invalid.`);
  return value.toLowerCase();
}

function timestamp(value, field) {
  const candidate = value instanceof Date ? value : new Date(value === undefined ? new Date() : value);
  if (!Number.isFinite(candidate.getTime())) throw error("BOOKING_DRAFT_STATE_INVALID", `${field} is invalid.`);
  return candidate.toISOString();
}

function nowValue(clock) {
  return timestamp(typeof clock === "function" ? clock() : new Date(), "draft clock");
}

function hashCreationKey({ conversationId, normalizedTurnId, workflowVersion }) {
  const digest = createHash("sha256")
    .update(JSON.stringify({ conversationId, workflowType: "booking", normalizedTurnId, workflowVersion }), "utf8")
    .digest("hex");
  return `booking-draft:${digest}`;
}

function validateWorkflowState(value, conversationId) {
  try {
    const state = bookingWorkflowStateSchema.parse(value);
    if (state.conversationId !== conversationId) throw error("BOOKING_DRAFT_OWNERSHIP_MISMATCH", "The workflow does not belong to the conversation.");
    return state;
  } catch (cause) {
    if (cause instanceof BookingDraftError) throw cause;
    throw error("BOOKING_DRAFT_STATE_INVALID", "The booking workflow state is invalid.", { cause });
  }
}

function mapRepositoryError(cause) {
  if (cause instanceof BookingDraftError) return cause;
  if (cause?.code === "repository_not_found") return error("BOOKING_DRAFT_NOT_FOUND", "The booking draft was not found.", { cause });
  if (cause?.code === "repository_connection_error" || cause?.code === "repository_unavailable") {
    return error("BOOKING_DRAFT_PERSISTENCE_UNAVAILABLE", "Booking draft persistence is temporarily unavailable.", { cause, retryable: true });
  }
  if (cause?.code === "repository_conflict") {
    const reason = cause.details?.reason;
    if (reason === "ownership") return error("BOOKING_DRAFT_OWNERSHIP_MISMATCH", "The booking draft does not belong to this conversation.", { cause });
    if (reason === "version_conflict") return error("BOOKING_DRAFT_VERSION_CONFLICT", "The booking draft was changed by another workflow.", { cause, retryable: true });
    if (reason === "expired") return error("BOOKING_DRAFT_EXPIRED", "The booking draft has expired.", { cause });
    if (reason === "paused") return error("BOOKING_DRAFT_PAUSED", "The booking draft is paused.", { cause });
    if (reason === "terminal") return error("BOOKING_DRAFT_TERMINAL", "The booking draft is terminal and cannot be changed.", { cause });
    if (reason === "lifecycle_transition") return error("BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID", "The booking draft lifecycle transition is not allowed.", { cause });
    if (reason === "workflow_mismatch") return error("BOOKING_DRAFT_OWNERSHIP_MISMATCH", "The booking workflow does not match the draft.", { cause });
    if (reason === "create_conflict") return error("BOOKING_DRAFT_ALREADY_EXISTS", "An active booking draft already exists for this conversation.", { cause });
    return error("BOOKING_DRAFT_PERSISTENCE_FAILED", "The booking draft conflicts with existing state.", { cause });
  }
  if (cause?.code === "repository_validation_error" || cause?.code === "repository_integrity_error") {
    if (cause.details?.reason === "schema_unsupported") return error("BOOKING_DRAFT_SCHEMA_UNSUPPORTED", "The booking draft schema version is unsupported.", { cause });
    return error("BOOKING_DRAFT_STATE_INVALID", "The booking draft could not be persisted because its state is invalid.", { cause });
  }
  return error("BOOKING_DRAFT_PERSISTENCE_FAILED", "The booking draft persistence operation failed.", { cause, retryable: true });
}

function terminalTimes(status, now) {
  return {
    completedAt: status === "completed" ? now : null,
    cancelledAt: status === "cancelled" ? now : null,
  };
}

export function createBookingDraftService({ repository, clock = () => new Date(), config = getBookingDraftConfig() } = {}) {
  if (!repository || typeof repository.createOrGet !== "function") throw new TypeError("A booking draft repository is required.");
  if (!config || config.schemaVersion !== BOOKING_DRAFT_SCHEMA_VERSION) throw error("BOOKING_DRAFT_SCHEMA_UNSUPPORTED", "The booking draft schema version is unsupported.");

  function buildValues({ conversationId, workflowState, draftState, correctionState, normalizedTurnId, now, draftVersion = 1, lastExtractionVersion = null, requiredFieldEvaluationVersion = REQUIRED_FIELD_EVALUATION_VERSION, draftId, restartedFromDraftId = null, createIdempotencyKey = null }) {
    const conversation = uuid(conversationId, "conversationId");
    const turn = uuid(normalizedTurnId, "normalizedTurnId");
    const state = validateWorkflowState(workflowState, conversation);
    if (state.flowVersion !== "booking-flow-v1") throw error("BOOKING_DRAFT_WORKFLOW_UNSUPPORTED", "The booking workflow version is unsupported.");
    const at = timestamp(now, "draft timestamp");
    const status = deriveBookingDraftStatus(state);
    const { completedAt, cancelledAt } = terminalTimes(status, at);
    const persistedDraftState = draftState || buildBookingDraftState(state, { correctionState });
    serializeBookingDraftState(persistedDraftState, { maxBytes: config.maxStateBytes });
    return {
      draftId: draftId || randomUUID(),
      conversationId: conversation,
      workflowState: state,
      state: persistedDraftState,
      status,
      draftSchemaVersion: BOOKING_DRAFT_SCHEMA_VERSION,
      draftVersion,
      createIdempotencyKey: createIdempotencyKey || hashCreationKey({ conversationId: conversation, normalizedTurnId: turn, workflowVersion: state.flowVersion }),
      lastNormalizedTurnId: turn,
      lastExtractionVersion,
      requiredFieldEvaluationVersion,
      createdAt: at,
      updatedAt: at,
      lastActivityAt: at,
      expiresAt: new Date(new Date(at).getTime() + config.inactivityTtlMs).toISOString(),
      completedAt,
      cancelledAt,
      restartedFromDraftId,
    };
  }

  function prepareDraftValues(input = {}) {
    return buildValues({ ...input, now: input.now === undefined ? nowValue(clock) : input.now });
  }

  async function createDraft(input = {}) {
    try {
      const values = buildValues({ ...input, now: input.now === undefined ? nowValue(clock) : input.now });
      const result = await repository.createOrGet({ ...values, maxStateBytes: config.maxStateBytes });
      if (!result?.draft) throw error("BOOKING_DRAFT_PERSISTENCE_FAILED", "Booking draft creation returned no draft.");
      if (!result.created && result.draft.conversationId === values.conversationId && result.draft.lastNormalizedTurnId !== values.lastNormalizedTurnId) {
        throw error("BOOKING_DRAFT_ALREADY_EXISTS", "An active booking draft already exists for this conversation.");
      }
      return { created: Boolean(result.created), draft: validateBookingDraftRecord(result.draft) };
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function getDraft({ draftId, conversationId } = {}) {
    try {
      const draft = await repository.findForConversation(uuid(draftId, "draftId"), uuid(conversationId, "conversationId"));
      return draft ? validateBookingDraftRecord(draft) : null;
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function resumeDraft({ conversationId, now } = {}) {
    try {
      const draft = await repository.findForResume(uuid(conversationId, "conversationId"), { now: now === undefined ? nowValue(clock) : now });
      if (!draft) return { status: "absent", draft: null };
      const validated = validateBookingDraftRecord(draft);
      if (validated.status === "active") return { status: "resumable", draft: validated };
      if (validated.status === "paused") return { status: "paused", draft: validated };
      if (validated.status === "expired") return { status: "expired", draft: validated };
      return { status: "terminal", draft: validated };
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function loadActiveDraftForConversation(input = {}) {
    const result = await resumeDraft(input);
    return result.status === "resumable" ? result.draft : null;
  }

  async function updateDraft(input = {}) {
    try {
      const values = buildValues({ ...input, now: input.now === undefined ? nowValue(clock) : input.now });
      const result = await repository.updateVersioned({
        ...values,
        draftId: uuid(input.draftId, "draftId"),
        expectedDraftVersion: input.expectedDraftVersion,
        refreshActivity: input.refreshActivity !== false,
        maxStateBytes: config.maxStateBytes,
      });
      if (result.outcome === "duplicate") return { updated: false, duplicate: true, draft: validateBookingDraftRecord(result.draft) };
      if (result.outcome === "expired") throw error("BOOKING_DRAFT_EXPIRED", "The booking draft has expired.");
      return { updated: true, duplicate: false, draft: validateBookingDraftRecord(result.draft) };
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function applyLifecycle(input = {}) {
    try {
      if (typeof repository.applyLifecycle !== "function") throw error("BOOKING_DRAFT_PERSISTENCE_FAILED", "The booking draft repository does not support lifecycle transitions.");
      const result = await repository.applyLifecycle(input);
      return {
        outcome: result.outcome,
        draft: validateBookingDraftRecord(result.draft),
        replacementDraft: result.replacementDraft ? validateBookingDraftRecord(result.replacementDraft) : null,
      };
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function markExpired({ draftId, conversationId, now } = {}) {
    try {
      const result = await repository.expireIfDue({
        draftId: uuid(draftId, "draftId"),
        conversationId: uuid(conversationId, "conversationId"),
        now: now === undefined ? nowValue(clock) : now,
      });
      return { changed: Boolean(result.changed), draft: validateBookingDraftRecord(result.draft) };
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function findExpiredDrafts({ now, limit } = {}) {
    try {
      const drafts = await repository.findExpired({ now: now === undefined ? nowValue(clock) : now, limit });
      return drafts.map(validateBookingDraftRecord);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  return Object.freeze({
    createDraft,
    getDraft,
    resumeDraft,
    loadActiveDraftForConversation,
    updateDraft,
    prepareDraftValues,
    applyLifecycle,
    markExpired,
    findExpiredDrafts,
    config,
  });
}
