import { createHash, randomUUID } from "node:crypto";
import {
  escalationTicketCreateResultSchema,
  escalationTicketDeduplicationResultSchema,
  escalationTicketTransitionResultSchema,
  validateCreateEscalationTicketCommand,
  validateEscalationTicket,
  validateTransitionEscalationTicketCommand,
} from "../../shared/contracts/escalationTicket.js";

export const ESCALATION_TICKET_ERROR_CODES = Object.freeze([
  "ESCALATION_TICKET_INVALID",
  "ESCALATION_TICKET_NOT_FOUND",
  "ESCALATION_TICKET_SOURCE_TURN_NOT_FOUND",
  "ESCALATION_TICKET_OWNERSHIP_MISMATCH",
  "ESCALATION_TICKET_VERSION_CONFLICT",
  "ESCALATION_TICKET_TRANSITION_INVALID",
  "ESCALATION_TICKET_SCHEMA_UNSUPPORTED",
  "ESCALATION_TICKET_DUPLICATE_OPERATION",
  "ESCALATION_TICKET_PERSISTENCE_FAILED",
]);

export class EscalationTicketError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, { cause });
    this.name = "EscalationTicketError";
    this.code = code;
    this.retryable = retryable;
  }
}

function fail(code, message, options) {
  return new EscalationTicketError(code, message, options);
}

function mapRepositoryError(cause) {
  if (cause instanceof EscalationTicketError) return cause;
  if (cause?.code === "repository_not_found") {
    return fail("ESCALATION_TICKET_NOT_FOUND", "The escalation ticket was not found.", { cause });
  }
  if (cause?.code === "repository_connection_error" || cause?.code === "repository_unavailable") {
    return fail("ESCALATION_TICKET_PERSISTENCE_FAILED", "Escalation ticket persistence is temporarily unavailable.", { cause, retryable: true });
  }
  if (cause?.code === "repository_validation_error" || cause?.code === "repository_integrity_error") {
    return fail("ESCALATION_TICKET_INVALID", "The escalation ticket data is invalid.", { cause });
  }
  if (cause?.code === "repository_conflict") {
    const reason = cause.details?.reason;
    if (reason === "ownership" || reason === "source_turn_ownership") {
      return fail("ESCALATION_TICKET_OWNERSHIP_MISMATCH", "The escalation ticket is not owned by this conversation.", { cause });
    }
    if (reason === "source_turn_not_found") {
      return fail("ESCALATION_TICKET_SOURCE_TURN_NOT_FOUND", "The source normalized turn was not found.", { cause });
    }
    if (reason === "version_conflict") {
      return fail("ESCALATION_TICKET_VERSION_CONFLICT", "The escalation ticket was changed by another workflow.", { cause, retryable: true });
    }
    if (reason === "transition") {
      return fail("ESCALATION_TICKET_TRANSITION_INVALID", "The escalation ticket transition is not allowed.", { cause });
    }
    if (reason === "duplicate_operation") {
      return fail("ESCALATION_TICKET_DUPLICATE_OPERATION", "The escalation operation ID was already used with different data.", { cause });
    }
  }
  return fail("ESCALATION_TICKET_PERSISTENCE_FAILED", "The escalation ticket operation failed.", { cause, retryable: true });
}

function nowValue(clock, value, field) {
  const candidate = value === undefined ? clock() : value;
  const date = candidate instanceof Date ? candidate : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw fail("ESCALATION_TICKET_INVALID", `The ${field} timestamp is invalid.`);
  return date.toISOString();
}

function parseCommand(value, validator, message) {
  try {
    return validator(value);
  } catch (cause) {
    throw fail("ESCALATION_TICKET_INVALID", message, { cause });
  }
}

function hash(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function questionFingerprint(normalizedQuestionFingerprint) {
  return hash(`escalation-question-v1\0${normalizedQuestionFingerprint}`);
}

function createOperationFingerprint(command) {
  return hash(JSON.stringify({
    version: "escalation-create-operation-v1",
    conversationId: command.conversationId,
    sourceTurnId: command.sourceTurnId,
    sourceWorkflowId: command.sourceWorkflowId,
    sourceRunId: command.sourceRunId,
    category: command.category,
    normalizedQuestionFingerprint: command.normalizedQuestionFingerprint,
    safeContext: command.safeContext,
  }));
}

function transitionOperationFingerprint(command) {
  return hash(JSON.stringify({
    version: "escalation-transition-operation-v1",
    ticketId: command.ticketId,
    conversationId: command.conversationId,
    expectedStateVersion: command.expectedStateVersion,
    action: command.action,
    requestedAt: command.requestedAt,
  }));
}

function normalizeCreateCommand(rawCommand, clock) {
  return parseCommand({
    ...rawCommand,
    sourceWorkflowId: rawCommand?.sourceWorkflowId ?? null,
    sourceRunId: rawCommand?.sourceRunId ?? null,
    safeContext: rawCommand?.safeContext ?? {},
    createOperationId: rawCommand?.createOperationId || randomUUID(),
    createdAt: nowValue(clock, rawCommand?.createdAt, "createdAt"),
  }, validateCreateEscalationTicketCommand, "The escalation ticket create command is invalid.");
}

function normalizeTransitionCommand(rawCommand, clock) {
  return parseCommand({
    ...rawCommand,
    operationId: rawCommand?.operationId || randomUUID(),
    requestedAt: nowValue(clock, rawCommand?.requestedAt, "requestedAt"),
  }, validateTransitionEscalationTicketCommand, "The escalation ticket transition command is invalid.");
}

function createResult(command, ticket, duplicate, resultSchema = escalationTicketCreateResultSchema) {
  return resultSchema.parse({
    ticketId: ticket.ticketId,
    conversationId: command.conversationId,
    status: ticket.status,
    stateVersion: ticket.stateVersion,
    createdAt: ticket.createdAt,
    duplicate,
  });
}

function transitionResult(command, event, duplicate) {
  return escalationTicketTransitionResultSchema.parse({
    ticketId: event.ticketId,
    conversationId: event.conversationId,
    action: event.action,
    previousStatus: event.previousStatus,
    currentStatus: event.currentStatus,
    previousStateVersion: event.stateVersion - 1,
    currentStateVersion: event.stateVersion,
    changed: !duplicate,
    duplicate,
    occurredAt: event.occurredAt,
  });
}

export function createEscalationService({ repository, logger, clock = () => new Date() } = {}) {
  if (!repository || typeof repository.createTicket !== "function" || typeof repository.transitionTicket !== "function") {
    throw new TypeError("An escalation ticket repository is required.");
  }

  async function createTicketInternal(rawCommand = {}, repositoryMethodName, resultSchema) {
    const command = normalizeCreateCommand(rawCommand, clock);
    const ticketId = randomUUID();
    const ticket = validateEscalationTicket({
      ticketId,
      conversationId: command.conversationId,
      sourceTurnId: command.sourceTurnId,
      sourceWorkflowId: command.sourceWorkflowId,
      sourceRunId: command.sourceRunId,
      category: command.category,
      status: "pending",
      schemaVersion: "escalation-ticket-v1",
      stateMachineVersion: "escalation-state-machine-v1",
      stateVersion: 1,
      createdAt: command.createdAt,
      updatedAt: command.createdAt,
      notifiedAt: null,
      answeredAt: null,
      completedAt: null,
      cancelledAt: null,
      expiredAt: null,
      failedAt: null,
      expiresAt: null,
      questionFingerprint: questionFingerprint(command.normalizedQuestionFingerprint),
      safeContext: command.safeContext,
    });
    try {
      const result = await repository[repositoryMethodName]({
        ticket,
        createOperationId: command.createOperationId,
        operationFingerprint: createOperationFingerprint(command),
      });
      const output = createResult(command, result.ticket, result.outcome !== "created", resultSchema);
      logger?.info?.({
        event: "escalation_ticket_created",
        ticketId: output.ticketId,
        conversationId: output.conversationId,
        category: command.category,
        status: output.status,
        stateVersion: output.stateVersion,
        duplicate: output.duplicate,
        deduplicated: result.outcome === "deduplicated",
      });
      return output;
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function createTicket(rawCommand = {}) {
    return createTicketInternal(rawCommand, "createTicket", escalationTicketCreateResultSchema);
  }

  async function createTicketWithPendingDeduplication(rawCommand = {}) {
    if (typeof repository.createTicketWithPendingDeduplication !== "function") {
      throw fail("ESCALATION_TICKET_PERSISTENCE_FAILED", "Ticket deduplication persistence is unavailable.", { retryable: true });
    }
    return createTicketInternal(rawCommand, "createTicketWithPendingDeduplication", escalationTicketDeduplicationResultSchema);
  }

  async function getTicket({ ticketId, conversationId } = {}) {
    try {
      const ticket = await repository.getTicketForConversation(ticketId, conversationId);
      return ticket ? validateEscalationTicket(ticket) : null;
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function listTickets({ conversationId, limit } = {}) {
    try {
      const tickets = await repository.listTicketsForConversation(conversationId, { limit });
      return tickets.map(validateEscalationTicket);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  async function transitionTicket(rawCommand = {}) {
    const command = normalizeTransitionCommand(rawCommand, clock);
    try {
      const result = await repository.transitionTicket({
        command,
        operationFingerprint: transitionOperationFingerprint(command),
      });
      const output = transitionResult(command, result.event, result.outcome === "duplicate");
      logger?.info?.({
        event: "escalation_ticket_transitioned",
        ticketId: output.ticketId,
        conversationId: output.conversationId,
        action: output.action,
        previousStatus: output.previousStatus,
        currentStatus: output.currentStatus,
        currentStateVersion: output.currentStateVersion,
        duplicate: output.duplicate,
      });
      return output;
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
  }

  return Object.freeze({ createTicket, createTicketWithPendingDeduplication, getTicket, listTickets, transitionTicket });
}
