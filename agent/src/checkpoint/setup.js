import { FoundationGraphError } from "../graph/errors.js";
import { createOwnedPostgresCheckpointer } from "./createCheckpointer.js";
import { getAgentConfig } from "../config/index.js";

export async function setupPostgresCheckpointer({ env = process.env } = {}) {
  const config = getAgentConfig({ env, requireCheckpointUrl: true });
  if (!config.checkpointSetupEnabled) {
    throw new FoundationGraphError(
      "AGENT_GRAPH_CHECKPOINT_SETUP_DISABLED",
      "Checkpoint setup requires LANGGRAPH_CHECKPOINT_SETUP_ENABLED=true.",
    );
  }
  const handle = createOwnedPostgresCheckpointer({ env });
  try {
    await handle.setup();
    return Object.freeze({ schema: handle.schema });
  } finally {
    await handle.close();
  }
}
