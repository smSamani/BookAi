import Redis from "ioredis";
import { redactSensitiveText } from "../security/redaction.js";

const ROLE_NAMES = new Set(["producer", "worker", "events"]);

export class QueueConnectionError extends Error {
  constructor(message, { cause, category = "connection_failed" } = {}) {
    super(message, { cause });
    this.name = "QueueConnectionError";
    this.code = "queue_connection_failed";
    this.category = category;
    this.retryable = true;
  }
}

class QueueTimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = "QueueTimeoutError";
    this.code = "queue_operation_timeout";
  }
}

export async function withQueueTimeout(operation, milliseconds) {
  const pending = typeof operation === "function" ? Promise.resolve().then(operation) : Promise.resolve(operation);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new QueueTimeoutError("Redis operation timed out.")), milliseconds);
    timer.unref?.();
  });
  try {
    return await Promise.race([pending, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function classifyRedisError(error) {
  const code = String(error?.code || "").toUpperCase();
  const message = String(error?.message || "").toLowerCase();
  if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(code)) return "connection_refused";
  if (code === "ETIMEDOUT" || message.includes("timed out") || message.includes("timeout")) return "timeout";
  if (code === "NOAUTH" || code === "WRONGPASS" || message.includes("authentication")) return "authentication";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "dns";
  if (code === "ECONNABORTED") return "connection_aborted";
  return "redis_error";
}

function safeFailureMessage(error) {
  return redactSensitiveText(error?.message || String(error || "Redis operation failed.")).slice(0, 300);
}

function redisOptions(config, role) {
  const options = {
    lazyConnect: true,
    enableReadyCheck: true,
    connectTimeout: config.connectionTimeoutMs,
    // BullMQ uses a duplicate worker connection for BZPOPMIN (up to 10s)
    // and supplies its own 1s watchdog. A shorter IORedis command deadline
    // can expire while the Redis server still consumes a wake marker,
    // stranding a waiting job. Keep producer commands strictly bounded.
    commandTimeout: role === "worker" ? Math.max(config.commandTimeoutMs, 15_000) : config.commandTimeoutMs,
    maxRetriesPerRequest: role === "worker" ? null : config.maxRetriesPerRequest,
    retryStrategy: (attempt) => {
      if (attempt > config.maxReconnectAttempts) return null;
      return Math.min(250 * Math.max(attempt, 1), config.commandTimeoutMs);
    },
  };
  if (config.redis.tls) options.tls = {};
  return options;
}

export class RedisConnectionManager {
  constructor({ config, RedisClass = Redis } = {}) {
    if (!config || typeof config !== "object") throw new TypeError("Queue configuration is required.");
    this.config = config;
    this.RedisClass = RedisClass;
    this.connections = new Map();
    this.states = new Map();
    this.closed = false;
  }

  assertEnabled() {
    if (!this.config.enabled) throw new QueueConnectionError("Queue infrastructure is disabled.", { category: "disabled" });
    if (this.closed) throw new QueueConnectionError("Queue infrastructure has been closed.", { category: "closed" });
  }

  connection(role = "producer") {
    this.assertEnabled();
    if (!ROLE_NAMES.has(role)) throw new QueueConnectionError("The Redis connection role is not approved.", { category: "role_invalid" });
    if (this.connections.has(role)) return this.connections.get(role);
    const client = new this.RedisClass(this.config.redisUrl, redisOptions(this.config, role));
    const state = {
      role,
      status: "created",
      lastErrorCategory: null,
      lastErrorMessage: null,
    };
    client.on("ready", () => {
      state.status = "ready";
      state.lastErrorCategory = null;
      state.lastErrorMessage = null;
    });
    client.on("connecting", () => { state.status = "connecting"; });
    client.on("reconnecting", () => { state.status = "reconnecting"; });
    client.on("close", () => {
      if (!this.closed) state.status = "disconnected";
    });
    client.on("end", () => { state.status = "closed"; });
    client.on("error", (error) => {
      state.status = "error";
      state.lastErrorCategory = classifyRedisError(error);
      state.lastErrorMessage = safeFailureMessage(error);
    });
    this.connections.set(role, client);
    this.states.set(role, state);
    return client;
  }

  recordError(error, role = "producer") {
    const state = this.states.get(role);
    if (!state) return;
    state.status = "error";
    state.lastErrorCategory = classifyRedisError(error);
    state.lastErrorMessage = safeFailureMessage(error);
  }

  async connect(role = "producer") {
    this.assertEnabled();
    const client = this.connection(role);
    const state = this.states.get(role);
    if (client.status === "ready") {
      state.status = "ready";
      return true;
    }
    const startupTimeout = Math.min(
      60_000,
      this.config.connectionTimeoutMs * (this.config.maxReconnectAttempts + 1) + this.config.commandTimeoutMs,
    );
    try {
      state.status = "connecting";
      if (["wait", "end"].includes(client.status)) await withQueueTimeout(() => client.connect(), startupTimeout);
      await withQueueTimeout(() => client.ping(), this.config.commandTimeoutMs);
      state.status = "ready";
      return true;
    } catch (error) {
      this.recordError(error, role);
      client.disconnect();
      throw new QueueConnectionError("Redis connection could not be established.", {
        cause: error,
        category: classifyRedisError(error),
      });
    }
  }

  async ping(role = "producer") {
    this.assertEnabled();
    const client = this.connection(role);
    try {
      await withQueueTimeout(() => client.ping(), this.config.commandTimeoutMs);
      const state = this.states.get(role);
      state.status = "ready";
      return true;
    } catch (error) {
      this.recordError(error, role);
      return false;
    }
  }

  async readiness() {
    if (!this.config.enabled) {
      return Object.freeze({ status: "disabled", ready: true, lastErrorCategory: null });
    }
    const ready = await this.ping("producer");
    const state = this.states.get("producer");
    return Object.freeze({
      status: ready ? "ready" : "degraded",
      ready,
      lastErrorCategory: state?.lastErrorCategory || null,
    });
  }

  status() {
    const roles = {};
    for (const [role, state] of this.states.entries()) {
      roles[role] = {
        status: state.status,
        lastErrorCategory: state.lastErrorCategory,
      };
    }
    return Object.freeze({
      enabled: this.config.enabled,
      status: this.config.enabled ? (this.closed ? "closed" : "starting") : "disabled",
      roles: Object.freeze(roles),
    });
  }

  async close({ force = false } = {}) {
    if (this.closed) return;
    this.closed = true;
    const failures = [];
    for (const [role, client] of this.connections.entries()) {
      try {
        if (client.status !== "end") {
          if (force || ["wait", "connecting", "reconnecting"].includes(client.status)) {
            client.disconnect();
          } else {
            await withQueueTimeout(() => client.quit(), this.config.shutdownTimeoutMs);
          }
        }
      } catch (error) {
        failures.push({ role, category: classifyRedisError(error) });
        client.disconnect();
      }
    }
    this.connections.clear();
    if (failures.length) {
      throw new QueueConnectionError("One or more Redis connections failed to close cleanly.", {
        category: failures[0].category,
      });
    }
  }

  async disconnect() {
    for (const client of this.connections.values()) client.disconnect();
  }
}

export { classifyRedisError, redisOptions };
