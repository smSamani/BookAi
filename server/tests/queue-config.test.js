import assert from "node:assert/strict";
import test from "node:test";
import {
  redactRedisUrl,
  resolveQueueConfig,
  QueueConfigurationError,
} from "../config/queues.js";
import { qualifiedQueueName, QUEUE_NAMES } from "../queues/names.js";

const queueUrl = "redis://fixture_user:fixture_password@127.0.0.1:6379/1";

test("development queue configuration is explicit and disabled by default", () => {
  const config = resolveQueueConfig({ env: { NODE_ENV: "development" } });
  assert.equal(config.enabled, false);
  assert.equal(config.namespace, "ifixnow-development");
  assert.equal(config.redis.configured, false);
});

test("valid runtime Redis configuration is accepted without serializing credentials", () => {
  const config = resolveQueueConfig({
    env: {
      NODE_ENV: "development",
      QUEUE_ENABLED: "true",
      QUEUE_REDIS_URL: queueUrl,
      QUEUE_NAMESPACE: "ifixnow-development-unit",
      QUEUE_DEFAULT_BACKOFF_TYPE: "exponential",
    },
  });
  assert.equal(config.enabled, true);
  assert.equal(config.redis.tls, false);
  assert.equal(config.defaultBackoffType, "exponential");
  assert.equal(config.redis.endpoint, "redis://[redacted-host]/[redacted-database]");
  assert.doesNotMatch(JSON.stringify(config), /fixture_password|fixture_user|127\.0\.0\.1/);
  assert.equal(config.queueNames.maintenance, QUEUE_NAMES.maintenance);
});

test("production-like queue infrastructure fails closed without a runtime Redis URL", () => {
  assert.throws(
    () => resolveQueueConfig({ env: { NODE_ENV: "production" } }),
    (error) => error instanceof QueueConfigurationError && error.code === "redis_url_required",
  );
  assert.throws(
    () => resolveQueueConfig({ env: { NODE_ENV: "production", QUEUE_ENABLED: "false" } }),
    /QUEUE_ENABLED cannot be disabled/,
  );
});

test("malformed Redis configuration is rejected and errors do not echo the URL", () => {
  assert.throws(
    () => resolveQueueConfig({ env: { NODE_ENV: "development", QUEUE_ENABLED: "true", QUEUE_REDIS_URL: "not-a-redis-url" } }),
    /valid Redis connection URL/,
  );
  assert.throws(
    () => resolveQueueConfig({ env: { NODE_ENV: "development", QUEUE_ENABLED: "true", QUEUE_REDIS_URL: queueUrl, QUEUE_CONNECTION_TIMEOUT_MS: "not-a-number" } }),
    /QUEUE_CONNECTION_TIMEOUT_MS must be an integer/,
  );
  assert.doesNotMatch(redactRedisUrl(queueUrl), /fixture_password|fixture_user|127\.0\.0\.1:6379/);
});

test("test Redis configuration never falls back to runtime Redis configuration", () => {
  assert.throws(
    () => resolveQueueConfig({
      env: {
        NODE_ENV: "test",
        QUEUE_ENABLED: "true",
        QUEUE_REDIS_URL: queueUrl,
      },
    }),
    (error) => error instanceof QueueConfigurationError && error.code === "test_redis_url_required",
  );
  const config = resolveQueueConfig({
    env: {
      NODE_ENV: "test",
      QUEUE_ENABLED: "true",
      TEST_REDIS_URL: "redis://fixture_user:fixture_password@127.0.0.1:6379/15",
      QUEUE_NAMESPACE: "ifixnow-test-unit",
    },
  });
  assert.equal(config.isTest, true);
  assert.equal(config.redis.database, 15);
});

test("test Redis safety rejects the default shared database and configured production hosts", () => {
  assert.throws(
    () => resolveQueueConfig({
      env: {
        NODE_ENV: "test",
        QUEUE_ENABLED: "true",
        TEST_REDIS_URL: "redis://127.0.0.1:6379/0",
        QUEUE_NAMESPACE: "ifixnow-test-unit",
      },
    }),
    /isolated Redis database/,
  );
  assert.throws(
    () => resolveQueueConfig({
      env: {
        NODE_ENV: "test",
        QUEUE_ENABLED: "true",
        TEST_REDIS_URL: "redis://redis.production.internal:6379/15",
        QUEUE_REDIS_PRODUCTION_HOSTS: "redis.production.internal",
        QUEUE_NAMESPACE: "ifixnow-test-unit",
      },
    }),
    /production or staging host/,
  );
});

test("queue names are centrally approved and environment-qualified", () => {
  assert.equal(qualifiedQueueName(QUEUE_NAMES.maintenance, "ifixnow-development"), "ifixnow-development:maintenance");
  assert.throws(() => qualifiedQueueName("waha-messages", "ifixnow-development"), /not approved/);
});

test("queue backoff defaults remain bounded for exponential schedules", () => {
  assert.throws(
    () => resolveQueueConfig({
      env: {
        NODE_ENV: "development",
        QUEUE_DEFAULT_BACKOFF_TYPE: "exponential",
        QUEUE_DEFAULT_BACKOFF_DELAY_MS: "1000",
        QUEUE_MAX_BACKOFF_DELAY_MS: "2000",
      },
    }),
    /would exceed/,
  );
});
