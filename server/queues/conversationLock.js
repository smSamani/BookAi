import { randomBytes } from "node:crypto";
import { isUuid } from "../repositories/postgres/messagingValidation.js";

const RELEASE_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`;

const RENEW_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('pexpire', KEYS[1], ARGV[2])
  end
  return 0
`;

export class ConversationLockError extends Error {
  constructor(code, message, { cause } = {}) {
    super(message, { cause });
    this.name = "ConversationLockError";
    this.code = code;
    this.retryable = true;
  }
}

function assertConversationId(conversationId) {
  if (!isUuid(conversationId)) throw new TypeError("Conversation lock IDs must be UUIDs.");
  return conversationId;
}

function assertNamespace(namespace) {
  if (typeof namespace !== "string" || !/^[a-z0-9][a-z0-9._-]{2,79}$/.test(namespace)) {
    throw new TypeError("A validated queue namespace is required for conversation locks.");
  }
  return namespace;
}

export function conversationLockKey(namespace, conversationId) {
  return `${assertNamespace(namespace)}:conversation-lock:${assertConversationId(conversationId)}`;
}

function createToken(randomBytesImpl = randomBytes) {
  return randomBytesImpl(32).toString("hex");
}

export function createConversationLockManager({ client, namespace, ttlMs, renewIntervalMs, randomBytesImpl = randomBytes } = {}) {
  if (!client || typeof client.set !== "function" || typeof client.eval !== "function") {
    throw new TypeError("A Redis client with SET and EVAL support is required for conversation locks.");
  }
  if (!Number.isInteger(ttlMs) || ttlMs < 1_000 || ttlMs > 120_000) throw new TypeError("Conversation lock TTL is invalid.");
  if (!Number.isInteger(renewIntervalMs) || renewIntervalMs < 250 || renewIntervalMs >= ttlMs) throw new TypeError("Conversation lock renewal interval is invalid.");
  const lockNamespace = assertNamespace(namespace);

  async function acquire(conversationId) {
    const id = assertConversationId(conversationId);
    const key = conversationLockKey(lockNamespace, id);
    const token = createToken(randomBytesImpl);
    let result;
    try {
      result = await client.set(key, token, "PX", ttlMs, "NX");
    } catch (error) {
      throw new ConversationLockError("conversation_lock_unavailable", "Conversation lock infrastructure is unavailable.", { cause: error });
    }
    if (result !== "OK") return null;

    let lost = false;
    let stopped = false;
    let renewalInFlight;
    const renewalTimer = setInterval(() => {
      renewalInFlight = renew().catch(() => undefined);
      renewalInFlight.unref?.();
    }, renewIntervalMs);
    renewalTimer.unref?.();

    async function renew() {
      if (stopped || lost) return false;
      try {
        const renewed = await client.eval(RENEW_SCRIPT, 1, key, token, String(ttlMs));
        if (Number(renewed) !== 1) lost = true;
        return Number(renewed) === 1;
      } catch (error) {
        lost = true;
        throw new ConversationLockError("conversation_lock_renewal_failed", "Conversation lock renewal failed.", { cause: error });
      }
    }

    async function stopRenewal() {
      if (stopped) return;
      stopped = true;
      clearInterval(renewalTimer);
      await renewalInFlight?.catch(() => undefined);
    }

    return Object.freeze({
      conversationId: id,
      key,
      token,
      get lost() { return lost; },
      async renew() { return renew(); },
      assertOwned() {
        if (lost) throw new ConversationLockError("conversation_lock_lost", "Conversation lock ownership was lost.");
        return true;
      },
      async release() {
        await stopRenewal();
        if (lost) return false;
        try {
          const released = await client.eval(RELEASE_SCRIPT, 1, key, token);
          return Number(released) === 1;
        } catch (error) {
          throw new ConversationLockError("conversation_lock_release_failed", "Conversation lock release failed.", { cause: error });
        }
      },
      async stopRenewal() { await stopRenewal(); },
    });
  }

  return Object.freeze({ acquire });
}
