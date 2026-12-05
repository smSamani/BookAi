import pg from "pg";
import { getDatabaseConfig } from "./config.js";

const { Pool } = pg;

export function createDatabasePool({ purpose = "migration", env = process.env, config, applicationName } = {}) {
  const databaseConfig = config || getDatabaseConfig({ purpose, env });
  return new Pool({
    connectionString: databaseConfig.connectionString,
    max: databaseConfig.max,
    connectionTimeoutMillis: databaseConfig.connectionTimeoutMillis,
    idleTimeoutMillis: databaseConfig.idleTimeoutMillis,
    ssl: databaseConfig.ssl,
    application_name: applicationName || (purpose === "runtime" ? "ifixnow-db-runtime" : "ifixnow-db-migration"),
  });
}
