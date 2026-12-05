import { addPolicyCode } from "../state.js";
import { FOUNDATION_POLICY_CODES } from "../version.js";

export function createLoadSafeBatchProjectionNode({ batchBoundary } = {}) {
  if (!batchBoundary || typeof batchBoundary.readReadyForAgentBatch !== "function") {
    throw new TypeError("A ready_for_agent batch boundary is required.");
  }
  return async function loadSafeBatchProjection(state) {
    const projection = await batchBoundary.readReadyForAgentBatch({
      conversationId: state.conversationId,
      processingBatchId: state.processingBatchId,
    });
    return {
      inputStatus: "batch_loaded",
      inboundMessageIds: [...projection.messageIds],
      safeBatchProjection: { ...projection.safeBatchProjection },
      policyCodes: addPolicyCode(state.policyCodes, FOUNDATION_POLICY_CODES.BATCH_PROJECTION_LOADED),
    };
  };
}
