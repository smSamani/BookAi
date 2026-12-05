import { BOOKING_CHECKPOINT_NAMESPACE, FOUNDATION_CHECKPOINT_NAMESPACE, GUIDANCE_CHECKPOINT_NAMESPACE, STATUS_CHECKPOINT_NAMESPACE } from "./version.js";
import { FoundationGraphError } from "./errors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const THREAD_PATTERN = /^conv_[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SCHEMA_PATTERN = /^langgraph_checkpoint(?:_[a-f0-9]{8,32})?$/;

export function assertInternalUuid(value, fieldName = "identifier") {
  if (typeof value !== "string" || value.length > 64 || !UUID_PATTERN.test(value)) {
    throw new FoundationGraphError("AGENT_GRAPH_INPUT_INVALID", `${fieldName} must be an opaque internal UUID.`);
  }
  return value.toLowerCase();
}

export function deriveThreadId(conversationId) {
  const normalized = assertInternalUuid(conversationId, "conversationId");
  return `conv_${normalized}`;
}

export function assertDerivedThreadId(threadId, conversationId) {
  const expected = deriveThreadId(conversationId);
  if (typeof threadId !== "string" || !THREAD_PATTERN.test(threadId) || threadId !== expected) {
    throw new FoundationGraphError("AGENT_GRAPH_INPUT_INVALID", "thread_id must be derived from conversationId.");
  }
  return threadId;
}

export function createCheckpointConfig(conversationId) {
  return Object.freeze({
    configurable: Object.freeze({
      thread_id: deriveThreadId(conversationId),
      checkpoint_ns: FOUNDATION_CHECKPOINT_NAMESPACE,
    }),
  });
}

export function createBookingCheckpointConfig(conversationId) {
  return Object.freeze({
    configurable: Object.freeze({
      thread_id: deriveThreadId(conversationId),
      checkpoint_ns: BOOKING_CHECKPOINT_NAMESPACE,
    }),
  });
}

export function createStatusCheckpointConfig(conversationId) {
  return Object.freeze({
    configurable: Object.freeze({
      thread_id: deriveThreadId(conversationId),
      checkpoint_ns: STATUS_CHECKPOINT_NAMESPACE,
    }),
  });
}

export function createGuidanceCheckpointConfig(conversationId) {
  return Object.freeze({
    configurable: Object.freeze({
      thread_id: deriveThreadId(conversationId),
      checkpoint_ns: GUIDANCE_CHECKPOINT_NAMESPACE,
    }),
  });
}

export function validateCheckpointSchema(schema) {
  const value = String(schema || "").trim().toLowerCase();
  if (!SCHEMA_PATTERN.test(value) || value.length > 63) {
    throw new FoundationGraphError("AGENT_GRAPH_CHECKPOINT_CONFIG_INVALID", "The checkpoint schema is invalid.");
  }
  return value;
}

export const DEFAULT_CHECKPOINT_SCHEMA = "langgraph_checkpoint";
export const checkpointSchemaPattern = SCHEMA_PATTERN;
