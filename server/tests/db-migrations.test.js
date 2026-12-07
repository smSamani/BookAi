import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { getDatabaseConfig } from "../db/config.js";
import { createIsolatedTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { MIGRATION_DIRECTORY, discoverMigrations, getMigrationStatus, planMigrations, runMigrations } from "../db/migrationRunner.js";

const migrationFiles = [
  "0001_create_migration_metadata.sql",
  "0002_create_core_booking_schema.sql",
  "0003_create_message_and_settings_schema.sql",
  "0004_staff_authentication.sql",
  "0005_service_identities.sql",
  "0006_messaging_persistence.sql",
  "0007_unlinked_messaging_identity.sql",
  "0008_outbound_delivery_prerequisites.sql",
  "0009_conversation_processing.sql",
  "0010_phase4_acceptance_claim.sql",
  "0011_approved_knowledge_gateway.sql",
  "0012_media_processing_foundation.sql",
  "0013_presence_aware_turn_assembly.sql",
  "0014_booking_draft_persistence.sql",
  "0015_booking_draft_lifecycle.sql",
  "0016_conversation_workflow_context.sql",
  "0017_escalation_foundation.sql",
  "0018_escalation_ticket_deduplication.sql",
  "0019_escalation_ticket_notifications.sql",
  "0020_escalation_ticket_answers.sql",
  "0021_escalation_time_policy.sql",
  "0022_local_agent_runs.sql",
  "0023_local_run_version_metadata.sql",
  "0024_telegram_customer_consent.sql",
  "0025_telegram_customer_response_runs.sql",
  "0026_bookai_agent_workflow_state.sql",
  "0027_bookai_automation_takeover.sql",
  "0028_bookai_booking_authorization.sql",
  "0029_telegram_customer_media_handles.sql",
  "0030_bookai_legacy_draft_reconciliation.sql",
  "0031_bookai_fixture_retention.sql",
  "0032_bookai_failure_reviews.sql",
  "0033_bookai_booking_review_resolution.sql",
  "0034_bookai_human_takeover_replies.sql",
  "0035_bookai_core_booking_fence.sql",
  "0036_bookai_conversation_reply.sql",
  "0037_bookai_conversation_memory.sql",
];

async function readMigrationSql() {
  const contents = await Promise.all(migrationFiles.map((file) => readFile(join(MIGRATION_DIRECTORY, file), "utf8")));
  return contents.join("\n");
}

function validTestEnvironment() {
  try {
    getDatabaseConfig({ purpose: "test", env: process.env });
    return true;
  } catch {
    return isStrictPostgresTests(process.env);
  }
}

describe("database migration configuration", () => {
  it("requires DATABASE_URL for migration commands", () => {
    assert.throws(
      () => getDatabaseConfig({ purpose: "migration", env: {} }),
      (error) => error.name === "DatabaseConfigError" && /DATABASE_URL/.test(error.message),
    );
  });

  it("requires TEST_DATABASE_URL without falling back to DATABASE_URL", () => {
    assert.throws(
      () => getDatabaseConfig({ purpose: "test", env: { DATABASE_URL: "postgresql://localhost/ifixnow_test" } }),
      (error) => error.name === "DatabaseConfigError" && /TEST_DATABASE_URL/.test(error.message),
    );
  });

  it("rejects a test URL whose database name is not clearly isolated", () => {
    assert.throws(
      () => getDatabaseConfig({ purpose: "test", env: { TEST_DATABASE_URL: "postgresql://localhost/ifixnow_development" } }),
      /clearly named for testing/,
    );
  });

  it("does not expose the connection URL in configuration errors", () => {
    const connectionString = "postgresql://user@example.test/ifixnow_development";
    assert.throws(
      () => getDatabaseConfig({ purpose: "test", env: { TEST_DATABASE_URL: connectionString } }),
      (error) => !error.message.includes(connectionString),
    );
  });

  it("requires encrypted database connections in production", () => {
    const productionEnv = { DATABASE_URL: "postgresql://localhost/ifixnow", NODE_ENV: "production" };
    assert.throws(() => getDatabaseConfig({ purpose: "migration", env: productionEnv }), /DATABASE_SSL/);
    assert.doesNotThrow(() => getDatabaseConfig({
      purpose: "migration",
      env: { ...productionEnv, DATABASE_SSL: "require" },
    }));
  });
});

describe("migration discovery and static safety", () => {
  it("discovers ordered migrations with deterministic checksums", async () => {
    const first = await discoverMigrations();
    const second = await discoverMigrations();
    assert.deepEqual(
      first.map(({ filename, version, checksum }) => ({ filename, version, checksum })),
      second.map(({ filename, version, checksum }) => ({ filename, version, checksum })),
    );
    assert.deepEqual(first.map(({ version }) => version), ["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008", "0009", "0010", "0011", "0012", "0013", "0014", "0015", "0016", "0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0026", "0027", "0028", "0029", "0030", "0031", "0032", "0033", "0034", "0035", "0036", "0037"]);
  });

  it("rejects duplicate migration versions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ifixnow-migration-discovery-"));
    try {
      await writeFile(join(directory, "0001_alpha.sql"), "SELECT 1;\n", "utf8");
      await writeFile(join(directory, "0001_beta.sql"), "SELECT 1;\n", "utf8");
      await assert.rejects(discoverMigrations(directory), /Duplicate migration version/);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects invalid SQL migration filenames", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ifixnow-migration-filename-"));
    try {
      await writeFile(join(directory, "migration.sql"), "SELECT 1;\n", "utf8");
      await assert.rejects(discoverMigrations(directory), /Invalid migration filename/);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("detects modified or missing applied migration files", async () => {
    const migrations = await discoverMigrations();
    assert.throws(
      () => planMigrations(migrations, [{ version: "0001", name: migrations[0].name, checksum: "0".repeat(64) }]),
      /does not match its recorded checksum/,
    );
    assert.throws(
      () => planMigrations(migrations, [{ version: "9999", name: "removed", checksum: "0".repeat(64) }]),
      /missing locally/,
    );
  });

  it("contains the required non-destructive schema foundations", async () => {
    const sql = await readMigrationSql();
    const runner = await readFile(join(process.cwd(), "server/db/migrationRunner.js"), "utf8");
    for (const table of [
      "schema_migrations",
      "staff_users",
      "roles",
      "staff_user_roles",
      "customers",
      "bookings",
      "booking_status_history",
      "booking_idempotency_records",
      "messages",
      "admin_settings",
      "service_identities",
      "service_identity_scopes",
      "service_credentials",
      "conversation_processing_batches",
      "conversation_processing_batch_messages",
      "knowledge_entries",
      "knowledge_versions",
      "audit_events",
      "media_assets",
      "media_processing_jobs",
      "media_processing_results",
      "normalized_turns",
      "normalized_turn_memberships",
      "normalized_turn_parts",
      "booking_drafts",
      "conversation_workflow_contexts",
      "conversation_workflow_context_events",
      "escalation_tickets",
      "escalation_ticket_events",
      "escalation_ticket_notifications",
      "escalation_ticket_answers",
      "bookai_conversation_memory",
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE(?: IF NOT EXISTS)? ${table}\\b`));
    }
    assert.match(sql, /UNIQUE/);
    assert.match(sql, /REFERENCES customers\(id\)/);
    assert.match(sql, /REFERENCES bookings\(id\)/);
    assert.match(sql, /NUMERIC\(12, 2\)/);
    assert.doesNotMatch(sql, /(?:REAL|DOUBLE PRECISION|FLOAT)\b/i);
    assert.match(sql, /TIMESTAMPTZ/);
    // Derived memory purge is intentional and scoped; no source/business
    // deletion is permitted. Exempt only the three exact trigger statements.
    let noDerivedPurge=sql;
    for(const statement of [
      "DELETE FROM bookai_conversation_memory WHERE conversation_id = NEW.id;",
      "DELETE FROM bookai_conversation_memory memory USING conversations c\n    WHERE memory.conversation_id = c.id AND c.channel_identity_id = target_identity;",
      "DELETE FROM bookai_conversation_memory WHERE message_id = NEW.id;",
    ]){
      assert.ok(noDerivedPurge.includes(statement));
      noDerivedPurge=noDerivedPurge.replace(statement,"");
    }
    assert.doesNotMatch(noDerivedPurge, /(?:DROP DATABASE|DROP SCHEMA|DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
    assert.doesNotMatch(sql, /(?:gemini|openai|api[_-]?key|sk-[A-Za-z0-9]{12,})/i);
    assert.match(runner, /pg_advisory_lock/);
    assert.match(runner, /BEGIN/);
    assert.match(runner, /COMMIT/);
    assert.match(runner, /ROLLBACK/);
    assert.doesNotMatch(await readFile(join(process.cwd(), "server/app.js"), "utf8"), /server\/db|(?:from|import)[\s\S]{0,80}["']\.\/db\//);
  });
});

const integrationAvailable = validTestEnvironment();

describe("PostgreSQL migration integration", { skip: integrationAvailable ? false : "TEST_DATABASE_URL is unavailable or unsafe" }, () => {
  let pool;
  let schema;
  let database;

  async function qualifiedTable(table) {
    const result = await pool.query(
      "SELECT table_schema || '.' || table_name AS name FROM information_schema.tables WHERE table_schema = $1 AND table_name = $2",
      [schema, table],
    );
    return result.rows[0]?.name || null;
  }

  before(async () => {
    database = await createIsolatedTestDatabase();
    ({ pool, schema } = database);
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("applies in order and is idempotent on a second run", async () => {
    const firstStatus = await getMigrationStatus({ pool, schema });
    assert.deepEqual(firstStatus.map(({ state }) => state), Array(migrationFiles.length).fill("applied"));
    const second = await runMigrations({ pool, schema });
    assert.equal(second.applied.length, 0);
    assert.equal(await qualifiedTable("bookings"), `${schema}.bookings`);
  });

  it("enforces booking, idempotency, foreign-key, status, staff, and settings constraints", async () => {
    const customerId = randomUUID();
    const bookingId = randomUUID();
    const roleId = randomUUID();
    const staffId = randomUUID();
    const idempotencyId = randomUUID();
    await pool.query({
      text: `INSERT INTO "${schema}".customers (id, name, phone) VALUES ($1, $2, $3)`,
      values: [customerId, "Fixture Customer", "+90 555 000 0000"],
    });
    await pool.query({
      text: `INSERT INTO "${schema}".roles (id, name) VALUES ($1, $2)`,
      values: [roleId, "fixture_technician"],
    });
    await pool.query({
      text: `INSERT INTO "${schema}".staff_users (id, login_identity, display_name) VALUES ($1, $2, $3)`,
      values: [staffId, "fixture-technician", "Fixture Technician"],
    });
    await pool.query({
      text: `INSERT INTO "${schema}".staff_user_roles (staff_user_id, role_id) VALUES ($1, $2)`,
      values: [staffId, roleId],
    });
    const bookingValues = [
      bookingId,
      "ATA-20260802-ABC123",
      customerId,
      "Fixture Customer",
      "+90 555 000 0000",
      "apple-iphone-15",
      "Apple",
      "iPhone 15",
      "smartphone",
      "pickup",
      1200,
      1800,
      "TRY",
    ];
    await pool.query({
      text: `INSERT INTO "${schema}".bookings
        (id, reference, customer_id, customer_name, customer_phone, device_id, device_brand, device_model,
         device_category, service_method, estimate_min_price, estimate_max_price, estimate_currency)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      values: bookingValues,
    });
    await assert.rejects(
      pool.query({
        text: `INSERT INTO "${schema}".bookings
          (id, reference, customer_id, customer_name, customer_phone, device_id, device_brand, device_model,
           device_category, service_method, estimate_min_price, estimate_max_price, estimate_currency)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        values: [randomUUID(), ...bookingValues.slice(1)],
      }),
      /duplicate key/i,
    );
    await assert.rejects(
      pool.query({ text: `UPDATE "${schema}".bookings SET status = 'unknown' WHERE id = $1`, values: [bookingId] }),
      /violates check constraint/i,
    );
    const fingerprint = "a".repeat(64);
    await pool.query({
      text: `INSERT INTO "${schema}".booking_idempotency_records
        (id, idempotency_key, request_fingerprint, status, booking_id, booking_reference, response_payload)
        VALUES ($1, $2, $3, 'completed', $4, $5, $6)`,
      values: [idempotencyId, "fixture-idempotency", fingerprint, bookingId, "ATA-20260802-ABC123", { booking: { reference: "ATA-20260802-ABC123" } }],
    });
    await assert.rejects(
      pool.query({
        text: `INSERT INTO "${schema}".booking_idempotency_records (id, idempotency_key, request_fingerprint, status)
          VALUES ($1, $2, $3, 'processing')`,
        values: [randomUUID(), "fixture-idempotency", "b".repeat(64)],
      }),
      /duplicate key/i,
    );
    await assert.rejects(
      pool.query({
        text: `INSERT INTO "${schema}".bookings
          (id, reference, customer_id, customer_name, customer_phone, device_id, device_brand, device_model,
           device_category, service_method, estimate_min_price, estimate_max_price, estimate_currency)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        values: [randomUUID(), "ATA-20260802-ABC124", randomUUID(), ...bookingValues.slice(3)],
      }),
      /foreign key/i,
    );
    await pool.query({
      text: `INSERT INTO "${schema}".admin_settings (setting_key, value_type, is_secret_reference, secret_reference, value_json)
        VALUES ($1, 'string', TRUE, $2, '{}'::jsonb)`,
      values: ["ai.provider", "GEMINI_API_KEY"],
    });
    await assert.rejects(
      pool.query({
        text: `INSERT INTO "${schema}".admin_settings (setting_key, value_type) VALUES ($1, 'string')`,
        values: ["ai.provider"],
      }),
      /duplicate key/i,
    );
    await assert.rejects(
      pool.query({
        text: `INSERT INTO "${schema}".admin_settings (setting_key, value_type, is_secret_reference, secret_reference, value_json)
          VALUES ($1, 'string', TRUE, $2, $3::jsonb)`,
        values: ["ai.secret", "GEMINI_API_KEY", JSON.stringify({ value: "plaintext" })],
      }),
      /violates check constraint/i,
    );
  });

  it("rolls back a failed migration and keeps the migration history unchanged", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ifixnow-migration-failure-"));
    try {
      for (const file of await readdir(MIGRATION_DIRECTORY)) {
        await copyFile(join(MIGRATION_DIRECTORY, file), join(directory, file));
      }
      await writeFile(join(directory, "9998_test_failure.sql"), "CREATE TABLE rollback_probe (id INTEGER); SELECT 1 / 0;\n", "utf8");
      await assert.rejects(runMigrations({ pool, directory, schema }), /Migration 9998/);
      assert.equal(await qualifiedTable("rollback_probe"), null);
      const result = await pool.query(`SELECT 1 FROM "${schema}".schema_migrations WHERE version = '9998'`);
      assert.equal(result.rowCount, 0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
