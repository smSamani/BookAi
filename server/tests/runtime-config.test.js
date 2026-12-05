import assert from "node:assert/strict";
import test from "node:test";
import { resolveRuntimeConfig, RuntimeConfigurationError } from "../config/runtime.js";

test("runtime configuration requires an explicit supported driver in production-like environments", () => {
  assert.throws(
    () => resolveRuntimeConfig({ env: { NODE_ENV: "production" } }),
    RuntimeConfigurationError,
  );
  assert.throws(
    () => resolveRuntimeConfig({ env: { NODE_ENV: "production", PERSISTENCE_DRIVER: "json" } }),
    /JSON persistence is not allowed/,
  );
  assert.throws(
    () => resolveRuntimeConfig({ env: { NODE_ENV: "development", PERSISTENCE_DRIVER: "sqlite" } }),
    /must be postgres or json/,
  );
  assert.throws(
    () => resolveRuntimeConfig({
      env: {
        NODE_ENV: "staging",
        PERSISTENCE_DRIVER: "postgres",
        DATABASE_URL: "postgresql://example.invalid/ifixnow",
      },
    }),
    /DATABASE_SSL/,
  );
});

test("development defaults to JSON without treating DATABASE_URL as a driver switch", () => {
  assert.equal(resolveRuntimeConfig({ env: { NODE_ENV: "development", DATABASE_URL: "postgresql://example.invalid/ifixnow" } }).driver, "json");
  assert.equal(resolveRuntimeConfig({ env: { NODE_ENV: "development", PERSISTENCE_DRIVER: "json", DATABASE_URL: "postgresql://example.invalid/ifixnow" } }).driver, "json");
});

test("explicit PostgreSQL mode requires DATABASE_URL outside test mode", () => {
  assert.throws(
    () => resolveRuntimeConfig({ env: { NODE_ENV: "development", PERSISTENCE_DRIVER: "postgres" } }),
    /PostgreSQL runtime configuration is invalid/,
  );
});

test("PostgreSQL test mode uses TEST_DATABASE_URL and does not accept a production-like target", () => {
  const config = resolveRuntimeConfig({
    env: {
      NODE_ENV: "test",
      PERSISTENCE_DRIVER: "postgres",
      TEST_DATABASE_URL: "postgresql://fixture@127.0.0.1:5432/ifixnow_test",
      DATABASE_SSL: "disable",
    },
  });
  assert.equal(config.driver, "postgres");
  assert.equal(config.databaseConfig.databaseName, "ifixnow_test");
  assert.equal(config.databaseConfig.connectionString.includes("fixture"), true);
});

test("WhatsApp ingress is fail-closed and cannot be enabled with JSON persistence", () => {
  const secret = "fixture-runtime-whatsapp-hmac-secret-0123456789abcdef";
  assert.throws(
    () => resolveRuntimeConfig({
      env: {
        NODE_ENV: "test",
        PERSISTENCE_DRIVER: "postgres",
        TEST_DATABASE_URL: "postgresql://fixture@127.0.0.1:5432/ifixnow_test",
        WHATSAPP_INGRESS_ENABLED: "true",
      },
    }),
    /WHATSAPP_HOOK_HMAC_KEY/,
  );
  assert.throws(
    () => resolveRuntimeConfig({
      env: {
        NODE_ENV: "development",
        PERSISTENCE_DRIVER: "json",
        WHATSAPP_INGRESS_ENABLED: "true",
        WHATSAPP_HOOK_HMAC_KEY: secret,
        MESSAGING_IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64"),
      },
    }),
    /JSON persistence mode cannot enable WhatsApp webhook ingress/,
  );
  const postgresIngressEnv = {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: "postgresql://fixture@127.0.0.1:5432/ifixnow_test",
    DATABASE_SSL: "disable",
    WHATSAPP_INGRESS_ENABLED: "true",
    WHATSAPP_HOOK_HMAC_KEY: secret,
  };
  assert.throws(
    () => resolveRuntimeConfig({ env: postgresIngressEnv }),
    /MESSAGING_IDENTITY_ENCRYPTION_KEY is required/,
  );
  assert.throws(
    () => resolveRuntimeConfig({
      env: {
        ...postgresIngressEnv,
        MESSAGING_IDENTITY_ENCRYPTION_KEY: "not-canonical",
      },
    }),
    /MESSAGING_IDENTITY_ENCRYPTION_KEY must be canonical base64/,
  );
  const config = resolveRuntimeConfig({
    env: {
      ...postgresIngressEnv,
      MESSAGING_IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64"),
      MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION: "v2",
    },
  });
  assert.equal(config.recipientTarget.enabled, true);
  assert.equal(config.recipientTarget.keyVersion, "v2");
  assert.doesNotMatch(JSON.stringify(config), /AAAAAAAA/);
});
