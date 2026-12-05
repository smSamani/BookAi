import { randomUUID } from "node:crypto";
import {
  conversationWorkflowContextResultSchema,
  registerPrimaryWorkflowCommandSchema,
  resumePrimaryWorkflowCommandSchema,
  temporaryIntentSwitchCommandSchema,
  updateTemporaryWorkflowCommandSchema,
  isTemporaryWorkflowTerminal,
} from "../../shared/contracts/conversationWorkflowContext.js";
import { projectBookingDraftToRequiredFieldContext } from "../../agent/src/required-fields/adapter.js";
import { evaluateRequiredFields } from "../../agent/src/required-fields/engine.js";
import {
  registerPrimaryWorkflowCommandFingerprint,
  resumePrimaryWorkflowCommandFingerprint,
  temporaryIntentSwitchCommandFingerprint,
  updateTemporaryWorkflowCommandFingerprint,
} from "./conversationWorkflowContextFingerprint.js";

export const CONVERSATION_WORKFLOW_CONTEXT_ERROR_CODES = Object.freeze([
  "WORKFLOW_CONTEXT_INVALID",
  "WORKFLOW_CONTEXT_VERSION_CONFLICT",
  "WORKFLOW_CONTEXT_PRIMARY_NOT_FOUND",
  "WORKFLOW_CONTEXT_PRIMARY_NOT_RESUMABLE",
  "WORKFLOW_CONTEXT_PRIMARY_ALREADY_EXISTS",
  "WORKFLOW_CONTEXT_PRIMARY_MISMATCH",
  "WORKFLOW_CONTEXT_TEMPORARY_ALREADY_ACTIVE",
  "WORKFLOW_CONTEXT_TEMPORARY_PRESENT",
  "WORKFLOW_CONTEXT_TEMPORARY_NOT_FOUND",
  "WORKFLOW_CONTEXT_TEMPORARY_TERMINAL",
  "WORKFLOW_CONTEXT_TEMPORARY_OWNERSHIP_MISMATCH",
  "WORKFLOW_CONTEXT_TURN_CONFLICT",
  "WORKFLOW_CONTEXT_PERSISTENCE_FAILED",
]);

export class ConversationWorkflowContextError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, { cause });
    this.name = "ConversationWorkflowContextError";
    this.code = code;
    this.retryable = retryable;
  }
}

function fail(code, message, options) {
  return new ConversationWorkflowContextError(code, message, options);
}

function mapRepositoryError(cause) {
  if (cause instanceof ConversationWorkflowContextError) return cause;
  if (cause?.code === "repository_not_found") return fail("WORKFLOW_CONTEXT_PRIMARY_NOT_FOUND", "The workflow context or primary booking was not found.", { cause });
  if (cause?.code === "repository_connection_error" || cause?.code === "repository_unavailable") {
    return fail("WORKFLOW_CONTEXT_PERSISTENCE_FAILED", "Workflow context persistence is temporarily unavailable.", { cause, retryable: true });
  }
  if (cause?.code === "repository_validation_error" || cause?.code === "repository_integrity_error") {
    return fail("WORKFLOW_CONTEXT_INVALID", "The workflow context is invalid.", { cause });
  }
  if (cause?.code === "repository_conflict") {
    const reason = cause.details?.reason;
    const codes = {
      version_conflict: ["WORKFLOW_CONTEXT_VERSION_CONFLICT", "The conversation workflow context was changed by another workflow."],
      primary_not_resumable: ["WORKFLOW_CONTEXT_PRIMARY_NOT_RESUMABLE", "The preserved booking is no longer resumable."],
      primary_already_exists: ["WORKFLOW_CONTEXT_PRIMARY_ALREADY_EXISTS", "A different resumable booking is already the primary workflow."],
      primary_mismatch: ["WORKFLOW_CONTEXT_PRIMARY_MISMATCH", "The requested booking is not the trusted primary workflow."],
      temporary_already_active: ["WORKFLOW_CONTEXT_TEMPORARY_ALREADY_ACTIVE", "A temporary status workflow is already active."],
      temporary_context_present: ["WORKFLOW_CONTEXT_TEMPORARY_PRESENT", "The primary booking cannot be replaced while a temporary workflow context is present."],
      temporary_ownership: ["WORKFLOW_CONTEXT_TEMPORARY_OWNERSHIP_MISMATCH", "The temporary workflow does not belong to this conversation."],
      temporary_terminal: ["WORKFLOW_CONTEXT_TEMPORARY_TERMINAL", "The temporary workflow is terminal."],
      turn_conflict: ["WORKFLOW_CONTEXT_TURN_CONFLICT", "The normalized turn was already used for another context action."],
      ownership: ["WORKFLOW_CONTEXT_PRIMARY_MISMATCH", "The booking workflow is not owned by this conversation."],
    }[reason];
    if (codes) return fail(codes[0], codes[1], { cause, retryable: reason === "version_conflict" });
  }
  return fail("WORKFLOW_CONTEXT_PERSISTENCE_FAILED", "The workflow context operation failed.", { cause, retryable: true });
}

function parseCommand(schema, command) {
  try {
    return schema.parse(command);
  } catch (cause) {
    throw fail("WORKFLOW_CONTEXT_INVALID", "The workflow context command is invalid.", { cause });
  }
}

function primaryDraftEvaluation(result, draft) {
  const evaluation = evaluateRequiredFields(projectBookingDraftToRequiredFieldContext(draft));
  return conversationWorkflowContextResultSchema.parse({
    ...result,
    primaryDraftStatus: draft.status,
    nextCustomerField: evaluation.nextCustomerField,
    nextSystemAction: evaluation.nextSystemAction,
    requiredFieldEvaluation: evaluation,
  });
}

function statusForTemporaryContext(status) {
  if (["collecting", "awaiting_reference", "awaiting_verification", "looking_up"].includes(status)) return "active";
  if (["active", "failed", "completed", "not_verified", "cancelled", "expired"].includes(status)) return status;
  throw fail("WORKFLOW_CONTEXT_INVALID", "The status workflow state cannot be represented by the temporary context.");
}

export function createConversationWorkflowContextService({ repository, bookingDraftService, logger, clock = () => new Date() } = {}) {
  if (!repository || typeof repository.getContext !== "function" || typeof repository.switchToTemporary !== "function" || typeof repository.returnToPrimary !== "function") {
    throw new TypeError("A conversation workflow context repository is required.");
  }
  if (!bookingDraftService || typeof bookingDraftService.getDraft !== "function") {
    throw new TypeError("A booking draft service is required for workflow context ownership.");
  }
  function nowValue(value) {
    const candidate = value === undefined ? clock() : value;
    const date = candidate instanceof Date ? candidate : new Date(candidate);
    if (!Number.isFinite(date.getTime())) throw fail("WORKFLOW_CONTEXT_INVALID", "The workflow context timestamp is invalid.");
    return date.toISOString();
  }

  async function loadPrimary(result) {
    if (!result.context.primaryWorkflow) return result;
    try {
      const draft = await bookingDraftService.getDraft({
        conversationId: result.context.conversationId,
        draftId: result.context.primaryWorkflow.draftId,
      });
      if (!draft) throw fail("WORKFLOW_CONTEXT_PRIMARY_NOT_FOUND", "The preserved booking was not found.");
      return primaryDraftEvaluation(result, draft);
    } catch (cause) {
      if (cause instanceof ConversationWorkflowContextError) throw cause;
      throw mapRepositoryError(cause);
    }
  }

  async function getContext({ conversationId } = {}) {
    try {
      return await repository.getContext(conversationId);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function registerPrimaryBooking(rawCommand = {}) {
    const command = parseCommand(registerPrimaryWorkflowCommandSchema, { ...rawCommand, now: nowValue(rawCommand.now) });
    try {
      const result = await repository.registerPrimary({
        command,
        commandFingerprint: registerPrimaryWorkflowCommandFingerprint(command),
      });
      return loadPrimary(result.result);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function switchToStatus(rawCommand = {}) {
    const command = parseCommand(temporaryIntentSwitchCommandSchema, { ...rawCommand, now: nowValue(rawCommand.now) });
    try {
      const result = await repository.switchToTemporary({
        command,
        temporaryWorkflowId: randomUUID(),
        commandFingerprint: temporaryIntentSwitchCommandFingerprint(command),
      });
      return loadPrimary(result.result);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function updateTemporaryStatus(rawCommand = {}) {
    const command = parseCommand(updateTemporaryWorkflowCommandSchema, {
      ...rawCommand,
      status: statusForTemporaryContext(rawCommand.status),
      now: nowValue(rawCommand.now),
    });
    try {
      const result = await repository.updateTemporary({
        command,
        commandFingerprint: updateTemporaryWorkflowCommandFingerprint(command),
      });
      return loadPrimary(result.result);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function returnToBooking(rawCommand = {}) {
    const command = parseCommand(resumePrimaryWorkflowCommandSchema, { ...rawCommand, now: nowValue(rawCommand.now) });
    try {
      const current = await repository.getContext(command.conversationId);
      if (!current?.primaryWorkflow) throw fail("WORKFLOW_CONTEXT_PRIMARY_NOT_FOUND", "The preserved booking was not found.");
      if (current.temporaryWorkflow && current.temporaryWorkflow.workflowId === command.temporaryWorkflowId) {
        const resume = await bookingDraftService.resumeDraft({ conversationId: command.conversationId, now: command.now });
        if (!resume.draft || resume.draft.draftId !== current.primaryWorkflow.draftId || !["resumable", "paused"].includes(resume.status)) {
          throw fail("WORKFLOW_CONTEXT_PRIMARY_NOT_RESUMABLE", "The preserved booking is no longer resumable.");
        }
      }
      const result = await repository.returnToPrimary({
        command,
        commandFingerprint: resumePrimaryWorkflowCommandFingerprint(command),
      });
      return loadPrimary(result.result);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  function logDecision(event, result) {
    if (logger && typeof logger.info === "function") {
      logger.info({
        event,
        conversationId: result.context.conversationId,
        contextVersion: result.contextVersion,
        primaryWorkflowType: result.context.primaryWorkflow?.type || null,
        temporaryWorkflowType: result.context.temporaryWorkflow?.type || null,
        changed: result.changed,
        duplicate: result.duplicate,
      });
    }
    return result;
  }

  return Object.freeze({
    getContext,
    async registerPrimaryBooking(command) { return logDecision("workflow_context_primary_registered", await registerPrimaryBooking(command)); },
    async switchToStatus(command) { return logDecision("workflow_context_status_switched", await switchToStatus(command)); },
    async updateTemporaryStatus(command) { return logDecision("workflow_context_temporary_updated", await updateTemporaryStatus(command)); },
    async returnToBooking(command) { return logDecision("workflow_context_returned_to_booking", await returnToBooking(command)); },
    isTemporaryWorkflowTerminal,
  });
}
