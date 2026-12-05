import { END, START, StateGraph } from "@langchain/langgraph";
import { createLoadSafeBatchProjectionNode } from "./nodes/loadSafeBatchProjection.js";
import { createValidateInvocationNode } from "./nodes/validateInvocation.js";
import { recordFoundationResult } from "./nodes/recordFoundationResult.js";
import { FoundationGraphState } from "./state.js";
import { FOUNDATION_GRAPH_NAME, FOUNDATION_NODE_NAMES } from "./version.js";
import { createSafeGraphExport } from "./tracingSafety.js";

export function createFoundationGraph({ batchBoundary, checkpointer = false } = {}) {
  const graph = new StateGraph(FoundationGraphState)
    .addNode("validate_invocation", createValidateInvocationNode())
    .addNode("load_safe_batch_projection", createLoadSafeBatchProjectionNode({ batchBoundary }))
    .addNode("record_foundation_result", recordFoundationResult)
    .addEdge(START, "validate_invocation")
    .addEdge("validate_invocation", "load_safe_batch_projection")
    .addEdge("load_safe_batch_projection", "record_foundation_result")
    .addEdge("record_foundation_result", END);
  return createSafeGraphExport(graph.compile({ checkpointer }));
}

export const foundationGraphMetadata = Object.freeze({
  name: FOUNDATION_GRAPH_NAME,
  nodes: FOUNDATION_NODE_NAMES,
  deterministic: true,
  modelProvider: "not_applicable",
});
