import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

test("PostgreSQL API composition is explicit and selectable at startup", async () => {
  const appSource = await readFile(join(process.cwd(), "server/app.js"), "utf8");
  const indexSource = await readFile(join(process.cwd(), "server/index.js"), "utf8");
  const runtimeSource = await readFile(join(process.cwd(), "server/createRuntime.js"), "utf8");
  assert.match(appSource, /runtime\.services\.persistence/);
  assert.doesNotMatch(appSource, /createDatabasePool|createPostgresRepositories|TEST_DATABASE_URL/);
  assert.match(indexSource, /createRuntime\(/);
  assert.match(runtimeSource, /createPostgresRepositories/);
  assert.match(runtimeSource, /createJsonRepositories/);
  assert.match(runtimeSource, /PERSISTENCE_DRIVER|resolveRuntimeConfig/);
});

test("a PostgreSQL-backed API test cannot be implied by database environment variables", async () => {
  const packageJson = await readFile(join(process.cwd(), "package.json"), "utf8");
  assert.match(packageJson, /test:api:postgres/);
  assert.match(packageJson, /test:db:integration/);
});
