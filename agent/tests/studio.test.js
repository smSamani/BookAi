import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, test } from "node:test";
import { foundationGraph, studioSmokeInput } from "../src/studio.js";

describe("local LangGraph Studio configuration", () => {
  test("loads the checked-in graph export with a local synthetic boundary", async () => {
    const manifest = JSON.parse(await readFile(new URL("../../langgraph.json", import.meta.url), "utf8"));
    assert.deepEqual(manifest.graphs, { ifixnow_foundation: "./agent/src/studio.js:foundationGraph" });
    const result = await foundationGraph.invoke({
      graphVersion: "ifixnow-customer-agent-foundation-v1",
      invocationId: "44444444-4444-4444-8444-444444444444",
      conversationId: studioSmokeInput.conversationId,
      threadId: "conv_11111111-1111-4111-8111-111111111111",
      processingBatchId: studioSmokeInput.processingBatchId,
      inboundMessageIds: [],
      inputStatus: "received",
      policyCodes: [],
    }, { configurable: { thread_id: "conv_11111111-1111-4111-8111-111111111111", checkpoint_ns: "ifixnow.foundation.v1" } });
    assert.equal(result.inputStatus, "foundation_complete");
    assert.equal(process.env.LANGSMITH_API_KEY || "", "");
  });
});
