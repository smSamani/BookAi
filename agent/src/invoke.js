import { createFoundationGraph } from "./graph/graph.js";
import { safeFoundationError, foundationFailure } from "./graph/errors.js";
import { createInitialFoundationState, projectFoundationResult } from "./graph/state.js";
import { createCheckpointConfig } from "./graph/threadIdentity.js";
import { FOUNDATION_GRAPH_VERSION } from "./graph/version.js";
import { invokeGraphSafely } from "./graph/tracingSafety.js";

export async function invokeFoundationGraph({
  conversationId,
  processingBatchId,
  batchBoundary,
  checkpointer = false,
  graph,
  invocationId,
} = {}) {
  const initialState = createInitialFoundationState({ conversationId, processingBatchId, invocationId });
  const compiledGraph = graph || createFoundationGraph({ batchBoundary, checkpointer });
  const config = createCheckpointConfig(initialState.conversationId);
  try {
    const output = await invokeGraphSafely(compiledGraph, initialState, config);
    return projectFoundationResult(output);
  } catch (error) {
    const safe = safeFoundationError(error);
    return Object.freeze({
      ok: false,
      graphVersion: FOUNDATION_GRAPH_VERSION,
      invocationId: initialState.invocationId,
      conversationId: initialState.conversationId,
      processingBatchId: initialState.processingBatchId,
      threadId: initialState.threadId,
      inputStatus: "failed",
      inboundMessageIds: [],
      policyCodes: [],
      error: foundationFailure(safe),
    });
  }
}
