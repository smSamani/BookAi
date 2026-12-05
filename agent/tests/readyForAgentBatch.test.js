import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { createReadyForAgentBatchAdapter } from "../src/integration/readyForAgentBatch.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const messageId = "33333333-3333-4333-8333-333333333333";

function repositories({ status = "ready_for_agent", batchConversationId = conversationId, messageCount = 1 } = {}) {
  return {
    conversationRepository: {
      async findConversationById(id) {
        return id === conversationId ? { id } : undefined;
      },
    },
    conversationProcessingRepository: {
      async findBatchById() {
        return { id: processingBatchId, conversationId: batchConversationId, status, messageCount };
      },
      async listBatchMessages() {
        return [{ messageId, receivedAt: "2026-08-05T10:00:00.000Z" }];
      },
    },
  };
}

describe("ready_for_agent boundary", () => {
  test("reads an ordered safe projection without exposing message content", async () => {
    const adapter = createReadyForAgentBatchAdapter(repositories());
    const result = await adapter.readReadyForAgentBatch({ conversationId, processingBatchId });
    assert.deepEqual(result, {
      conversationId,
      processingBatchId,
      status: "ready_for_agent",
      messageIds: [messageId],
      safeBatchProjection: {
        messageCount: 1,
        firstMessageAt: "2026-08-05T10:00:00.000Z",
        lastMessageAt: "2026-08-05T10:00:00.000Z",
      },
    });
    assert.equal("body" in result, false);
    assert.equal("text" in result, false);
  });

  test("rejects non-ready, cross-conversation, incomplete, and duplicate membership", async () => {
    await assert.rejects(
      createReadyForAgentBatchAdapter(repositories({ status: "processing" })).readReadyForAgentBatch({ conversationId, processingBatchId }),
      { code: "AGENT_GRAPH_BATCH_NOT_READY" },
    );
    await assert.rejects(
      createReadyForAgentBatchAdapter(repositories({ batchConversationId: randomUUID() })).readReadyForAgentBatch({ conversationId, processingBatchId }),
      { code: "AGENT_GRAPH_SCOPE_MISMATCH" },
    );
    await assert.rejects(
      createReadyForAgentBatchAdapter(repositories({ messageCount: 2 })).readReadyForAgentBatch({ conversationId, processingBatchId }),
      { code: "AGENT_GRAPH_MEMBERSHIP_MISSING" },
    );
  });
});
