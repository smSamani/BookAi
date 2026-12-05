import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { errorCategorySchema } from "./errors.js";
import {
  CUSTOMER_RESPONSE_DIRECTIVES,
  CUSTOMER_RESPONSE_WORKFLOW_TYPES,
} from "./customerResponse.js";
import { agentVersionMetadataSchema, validateNewAgentVersionMetadata } from "./agentVersionMetadata.js";

export const LOCAL_RUN_SCHEMA_VERSION = "local-run-record-v1";
export const LOCAL_RUN_STATUSES = Object.freeze(["running", "completed", "failed", "aborted"]);
export const LOCAL_RUN_CHANNELS = Object.freeze(["whatsapp", "telegram"]);
export const LOCAL_RUN_ROUTES = Object.freeze(["customer_response", "agent_graph"]);
export const LOCAL_RUN_WORKFLOW_TYPES = Object.freeze([...CUSTOMER_RESPONSE_WORKFLOW_TYPES]);
export const LOCAL_RUN_DIRECTIVES = Object.freeze([
  ...new Set([
    ...Object.values(CUSTOMER_RESPONSE_DIRECTIVES).flat(),
    "FOUNDATION",
    "NO_RESPONSE",
  ]),
]);
export const LOCAL_RUN_OUTCOME_CODES = Object.freeze([
  "RESPONSE_QUEUED",
  "RESPONSE_EXISTING",
  "NO_RESPONSE",
  "RUN_ABORTED",
]);
export const LOCAL_RUN_ERROR_CODES = Object.freeze([
  "LOCAL_RUN_UNEXPECTED_FAILURE",
  "LOCAL_RUN_PERSISTENCE_FAILED",
  "LOCAL_RUN_REPLAY_CONFLICT",
  "LOCAL_RUN_CROSS_CONVERSATION",
  "LOCAL_RUN_CLOCK_REGRESSION",
  "LOCAL_RUN_ABORTED",
  "CUSTOMER_RESPONSE_OUTBOX_FAILED",
  "CUSTOMER_RESPONSE_OUTBOX_RESULT_INVALID",
  "CUSTOMER_RESPONSE_WORKFLOW_VERSION_STALE",
  "CUSTOMER_RESPONSE_WORKFLOW_MISMATCH",
  "CUSTOMER_RESPONSE_FLOW_DISABLED",
  "CUSTOMER_RESPONSE_DIRECTIVE_NOT_ALLOWED",
]);
export const LOCAL_RUN_MAX_DURATION_MS = 2_592_000_000;
export const LOCAL_RUN_MAX_PATH_ENTRIES = 32;
export const LOCAL_RUN_MAX_POLICY_CODES = 16;

const UUID = z.string().uuid();
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_NODE = z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/);
const nullableUuid = UUID.nullable().default(null);
const nullableTimestamp = isoTimestamp.nullable().default(null);

const codeList = z.array(SAFE_CODE).max(LOCAL_RUN_MAX_POLICY_CODES).default([])
  .superRefine((values, context) => {
    if (new Set(values).size !== values.length) context.addIssue({ code: "custom", message: "Policy codes must be unique." });
  });
const pathList = z.array(SAFE_NODE).max(LOCAL_RUN_MAX_PATH_ENTRIES).default([]);

export const localRunStatusSchema = z.enum(LOCAL_RUN_STATUSES);
export const localRunChannelSchema = z.enum(LOCAL_RUN_CHANNELS);
export const localRunRouteSchema = z.enum(LOCAL_RUN_ROUTES);
export const localRunWorkflowTypeSchema = z.enum(LOCAL_RUN_WORKFLOW_TYPES);
export const localRunDirectiveSchema = z.enum(LOCAL_RUN_DIRECTIVES);
export const localRunOutcomeCodeSchema = z.enum(LOCAL_RUN_OUTCOME_CODES);
export const localRunErrorCodeSchema = z.enum(LOCAL_RUN_ERROR_CODES);

export const localRunRecordSchema = z.strictObject({
  schemaVersion: z.literal(LOCAL_RUN_SCHEMA_VERSION),
  runId: UUID,
  conversationId: UUID,
  sourceTurnId: nullableUuid,
  processingBatchId: nullableUuid,
  invocationId: nullableUuid,
  responseRequestId: nullableUuid,
  responseId: nullableUuid,
  outboxMessageId: nullableUuid,
  idempotencyKey: z.string().regex(/^local-run-v1:(response|request|batch|invocation):[0-9a-f-]{36}$/),
  channel: localRunChannelSchema,
  workflowType: localRunWorkflowTypeSchema,
  workflowId: UUID,
  workflowVersion: z.number().int().positive().max(10_000),
  route: localRunRouteSchema,
  directive: localRunDirectiveSchema,
  status: localRunStatusSchema,
  startedAt: isoTimestamp,
  completedAt: nullableTimestamp,
  durationMs: z.number().int().nonnegative().max(LOCAL_RUN_MAX_DURATION_MS).nullable().default(null),
  outcomeCode: localRunOutcomeCodeSchema.nullable().default(null),
  errorCode: localRunErrorCodeSchema.nullable().default(null),
  errorCategory: errorCategorySchema.nullable().default(null),
  retryable: z.boolean().nullable().default(null),
  policyCodes: codeList,
  nodePath: pathList,
  versionMetadata: agentVersionMetadataSchema,
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
}).superRefine((value, context) => {
  const started = new Date(value.startedAt).getTime();
  const completed = value.completedAt ? new Date(value.completedAt).getTime() : null;
  if (completed !== null && completed < started) {
    context.addIssue({ code: "custom", path: ["completedAt"], message: "completedAt cannot precede startedAt." });
  }
  if (value.status === "running") {
    if (value.completedAt || value.durationMs !== null || value.outcomeCode || value.errorCode || value.errorCategory || value.retryable !== null) {
      context.addIssue({ code: "custom", path: ["status"], message: "A running record cannot contain terminal fields." });
    }
  } else if (!value.completedAt || value.durationMs === null) {
    context.addIssue({ code: "custom", path: ["completedAt"], message: "A terminal record requires completion timing." });
  }
  if (value.status === "completed") {
    const hasResponse = value.responseId !== null || value.outboxMessageId !== null;
    if (hasResponse && (!value.responseId || !value.outboxMessageId)) {
      context.addIssue({ code: "custom", path: ["responseId"], message: "Response records require response and Outbox linkage." });
    }
    if (hasResponse && (value.outcomeCode === "NO_RESPONSE" || value.outcomeCode === "RUN_ABORTED")) {
      context.addIssue({ code: "custom", path: ["outcomeCode"], message: "A response record cannot use a non-response or aborted outcome." });
    }
    if (!hasResponse && value.outcomeCode !== "NO_RESPONSE") {
      context.addIssue({ code: "custom", path: ["outcomeCode"], message: "A response-less completion must use NO_RESPONSE." });
    }
    if (value.errorCode || value.errorCategory || value.retryable !== null) {
      context.addIssue({ code: "custom", path: ["errorCode"], message: "A completed record cannot contain failure fields." });
    }
  }
  if (value.status === "failed") {
    if (!value.errorCode || !value.errorCategory || value.retryable === null) {
      context.addIssue({ code: "custom", path: ["errorCode"], message: "A failed record requires safe error fields." });
    }
    if (value.responseId || value.outboxMessageId || value.outcomeCode) {
      context.addIssue({ code: "custom", path: ["status"], message: "A failed record cannot contain response or outcome fields." });
    }
  }
  if (value.status === "aborted") {
    if (value.outcomeCode !== "RUN_ABORTED") {
      context.addIssue({ code: "custom", path: ["outcomeCode"], message: "An aborted record must use RUN_ABORTED." });
    }
    if (value.responseId || value.outboxMessageId || value.errorCode || value.errorCategory || value.retryable !== null) {
      context.addIssue({ code: "custom", path: ["status"], message: "An aborted record cannot contain response or failure fields." });
    }
  }
  if (value.responseId === null && value.outboxMessageId !== null) {
    context.addIssue({ code: "custom", path: ["outboxMessageId"], message: "Outbox linkage requires responseId." });
  }
});

export const localRunStartCommandSchema = z.strictObject({
  conversationId: UUID,
  sourceTurnId: UUID.optional().nullable(),
  processingBatchId: UUID.optional().nullable(),
  invocationId: UUID.optional().nullable(),
  responseRequestId: UUID.optional().nullable(),
  responseId: UUID.optional().nullable(),
  outboxMessageId: UUID.optional().nullable(),
  channel: localRunChannelSchema,
  workflowType: localRunWorkflowTypeSchema,
  workflowId: UUID,
  workflowVersion: z.number().int().positive().max(10_000),
  route: localRunRouteSchema,
  directive: localRunDirectiveSchema,
  policyCodes: codeList,
  nodePath: pathList,
  versionMetadata: z.unknown(),
}).superRefine((value, context) => {
  if (!value.responseId && !value.responseRequestId && !value.processingBatchId && !value.invocationId) {
    context.addIssue({ code: "custom", path: ["responseId"], message: "A server-owned correlation identity is required." });
  }
  if ((value.responseId === null || value.responseId === undefined) !== (value.outboxMessageId === null || value.outboxMessageId === undefined)) {
    context.addIssue({ code: "custom", path: ["outboxMessageId"], message: "Response and Outbox linkage must be supplied together." });
  }
  try {
    validateNewAgentVersionMetadata(value.versionMetadata);
  } catch {
    context.addIssue({ code: "custom", path: ["versionMetadata"], message: "New local runs require complete version metadata." });
  }
});

export const localRunCompleteCommandSchema = z.strictObject({
  runId: UUID,
  responseRequestId: UUID.optional().nullable(),
  responseId: UUID.optional().nullable(),
  outboxMessageId: UUID.optional().nullable(),
  outcomeCode: localRunOutcomeCodeSchema,
});

export const localRunFailureCommandSchema = z.strictObject({
  runId: UUID,
  errorCode: localRunErrorCodeSchema,
  errorCategory: errorCategorySchema,
  retryable: z.boolean(),
});

export const localRunAbortCommandSchema = z.strictObject({
  runId: UUID,
});

export function deriveLocalRunIdempotencyKey(value) {
  const parsed = localRunStartCommandSchema.parse(value);
  if (parsed.responseId) return `local-run-v1:response:${parsed.responseId}`;
  if (parsed.responseRequestId) return `local-run-v1:request:${parsed.responseRequestId}`;
  if (parsed.processingBatchId) return `local-run-v1:batch:${parsed.processingBatchId}`;
  return `local-run-v1:invocation:${parsed.invocationId}`;
}

export function validateLocalRunRecord(value) {
  return localRunRecordSchema.parse(value);
}

export function validateLocalRunStartCommand(value) {
  return localRunStartCommandSchema.parse(value);
}

export function validateLocalRunCompleteCommand(value) {
  return localRunCompleteCommandSchema.parse(value);
}

export function validateLocalRunFailureCommand(value) {
  return localRunFailureCommandSchema.parse(value);
}

export function validateLocalRunAbortCommand(value) {
  return localRunAbortCommandSchema.parse(value);
}
