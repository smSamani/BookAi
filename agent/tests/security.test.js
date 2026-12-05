import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createCheckpointConfig, deriveThreadId, assertDerivedThreadId } from "../src/graph/threadIdentity.js";

const validConversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("P5-T01 identifier security", () => {
  test("derives an opaque server-owned thread ID in a fixed namespace", () => {
    assert.equal(deriveThreadId(validConversationId), "conv_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    assert.deepEqual(createCheckpointConfig(validConversationId), {
      configurable: {
        thread_id: "conv_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        checkpoint_ns: "ifixnow.foundation.v1",
      },
    });
    assert.equal(assertDerivedThreadId("conv_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", validConversationId), "conv_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  });

  test("rejects caller-controlled namespaces, paths, phones, and prototype-like identifiers", () => {
    const malicious = [
      "__proto__",
      "constructor",
      "prototype",
      "*",
      "**",
      "../conversation",
      "../../etc/passwd",
      "conversation:*",
      "[abc]",
      "${process.env.SECRET}",
      "+15555550123",
      "",
      "a".repeat(300),
    ];
    for (const value of malicious) assert.throws(() => deriveThreadId(value));
    assert.throws(() => assertDerivedThreadId("conv_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"));
    assert.throws(() => assertDerivedThreadId("caller-thread", validConversationId));
  });
});
