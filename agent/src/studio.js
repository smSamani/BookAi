import { createFoundationGraph } from "./graph/graph.js";

const STUDIO_CONVERSATION_ID = "11111111-1111-4111-8111-111111111111";
const STUDIO_BATCH_ID = "22222222-2222-4222-8222-222222222222";
const STUDIO_MESSAGE_ID = "33333333-3333-4333-8333-333333333333";

const localSyntheticBoundary = Object.freeze({
  async readReadyForAgentBatch({ conversationId, processingBatchId }) {
    return Object.freeze({
      conversationId,
      processingBatchId,
      status: "ready_for_agent",
      messageIds: Object.freeze([STUDIO_MESSAGE_ID]),
      safeBatchProjection: Object.freeze({
        messageCount: 1,
        firstMessageAt: "2026-01-01T00:00:00.000Z",
        lastMessageAt: "2026-01-01T00:00:00.000Z",
      }),
    });
  },
});

export const foundationGraph = createFoundationGraph({
  batchBoundary: localSyntheticBoundary,
  checkpointer: false,
});

export const studioSmokeInput = Object.freeze({
  conversationId: STUDIO_CONVERSATION_ID,
  processingBatchId: STUDIO_BATCH_ID,
});
