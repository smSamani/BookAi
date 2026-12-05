import { createDatabasePool } from "./pool.js";
import { quoteIdentifier, runMigrations } from "./migrationRunner.js";
import {
  assertGeneratedTestSchema,
  assertSafeDestructiveSql,
  createTestSchemaName,
  getTestDatabaseConfig,
  TestDatabaseSafetyError,
} from "./testSafety.js";

async function verifyDatabaseIdentity(rawPool, config) {
  const result = await rawPool.query("SELECT current_database() AS database_name, current_user AS database_user");
  const row = result.rows[0] || {};
  if (String(row.database_name || "").toLowerCase() !== String(config.databaseName).toLowerCase()) {
    throw new TestDatabaseSafetyError("The connected database identity does not match TEST_DATABASE_URL.", "test_database_identity_mismatch");
  }
  return { databaseName: row.database_name, databaseUser: row.database_user };
}

async function verifySchemaOwner(rawPool, schema, { allowMissing = false } = {}) {
  const result = await rawPool.query(
    `SELECT n.nspname AS schema_name, pg_get_userbyid(n.nspowner) AS owner_name, current_user AS current_user
     FROM pg_namespace n WHERE n.nspname = $1`,
    [schema],
  );
  const row = result.rows[0];
  if (!row && allowMissing) return null;
  if (!row) throw new TestDatabaseSafetyError("The generated test schema does not exist.", "test_schema_missing");
  if (row.owner_name !== row.current_user) {
    throw new TestDatabaseSafetyError("The generated test schema is not owned by the test connection user.", "test_schema_owner_mismatch");
  }
  return row;
}

function schemaPool(rawPool, schema) {
  assertGeneratedTestSchema(schema);
  return {
    async connect() {
      const client = await rawPool.connect();
      try {
        await client.query(`SET search_path TO ${quoteIdentifier(schema)}`);
        return client;
      } catch (error) {
        client.release();
        throw error;
      }
    },
    async query(textOrConfig, values) {
      const client = await this.connect();
      try {
        return await client.query(textOrConfig, values);
      } finally {
        client.release();
      }
    },
    async end() {
      return rawPool.end();
    },
  };
}

export async function dropGeneratedTestSchema({ rawPool, schema } = {}) {
  assertSafeDestructiveSql(`DROP SCHEMA "${schema}" CASCADE`, schema);
  const existing = await verifySchemaOwner(rawPool, schema, { allowMissing: true });
  if (!existing) return false;
  await rawPool.query(`DROP SCHEMA ${quoteIdentifier(schema)} CASCADE`);
  return true;
}

async function openManagedDatabase({ env, schema, migrate = false, migrationDirectory } = {}) {
  const config = getTestDatabaseConfig({ env });
  assertGeneratedTestSchema(schema);
  const rawPool = createDatabasePool({ purpose: "test", env, config });
  let closed = false;
  let cleaned = false;
  try {
    const identity = await verifyDatabaseIdentity(rawPool, config);
    await verifySchemaOwner(rawPool, schema);
    const pool = schemaPool(rawPool, schema);
    if (migrate) await runMigrations({ pool, schema, directory: migrationDirectory });

    async function close({ dropSchema = false } = {}) {
      if (closed) return;
      let failure;
      try {
        if (dropSchema && !cleaned) {
          await dropGeneratedTestSchema({ rawPool, schema });
          cleaned = true;
        }
      } catch (error) {
        failure = error;
      } finally {
        closed = true;
        await rawPool.end().catch((error) => {
          if (!failure) failure = error;
        });
      }
      if (failure) throw failure;
    }

    async function cleanup() {
      if (cleaned) return;
      if (closed) {
        const reopened = await openManagedDatabase({ env, schema, migrate: false });
        await reopened.cleanup();
        cleaned = true;
        return;
      }
      let failure;
      try {
        await dropGeneratedTestSchema({ rawPool, schema });
        cleaned = true;
      } catch (error) {
        failure = error;
      } finally {
        closed = true;
        await rawPool.end().catch((error) => {
          if (!failure) failure = error;
        });
      }
      if (failure) throw failure;
    }

    return Object.freeze({
      config,
      identity,
      schema,
      pool,
      rawPool,
      close,
      cleanup,
    });
  } catch (error) {
    let cleanupError;
    try {
      await dropGeneratedTestSchema({ rawPool, schema });
    } catch (candidate) {
      cleanupError = candidate;
    } finally {
      await rawPool.end().catch((candidate) => {
        cleanupError ||= candidate;
      });
    }
    if (cleanupError && error && typeof error === "object") error.cleanupError = cleanupError;
    throw error;
  }
}

export async function createIsolatedTestDatabase({ env = process.env, migrationDirectory } = {}) {
  const config = getTestDatabaseConfig({ env });
  const schema = createTestSchemaName();
  const rawPool = createDatabasePool({ purpose: "test", env, config });
  let initialPoolClosed = false;
  try {
    const identity = await verifyDatabaseIdentity(rawPool, config);
    await rawPool.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);
    await rawPool.end();
    initialPoolClosed = true;
    const opened = await openManagedDatabase({ env, schema, migrate: true, migrationDirectory });
    return Object.freeze({ ...opened, identity });
  } catch (error) {
    let cleanupError;
    if (!initialPoolClosed) {
      try {
        await dropGeneratedTestSchema({ rawPool, schema });
      } catch (candidate) {
        cleanupError = candidate;
      } finally {
        await rawPool.end().catch((candidate) => {
          cleanupError ||= candidate;
        });
      }
    }
    if (cleanupError && error && typeof error === "object") error.cleanupError = cleanupError;
    throw error;
  }
}

export async function openExistingTestDatabase({ env = process.env, schema } = {}) {
  return openManagedDatabase({ env, schema, migrate: false });
}

export async function probeTestDatabase({ env = process.env } = {}) {
  let config;
  try {
    config = getTestDatabaseConfig({ env });
  } catch (error) {
    return { available: false, reason: error.code || "test_database_configuration_invalid", error };
  }
  const rawPool = createDatabasePool({ purpose: "test", env, config });
  try {
    const identity = await verifyDatabaseIdentity(rawPool, config);
    return { available: true, config, identity };
  } catch (error) {
    return { available: false, reason: "safe_test_database_unavailable", error };
  } finally {
    await rawPool.end().catch(() => undefined);
  }
}
