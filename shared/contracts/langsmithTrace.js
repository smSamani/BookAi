import { z } from "zod";
import { isoTimestamp } from "./common.js";
import { errorCategorySchema } from "./errors.js";
import {
  LOCAL_RUN_DIRECTIVES,
  LOCAL_RUN_ERROR_CODES,
  LOCAL_RUN_OUTCOME_CODES,
  LOCAL_RUN_STATUSES,
  LOCAL_RUN_WORKFLOW_TYPES,
} from "./localRun.js";
import { agentVersionMetadataSchema, createLegacyUnknownAgentVersionMetadata } from "./agentVersionMetadata.js";

export const LANGSMITH_TRACE_SCHEMA_VERSION = "langsmith-trace-envelope-v2";
export const LANGSMITH_TRACE_ROOT_NAME = "ifixnow.customer_response";
export const LANGSMITH_TRACE_RUN_TYPE = "chain";
export const LANGSMITH_TRACE_MAX_SPANS = 32;
export const LANGSMITH_TRACE_MAX_DEPTH = 8;
export const LANGSMITH_TRACE_MAX_POLICY_CODES = 16;
export const LANGSMITH_AMBIENT_ENABLE_VARIABLES = Object.freeze([
  "LANGSMITH_TRACING",
  "LANGCHAIN_TRACING_V2",
  "LANGSMITH_TRACING_V2",
  "LANGCHAIN_TRACING",
]);

function isTruthyEnvironmentValue(value) {
  return ["true", "1", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());
}

export function getEnabledAmbientLangSmithTracingVariables(env = process.env) {
  return Object.freeze(LANGSMITH_AMBIENT_ENABLE_VARIABLES.filter((name) => isTruthyEnvironmentValue(env?.[name])));
}

const UUID = z.string().uuid();
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_NAME = z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/);
const SAFE_POLICY_CODES = z.array(SAFE_CODE).max(LANGSMITH_TRACE_MAX_POLICY_CODES)
  .superRefine((values, context) => {
    if (new Set(values).size !== values.length) {
      context.addIssue({ code: "custom", message: "Policy codes must be unique." });
    }
  });

export const langSmithTraceStatusSchema = z.enum(LOCAL_RUN_STATUSES);
export const langSmithTraceSpanKindSchema = z.enum(["run", "graph", "node", "tool", "model", "response"]);

export const langSmithTraceSpanSchema = z.strictObject({
  spanId: UUID,
  parentSpanId: UUID.nullable(),
  name: SAFE_NAME,
  kind: langSmithTraceSpanKindSchema,
  status: langSmithTraceStatusSchema,
  startedAt: isoTimestamp,
  completedAt: isoTimestamp.nullable(),
  durationMs: z.number().int().nonnegative().max(2_592_000_000).nullable(),
  outcomeCode: SAFE_CODE.nullable(),
  errorCode: SAFE_CODE.nullable(),
  errorCategory: errorCategorySchema.nullable(),
  retryable: z.boolean().nullable(),
});

export const langSmithTraceEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal(LANGSMITH_TRACE_SCHEMA_VERSION),
  traceId: UUID,
  localRunId: UUID,
  name: z.literal(LANGSMITH_TRACE_ROOT_NAME),
  runType: z.literal(LANGSMITH_TRACE_RUN_TYPE),
  environment: SAFE_NAME,
  channel: z.enum(["whatsapp", "telegram"]),
  route: z.literal("customer_response"),
  workflowType: z.enum(LOCAL_RUN_WORKFLOW_TYPES),
  directive: z.enum(LOCAL_RUN_DIRECTIVES),
  status: langSmithTraceStatusSchema,
  outcomeCode: z.enum(LOCAL_RUN_OUTCOME_CODES).nullable(),
  errorCode: z.enum(LOCAL_RUN_ERROR_CODES).nullable(),
  errorCategory: errorCategorySchema.nullable(),
  retryable: z.boolean().nullable(),
  policyCodes: SAFE_POLICY_CODES,
  versionMetadata: agentVersionMetadataSchema,
  startedAt: isoTimestamp,
  completedAt: isoTimestamp.nullable(),
  durationMs: z.number().int().nonnegative().max(2_592_000_000).nullable(),
  spans: z.array(langSmithTraceSpanSchema).max(LANGSMITH_TRACE_MAX_SPANS),
}).superRefine((value, context) => {
  if (value.traceId !== value.localRunId) {
    context.addIssue({ code: "custom", path: ["traceId"], message: "Trace identity must equal the local run identity." });
  }

  const startedAt = new Date(value.startedAt).getTime();
  const completedAt = value.completedAt ? new Date(value.completedAt).getTime() : null;
  if (completedAt !== null && completedAt < startedAt) {
    context.addIssue({ code: "custom", path: ["completedAt"], message: "Trace completion cannot precede start." });
  }
  if (completedAt === null && value.durationMs !== null) {
    context.addIssue({ code: "custom", path: ["durationMs"], message: "An open trace cannot have a duration." });
  }

  const spans = value.spans;
  const spanIds = new Set();
  const spanById = new Map();
  for (const span of spans) {
    if (spanIds.has(span.spanId)) {
      context.addIssue({ code: "custom", path: ["spans"], message: "Span IDs must be unique." });
    }
    spanIds.add(span.spanId);
    spanById.set(span.spanId, span);
    const spanStartedAt = new Date(span.startedAt).getTime();
    const spanCompletedAt = span.completedAt ? new Date(span.completedAt).getTime() : null;
    if (spanCompletedAt !== null && spanCompletedAt < spanStartedAt) {
      context.addIssue({ code: "custom", path: ["spans"], message: "A span cannot complete before it starts." });
    }
    if (spanCompletedAt === null && span.durationMs !== null) {
      context.addIssue({ code: "custom", path: ["spans"], message: "An open span cannot have a duration." });
    }
    if (span.parentSpanId === span.spanId) {
      context.addIssue({ code: "custom", path: ["spans"], message: "A span cannot parent itself." });
    }
  }

  function depth(span, seen = new Set()) {
    if (seen.has(span.spanId)) return Infinity;
    if (!span.parentSpanId) return 1;
    if (span.parentSpanId === value.traceId) return 2;
    const parent = spanById.get(span.parentSpanId);
    if (!parent) return Infinity;
    seen.add(span.spanId);
    return 1 + depth(parent, seen);
  }

  for (const span of spans) {
    if (span.parentSpanId && span.parentSpanId !== value.traceId && !spanById.has(span.parentSpanId)) {
      context.addIssue({ code: "custom", path: ["spans"], message: "Every span parent must be present in the envelope." });
    }
    if (depth(span) > LANGSMITH_TRACE_MAX_DEPTH) {
      context.addIssue({ code: "custom", path: ["spans"], message: "Trace span depth is too large." });
    }
  }
});

export function validateLangSmithTraceEnvelope(value) {
  return langSmithTraceEnvelopeSchema.parse(value);
}

export { createLegacyUnknownAgentVersionMetadata };
