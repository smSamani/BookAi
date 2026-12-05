import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getAgentConfig } from "../src/config/index.js";
import { getCheckpointConfig } from "../src/checkpoint/config.js";
import { setupPostgresCheckpointer } from "../src/checkpoint/setup.js";

describe("LangGraph checkpoint configuration", () => {
  test("is disabled by default and never falls back to DATABASE_URL", () => {
    const config = getAgentConfig({ env: { DATABASE_URL: "postgresql://not-used" } });
    assert.equal(config.graphEnabled, false);
    assert.equal(config.checkpointDatabaseConfigured, false);
    assert.equal("checkpointDatabaseUrl" in config, true);
    assert.equal(config.checkpointDatabaseUrl, "");
    assert.equal(getCheckpointConfig({ env: {} }).databaseConfigured, false);
  });

  test("requires explicit setup and validates booleans and schema names", async () => {
    assert.throws(
      () => getAgentConfig({ env: { LANGGRAPH_CHECKPOINT_SCHEMA: "public;drop" } }),
      { code: "AGENT_GRAPH_CHECKPOINT_CONFIG_INVALID" },
    );
    assert.throws(
      () => getAgentConfig({ env: { LANGGRAPH_CHECKPOINT_SETUP_ENABLED: "yes" } }),
      { code: "AGENT_GRAPH_CONFIG_INVALID" },
    );
    await assert.rejects(
      setupPostgresCheckpointer({ env: { LANGGRAPH_CHECKPOINT_DATABASE_URL: "postgresql://fixture" } }),
      { code: "AGENT_GRAPH_CHECKPOINT_SETUP_DISABLED" },
    );
    await assert.rejects(
      setupPostgresCheckpointer({ env: { LANGGRAPH_CHECKPOINT_SETUP_ENABLED: "true" } }),
      { code: "AGENT_GRAPH_CHECKPOINTER_UNCONFIGURED" },
    );
  });
});
