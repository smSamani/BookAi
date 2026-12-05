import { getAgentConfig } from "../config/index.js";

export function getCheckpointConfig({ env = process.env, requireUrl = false } = {}) {
  const config = getAgentConfig({ env, requireCheckpointUrl: requireUrl });
  const result = {
    schema: config.checkpointSchema,
    databaseConfigured: config.checkpointDatabaseConfigured,
  };
  Object.defineProperty(result, "databaseUrl", {
    value: config.checkpointDatabaseUrl,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return Object.freeze(result);
}
