import { randomUUID } from "node:crypto";
import {
  validateLocalRunAbortCommand,
  validateLocalRunCompleteCommand,
  validateLocalRunFailureCommand,
  validateLocalRunStartCommand,
} from "../../shared/contracts/localRun.js";

export const LOCAL_RUN_ERROR_CODES = Object.freeze([
  "LOCAL_RUN_INVALID",
  "LOCAL_RUN_NOT_FOUND",
  "LOCAL_RUN_CONFLICT",
  "LOCAL_RUN_CROSS_CONVERSATION",
  "LOCAL_RUN_CLOCK_REGRESSION",
  "LOCAL_RUN_PERSISTENCE_FAILED",
]);

export class LocalRunError extends Error {
  constructor(code, message, { cause, retryable = false } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "LocalRunError";
    this.code = LOCAL_RUN_ERROR_CODES.includes(code) ? code : "LOCAL_RUN_PERSISTENCE_FAILED";
    this.retryable = Boolean(retryable);
  }
}

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : clock;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new LocalRunError("LOCAL_RUN_INVALID", "The local run clock is invalid.");
  return date;
}

function parseOrThrow(parser, input) {
  try {
    return parser(input);
  } catch (error) {
    throw new LocalRunError("LOCAL_RUN_INVALID", "The local run command is invalid.", { cause: error });
  }
}

function mapRepositoryError(error) {
  if (error?.code === "repository_not_found") return new LocalRunError("LOCAL_RUN_NOT_FOUND", "The local run was not found.", { cause: error });
  if (error?.code === "repository_conflict") return new LocalRunError("LOCAL_RUN_CONFLICT", "The local run conflicts with existing execution evidence.", { cause: error });
  if (error?.code === "repository_validation_error") return new LocalRunError("LOCAL_RUN_INVALID", "The local run command is invalid.", { cause: error });
  if (error?.code?.startsWith?.("repository_")) return new LocalRunError("LOCAL_RUN_PERSISTENCE_FAILED", "The local run could not be persisted.", { cause: error, retryable: true });
  return error;
}

function safeCall(callback) {
  return Promise.resolve().then(callback).catch((error) => { throw mapRepositoryError(error); });
}

export function createUnavailableLocalRunService() {
  return Object.freeze({
    enabled: false,
    async startRun() { throw new LocalRunError("LOCAL_RUN_PERSISTENCE_FAILED", "Local run persistence requires PostgreSQL.", { retryable: true }); },
    async completeRun() { throw new LocalRunError("LOCAL_RUN_PERSISTENCE_FAILED", "Local run persistence requires PostgreSQL.", { retryable: true }); },
    async failRun() { throw new LocalRunError("LOCAL_RUN_PERSISTENCE_FAILED", "Local run persistence requires PostgreSQL.", { retryable: true }); },
    async abortRun() { throw new LocalRunError("LOCAL_RUN_PERSISTENCE_FAILED", "Local run persistence requires PostgreSQL.", { retryable: true }); },
  });
}

export function createLocalRunService({ repository, clock = () => new Date() } = {}) {
  if (!repository || typeof repository.startRun !== "function" || typeof repository.completeRun !== "function") {
    throw new TypeError("A local run repository is required.");
  }

  return Object.freeze({
    enabled: true,

    async startRun(input = {}) {
      const command = parseOrThrow(validateLocalRunStartCommand, input);
      const startedAt = nowDate(clock).toISOString();
      return safeCall(() => repository.startRun({ ...command, runId: randomUUID(), startedAt }));
    },

    async completeRun(input = {}) {
      const command = parseOrThrow(validateLocalRunCompleteCommand, input);
      const completedAt = nowDate(clock);
      const current = typeof repository.findById === "function" ? await safeCall(() => repository.findById(command.runId)) : undefined;
      if (!current) throw new LocalRunError("LOCAL_RUN_NOT_FOUND", "The local run was not found.");
      if (completedAt.getTime() < new Date(current.startedAt).getTime()) {
        throw new LocalRunError("LOCAL_RUN_CLOCK_REGRESSION", "The local run clock moved backwards.");
      }
      return safeCall(() => repository.completeRun({ ...command, completedAt: completedAt.toISOString() }));
    },

    async failRun(input = {}) {
      const command = parseOrThrow(validateLocalRunFailureCommand, input);
      const failedAt = nowDate(clock).toISOString();
      return safeCall(() => repository.failRun({ ...command, completedAt: failedAt }));
    },

    async abortRun(input = {}) {
      const command = parseOrThrow(validateLocalRunAbortCommand, input);
      const abortedAt = nowDate(clock).toISOString();
      return safeCall(() => repository.abortRun({ ...command, completedAt: abortedAt }));
    },
  });
}
