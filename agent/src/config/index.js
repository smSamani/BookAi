import { FoundationGraphError } from "../graph/errors.js";
import { DEFAULT_CHECKPOINT_SCHEMA, validateCheckpointSchema } from "../graph/threadIdentity.js";
import { resolveIntentClassifierConfig } from "../classification/config.js";
import { resolveToolGatewayConfig } from "../tools/config.js";
import { resolveBookingFlowConfig } from "../booking/config.js";
import { resolveStatusFlowConfig } from "../status/config.js";
import { resolveRepairGuidanceConfig } from "../guidance/config.js";
import { resolveCustomerResponseConfig } from "../response/config.js";
import { assertAmbientTracingSafe } from "../graph/tracingSafety.js";

function parseBoolean(value, fieldName, defaultValue) {
  if (value === undefined || value === "") return defaultValue;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new FoundationGraphError("AGENT_GRAPH_CONFIG_INVALID", `${fieldName} must be true or false.`);
}

export function getAgentConfig({ env = process.env, requireCheckpointUrl = false } = {}) {
  assertAmbientTracingSafe({ env });
  const checkpointDatabaseUrl = String(env.LANGGRAPH_CHECKPOINT_DATABASE_URL || "").trim();
  if (requireCheckpointUrl && !checkpointDatabaseUrl) {
    throw new FoundationGraphError(
      "AGENT_GRAPH_CHECKPOINTER_UNCONFIGURED",
      "An explicit checkpoint database URL is required for this operation.",
    );
  }

  const config = {
    graphEnabled: parseBoolean(env.AGENT_GRAPH_ENABLED, "AGENT_GRAPH_ENABLED", false),
    checkpointSchema: validateCheckpointSchema(env.LANGGRAPH_CHECKPOINT_SCHEMA || DEFAULT_CHECKPOINT_SCHEMA),
    checkpointSetupEnabled: parseBoolean(
      env.LANGGRAPH_CHECKPOINT_SETUP_ENABLED,
      "LANGGRAPH_CHECKPOINT_SETUP_ENABLED",
      false,
    ),
    studioTracingEnabled: parseBoolean(env.LANGGRAPH_STUDIO_TRACING, "LANGGRAPH_STUDIO_TRACING", false),
    checkpointDatabaseConfigured: Boolean(checkpointDatabaseUrl),
    intentClassifier: resolveIntentClassifierConfig({ env }),
    toolGateway: resolveToolGatewayConfig({ env }),
    bookingFlow: resolveBookingFlowConfig({ env }),
    statusFlow: resolveStatusFlowConfig({ env }),
    repairGuidance: resolveRepairGuidanceConfig({ env }),
    customerResponse: resolveCustomerResponseConfig({ env }),
  };

  Object.defineProperty(config, "checkpointDatabaseUrl", {
    value: checkpointDatabaseUrl,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return Object.freeze(config);
}
