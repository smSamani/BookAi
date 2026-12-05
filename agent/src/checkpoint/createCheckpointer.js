import pg from "pg";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { FoundationGraphError } from "../graph/errors.js";
import { DEFAULT_CHECKPOINT_SCHEMA, validateCheckpointSchema } from "../graph/threadIdentity.js";
import { FOUNDATION_CHECKPOINT_NAMESPACE } from "../graph/version.js";
import { getCheckpointConfig } from "./config.js";

const { Pool } = pg;

function assertPool(pool) {
  if (!pool || typeof pool.query !== "function") {
    throw new FoundationGraphError("AGENT_GRAPH_CHECKPOINTER_INVALID", "A PostgreSQL pool is required.");
  }
}

class FixedNamespacePostgresSaver extends PostgresSaver {
  constructor(pool, namespace, schema) {
    super(pool, undefined, { schema });
    this.namespace = namespace;
  }

  withFixedNamespace(config) {
    return {
      ...config,
      configurable: {
        ...(config?.configurable || {}),
        checkpoint_ns: this.namespace,
      },
    };
  }

  async getTuple(config) {
    return super.getTuple(this.withFixedNamespace(config));
  }

  async *list(config, options) {
    yield* super.list(this.withFixedNamespace(config), options);
  }

  async put(config, checkpoint, metadata, newVersions) {
    return super.put(this.withFixedNamespace(config), checkpoint, metadata, newVersions);
  }

  async putWrites(config, writes, taskId) {
    return super.putWrites(this.withFixedNamespace(config), writes, taskId);
  }
}

export function createPostgresCheckpointer({ pool, schema = DEFAULT_CHECKPOINT_SCHEMA, ownsPool = false, namespace = FOUNDATION_CHECKPOINT_NAMESPACE } = {}) {
  assertPool(pool);
  const normalizedSchema = validateCheckpointSchema(schema);
  if (typeof namespace !== "string" || !/^ifixnow\.[a-z0-9._-]{1,48}$/.test(namespace)) {
    throw new FoundationGraphError("AGENT_GRAPH_CHECKPOINT_NAMESPACE_INVALID", "The checkpoint namespace is invalid.");
  }
  const checkpointer = new FixedNamespacePostgresSaver(
    pool,
    namespace,
    normalizedSchema,
  );
  let closed = false;
  return Object.freeze({
    checkpointer,
    schema: normalizedSchema,
    namespace,
    async setup() {
      if (closed) throw new FoundationGraphError("AGENT_GRAPH_CHECKPOINTER_CLOSED", "The checkpointer is closed.");
      await checkpointer.setup();
    },
    async close() {
      if (closed) return;
      closed = true;
      if (ownsPool && typeof pool.end === "function") await pool.end();
    },
  });
}

export function createOwnedPostgresCheckpointer({ env = process.env, namespace = FOUNDATION_CHECKPOINT_NAMESPACE } = {}) {
  const config = getCheckpointConfig({ env, requireUrl: true });
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 3,
    application_name: "ifixnow-agent-foundation",
  });
  return createPostgresCheckpointer({ pool, schema: config.schema, ownsPool: true, namespace });
}
