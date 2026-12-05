import { randomUUID } from "node:crypto";
import { z } from "zod";
import { StateSchema } from "@langchain/langgraph";
import { FoundationGraphError } from "./errors.js";
import { assertDerivedThreadId, assertInternalUuid, deriveThreadId } from "./threadIdentity.js";
import { FOUNDATION_GRAPH_VERSION } from "./version.js";

const SAFE_CODE = z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/);
const UUID = z.string().uuid();
const ISO_TIMESTAMP = z.string().datetime({ offset: true });

export const SafeBatchProjectionSchema = z.object({
  messageCount: z.number().int().min(1).max(500),
  firstMessageAt: ISO_TIMESTAMP,
  lastMessageAt: ISO_TIMESTAMP,
}).strict();

export const FoundationErrorSchema = z.object({
  code: z.string().regex(/^AGENT_GRAPH_[A-Z0-9_]{2,70}$/),
  retryable: z.boolean(),
}).strict();

export const FoundationInvocationSchema = z.object({
  conversationId: UUID,
  processingBatchId: UUID,
}).strict();

export const FoundationStateSchema = z.object({
  graphVersion: z.literal(FOUNDATION_GRAPH_VERSION),
  invocationId: UUID,
  conversationId: UUID,
  threadId: z.string().regex(/^conv_[0-9a-f-]{36}$/),
  processingBatchId: UUID,
  inboundMessageIds: z.array(UUID).max(500).refine((values) => new Set(values).size === values.length, "message IDs must be unique"),
  inputStatus: z.enum(["received", "validated", "batch_loaded", "foundation_complete", "failed"]),
  safeBatchProjection: SafeBatchProjectionSchema.optional(),
  policyCodes: z.array(SAFE_CODE).max(32),
  error: FoundationErrorSchema.optional(),
}).strict();

export const FoundationGraphState = new StateSchema({
  graphVersion: z.literal(FOUNDATION_GRAPH_VERSION),
  invocationId: UUID,
  conversationId: UUID,
  threadId: z.string().regex(/^conv_[0-9a-f-]{36}$/),
  processingBatchId: UUID,
  inboundMessageIds: z.array(UUID).max(500).default(() => []),
  inputStatus: z.enum(["received", "validated", "batch_loaded", "foundation_complete", "failed"]),
  safeBatchProjection: SafeBatchProjectionSchema.optional(),
  policyCodes: z.array(SAFE_CODE).max(32).default(() => []),
  error: FoundationErrorSchema.optional(),
});

function uniqueCodes(codes = [], nextCode) {
  return [...new Set([...codes, nextCode])];
}

export function createInitialFoundationState({ conversationId, processingBatchId, invocationId = randomUUID() } = {}) {
  const input = FoundationInvocationSchema.safeParse({ conversationId, processingBatchId });
  if (!input.success) throw new FoundationGraphError("AGENT_GRAPH_INPUT_INVALID", "Foundation graph identifiers are invalid.");
  const normalizedConversationId = assertInternalUuid(input.data.conversationId, "conversationId");
  const normalizedBatchId = assertInternalUuid(input.data.processingBatchId, "processingBatchId");
  const normalizedInvocationId = assertInternalUuid(invocationId, "invocationId");
  return FoundationStateSchema.parse({
    graphVersion: FOUNDATION_GRAPH_VERSION,
    invocationId: normalizedInvocationId,
    conversationId: normalizedConversationId,
    threadId: deriveThreadId(normalizedConversationId),
    processingBatchId: normalizedBatchId,
    inboundMessageIds: [],
    inputStatus: "received",
    policyCodes: [],
  });
}

export function assertFoundationState(state) {
  const parsed = FoundationStateSchema.safeParse(state);
  if (!parsed.success) throw new FoundationGraphError("AGENT_GRAPH_INPUT_INVALID", "Foundation graph state is invalid.");
  assertDerivedThreadId(parsed.data.threadId, parsed.data.conversationId);
  return parsed.data;
}

export function addPolicyCode(codes, code) {
  return uniqueCodes(codes, code);
}

export function projectFoundationResult(state) {
  const parsed = FoundationStateSchema.parse(state);
  return Object.freeze({
    ok: parsed.inputStatus === "foundation_complete",
    graphVersion: parsed.graphVersion,
    invocationId: parsed.invocationId,
    conversationId: parsed.conversationId,
    processingBatchId: parsed.processingBatchId,
    threadId: parsed.threadId,
    inputStatus: parsed.inputStatus,
    inboundMessageIds: [...parsed.inboundMessageIds],
    safeBatchProjection: parsed.safeBatchProjection ? { ...parsed.safeBatchProjection } : undefined,
    policyCodes: [...parsed.policyCodes],
    ...(parsed.error ? { error: { ...parsed.error } } : {}),
  });
}
