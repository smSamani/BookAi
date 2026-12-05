import Redis from "ioredis";
import { resolveQueueConfig, QueueConfigurationError } from "../config/queues.js";

export class QueueTestSafetyError extends QueueConfigurationError {
  constructor(message, code = "test_redis_unsafe") {
    super(message, { code });
    this.name = "QueueTestSafetyError";
  }
}

export function getSafeTestQueueConfig({ env = process.env, namespace } = {}) {
  const testEnv = {
    ...env,
    NODE_ENV: "test",
    QUEUE_ENABLED: "true",
    ...(namespace ? { QUEUE_NAMESPACE: namespace } : {}),
  };
  try {
    return resolveQueueConfig({ env: testEnv });
  } catch (error) {
    if (error instanceof QueueConfigurationError) throw new QueueTestSafetyError(error.message, error.code);
    throw error;
  }
}

async function scanNamespace(client, pattern) {
  let cursor = "0";
  const keys = [];
  do {
    const [nextCursor, batch] = await client.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    keys.push(...batch);
  } while (cursor !== "0");
  return keys;
}

export async function cleanupSafeTestQueueNamespace({ config, RedisClass = Redis } = {}) {
  if (!config?.isTest || !config?.enabled || !config.namespace.includes("test")) {
    throw new QueueTestSafetyError("Redis cleanup requires an enabled test queue configuration.", "test_redis_cleanup_unsafe");
  }
  const client = new RedisClass(config.redisUrl, {
    lazyConnect: false,
    connectTimeout: config.connectionTimeoutMs,
    commandTimeout: config.commandTimeoutMs,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  try {
    const keys = await scanNamespace(client, `${config.namespace}:*`);
    if (keys.length) await client.del(...keys);
    return keys.length;
  } finally {
    await client.quit().catch(() => client.disconnect());
  }
}
