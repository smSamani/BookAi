import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { getAgentConfig } from "../src/config/index.js";
import { assertAmbientTracingSafe } from "../src/graph/tracingSafety.js";

const REPOSITORY_ROOT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/u, "");

describe("P8-T02 Agent graph tracing safety", () => {
  it("rejects every supported ambient tracing enable variable", () => {
    for (const variable of ["LANGSMITH_TRACING", "LANGCHAIN_TRACING_V2", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING"]) {
      assert.throws(
        () => assertAmbientTracingSafe({ env: { [variable]: "true" } }),
        (error) => error.code === "AGENT_GRAPH_AMBIENT_TRACING_UNSAFE",
      );
    }
  });

  it("rejects unsafe ambient tracing during Agent configuration", () => {
    assert.throws(
      () => getAgentConfig({ env: { NODE_ENV: "test", LANGSMITH_TRACING: "true" } }),
      (error) => error.code === "AGENT_GRAPH_AMBIENT_TRACING_UNSAFE"
        && !String(error.message).includes("LANGSMITH_TRACING"),
    );
  });

  it("blocks an actual compiled graph before LangChain can export state", () => {
    const script = `
      globalThis.fetch = () => {
        process.stdout.write("NETWORK_TRAP");
        throw new Error("NETWORK_TRAP");
      };
      const { foundationGraph, studioSmokeInput } = await import(${JSON.stringify(`${REPOSITORY_ROOT}/agent/src/studio.js`)});
      try {
        await foundationGraph.invoke({
          graphVersion: "ifixnow-customer-agent-foundation-v1",
          invocationId: "44444444-4444-4444-8444-444444444444",
          conversationId: studioSmokeInput.conversationId,
          threadId: "conv_11111111-1111-4111-8111-111111111111",
          processingBatchId: studioSmokeInput.processingBatchId,
          inboundMessageIds: [],
          inputStatus: "received",
          policyCodes: [],
        }, { configurable: { thread_id: "conv_11111111-1111-4111-8111-111111111111", checkpoint_ns: "ifixnow.foundation.v1" } });
        process.stdout.write("UNEXPECTED_GRAPH_SUCCESS");
        process.exitCode = 1;
      } catch (error) {
        process.stdout.write(JSON.stringify({ code: error.code }));
      }
    `;
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval", script], {
      cwd: REPOSITORY_ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        LANGSMITH_TRACING: "true",
        LANGCHAIN_TRACING_V2: "true",
        LANGSMITH_TRACING_V2: "false",
        LANGCHAIN_TRACING: "false",
        LANGSMITH_API_KEY: "synthetic-fixture",
        LANGSMITH_PROJECT: "ambient-project",
        AGENT_LANGSMITH_TRACING_ENABLED: "false",
      },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /AGENT_GRAPH_AMBIENT_TRACING_UNSAFE/u);
    assert.doesNotMatch(result.stdout, /NETWORK_TRAP|UNEXPECTED_GRAPH_SUCCESS|ambient-project|synthetic-fixture/u);
  });
});
