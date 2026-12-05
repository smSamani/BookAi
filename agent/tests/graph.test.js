import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { invokeFoundationGraph } from "../src/invoke.js";
import { createFoundationGraph, foundationGraphMetadata } from "../src/graph/graph.js";
import { FoundationGraphError } from "../src/graph/errors.js";
import { createCheckpointConfig } from "../src/graph/threadIdentity.js";
import { assertFoundationState, createInitialFoundationState } from "../src/graph/state.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const messageIds = [
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
];

function createBoundary() {
  return {
    async readReadyForAgentBatch(input) {
      return {
        ...input,
        status: "ready_for_agent",
        messageIds,
        safeBatchProjection: {
          messageCount: 2,
          firstMessageAt: "2026-08-05T10:00:00.000Z",
          lastMessageAt: "2026-08-05T10:00:01.000Z",
        },
      };
    },
  };
}

describe("P5-T01 deterministic foundation graph", () => {
  test("runs the explicit graph without a model, provider, or business write", async () => {
    const result = await invokeFoundationGraph({
      conversationId,
      processingBatchId,
      batchBoundary: createBoundary(),
    });

    assert.equal(result.ok, true);
    assert.equal(result.inputStatus, "foundation_complete");
    assert.deepEqual(result.inboundMessageIds, messageIds);
    assert.deepEqual(result.policyCodes, [
      "foundation.invocation_validated",
      "foundation.batch_projection_loaded",
      "foundation.complete",
    ]);
    assert.equal(foundationGraphMetadata.deterministic, true);
    assert.equal(foundationGraphMetadata.modelProvider, "not_applicable");
    assert.deepEqual(createCheckpointConfig(conversationId), {
      configurable: {
        thread_id: "conv_11111111-1111-4111-8111-111111111111",
        checkpoint_ns: "ifixnow.foundation.v1",
      },
    });
  });

  test("returns a stable safe failure when the batch is not ready", async () => {
    const graph = createFoundationGraph({
      batchBoundary: {
        async readReadyForAgentBatch() {
          throw new FoundationGraphError("AGENT_GRAPH_BATCH_NOT_READY", "The fixture batch is not ready.");
        },
      },
    });
    const result = await invokeFoundationGraph({ conversationId, processingBatchId, graph });
    assert.equal(result.ok, false);
    assert.equal(result.inputStatus, "failed");
    assert.deepEqual(result.error, {
      code: "AGENT_GRAPH_BATCH_NOT_READY",
      retryable: false,
    });
    assert.equal("message" in result.error, false);
  });

  test("rejects unsupported graph versions before execution", () => {
    const state = createInitialFoundationState({ conversationId, processingBatchId });
    assert.throws(
      () => assertFoundationState({ ...state, graphVersion: "unapproved-version" }),
      (error) => error.code === "AGENT_GRAPH_INPUT_INVALID",
    );
  });
});
