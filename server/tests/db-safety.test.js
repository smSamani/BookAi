import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  assertGeneratedTestSchema,
  assertSafeDestructiveSql,
  assertSafeTestStoragePath,
  createTestSchemaName,
  getTestDatabaseConfig,
  isClearlyTestDatabaseUrl,
  redactDatabaseUrl,
  runtimeStorageRoot,
  TestDatabaseSafetyError,
} from "../db/testSafety.js";

const testUrl = "postgresql://fixture_user:fixture_password@localhost:5432/ifixnow_test";

test("test database configuration accepts only an explicit clearly named test target", () => {
  const config = getTestDatabaseConfig({ env: { TEST_DATABASE_URL: testUrl } });
  assert.equal(config.databaseName, "ifixnow_test");
  assert.equal(config.host, "localhost");
  assert.equal(config.sslMode, "disable");
  assert.equal(isClearlyTestDatabaseUrl(testUrl), true);
  assert.throws(
    () => getTestDatabaseConfig({ env: { DATABASE_URL: testUrl } }),
    (error) => error instanceof TestDatabaseSafetyError && error.code === "test_database_url_required",
  );
  assert.throws(
    () => getTestDatabaseConfig({ env: { IMPORT_DATABASE_URL: testUrl } }),
    /TEST_DATABASE_URL is required/,
  );
});

test("test targets reject production-like names, environments, and configured hosts", () => {
  assert.throws(
    () => getTestDatabaseConfig({ env: { TEST_DATABASE_URL: "postgresql://localhost/ifixnow_prod" } }),
    /production-like database name/,
  );
  assert.throws(
    () => getTestDatabaseConfig({ env: { TEST_DATABASE_URL: testUrl, NODE_ENV: "production" } }),
    /production-like environments/,
  );
  assert.throws(
    () => getTestDatabaseConfig({ env: { TEST_DATABASE_URL: "postgresql://db.internal/ifixnow_test", DATABASE_PRODUCTION_HOSTS: "db.internal" } }),
    /production or staging host/,
  );
  assert.throws(
    () => getTestDatabaseConfig({ env: { TEST_DATABASE_URL: "postgresql://localhost/ifixnow_development" } }),
    /clearly named for testing/,
  );
});

test("database URLs and test errors do not expose credentials or full URLs", () => {
  const redacted = redactDatabaseUrl(testUrl);
  assert.doesNotMatch(redacted, /fixture_password|fixture_user|localhost:5432\/ifixnow_test/);
  assert.match(redacted, /^postgresql:\/\/\[redacted-host\]\/\[redacted-database\]$/);
  assert.throws(
    () => getTestDatabaseConfig({ env: { TEST_DATABASE_URL: "not-a-url" } }),
    (error) => !error.message.includes("not-a-url"),
  );
});

test("destructive database operations are limited to generated schemas", () => {
  const schema = createTestSchemaName();
  assertGeneratedTestSchema(schema);
  assert.doesNotThrow(() => assertSafeDestructiveSql(`DROP SCHEMA "${schema}" CASCADE`, schema));
  assert.throws(() => assertGeneratedTestSchema("public"), /generated iFixNow test schema/);
  assert.throws(() => assertSafeDestructiveSql("DROP DATABASE ifixnow_test", schema), /DROP DATABASE/);
  assert.throws(() => assertSafeDestructiveSql("TRUNCATE bookings", schema), /explicitly scoped/);
  assert.throws(() => assertSafeDestructiveSql('DROP SCHEMA "public" CASCADE', schema), /System schema/);
});

test("test storage paths cannot resolve into active runtime storage", () => {
  assert.throws(
    () => assertSafeTestStoragePath(join(runtimeStorageRoot(), "bookings.json")),
    /active server\/storage/,
  );
  assert.doesNotThrow(() => assertSafeTestStoragePath(join(tmpdir(), "ifixnow-test-storage/bookings.json")));
});

test("database test helpers do not fall back to production or import targets", async () => {
  const helper = await readFile(join(process.cwd(), "server/db/testDatabase.js"), "utf8");
  const safety = await readFile(join(process.cwd(), "server/db/testSafety.js"), "utf8");
  assert.doesNotMatch(helper, /[^A-Z_]DATABASE_URL\b/);
  assert.doesNotMatch(helper, /IMPORT_DATABASE_URL/);
  assert.match(safety, /TEST_DATABASE_URL/);
});
