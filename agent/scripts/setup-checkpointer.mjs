import { setupPostgresCheckpointer } from "../src/checkpoint/setup.js";

try {
  const result = await setupPostgresCheckpointer();
  console.log(`LangGraph checkpoint setup completed for schema ${result.schema}.`);
} catch (error) {
  const code = typeof error?.code === "string" ? error.code : "AGENT_GRAPH_CHECKPOINT_SETUP_FAILED";
  console.error(code);
  process.exitCode = 1;
}
