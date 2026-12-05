import { timingSafeEqual, createHash } from "node:crypto";
import { isTelegramAdapterError } from "../integrations/telegram/errors.js";

const DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DEDUPE_ENTRIES = 10_000;

function headerValues(request, name) {
  const wanted = String(name).toLowerCase();
  const rawHeaders = request?.rawHeaders;
  if (Array.isArray(rawHeaders)) {
    const values = [];
    for (let index = 0; index < rawHeaders.length; index += 2) {
      if (String(rawHeaders[index] || "").toLowerCase() === wanted) values.push(String(rawHeaders[index + 1] || ""));
    }
    return values;
  }
  const value = request?.headers?.[wanted] ?? request?.headers?.[name];
  if (Array.isArray(value)) return value.map((entry) => String(entry));
  return value === undefined ? [] : [String(value)];
}

function constantTimeSecretMatch(received, expected) {
  const receivedBytes = Buffer.from(received, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  const length = Math.max(receivedBytes.length, expectedBytes.length);
  if (length > 256) return false;
  const receivedPadded = Buffer.alloc(length);
  const expectedPadded = Buffer.alloc(length);
  receivedBytes.copy(receivedPadded);
  expectedBytes.copy(expectedPadded);
  const equal = timingSafeEqual(receivedPadded, expectedPadded);
  return equal && receivedBytes.length === expectedBytes.length;
}

function safeIdHash(value) {
  return `sha256:${createHash("sha256").update(`telegram-id:${value}`, "utf8").digest("hex").slice(0, 16)}`;
}

function nowMs(clock) {
  const value = typeof clock === "function" ? clock() : Date.now();
  const numeric = value instanceof Date ? value.getTime() : Number(value);
  if (!Number.isFinite(numeric)) throw new TypeError("The Telegram service clock must return a valid time.");
  return numeric;
}

export class TelegramAdminServiceError extends Error {
  constructor(code, message, { status = 400, category = "validation", retryable = false, cause } = {}) {
    super(message);
    this.name = "TelegramAdminServiceError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
    void cause;
  }
}

function serviceError(code, message, options = {}) {
  return new TelegramAdminServiceError(code, message, options);
}

function isUnsupported(error) {
  return isTelegramAdapterError(error) && error.code === "unsupported_update";
}

export function createTelegramAdminService({ adapter, config, clock = () => Date.now(), logger, replyHandler = null } = {}) {
  if (!adapter || typeof adapter.normalizeUpdate !== "function" || typeof adapter.getBotHealth !== "function") {
    throw new TypeError("A Telegram admin adapter is required.");
  }
  if (!config || typeof config !== "object") throw new TypeError("Telegram admin configuration is required.");
  if (replyHandler !== null && typeof replyHandler?.handleAuthorizedUpdate !== "function") {
    throw new TypeError("Telegram admin reply handler is invalid.");
  }

  const seenUpdates = new Map();

  function log(event, fields = {}) {
    if (typeof logger?.info === "function") logger.info({ event, ...fields });
  }

  function cleanup(now = nowMs(clock)) {
    for (const [updateId, expiresAt] of seenUpdates) {
      if (expiresAt <= now) seenUpdates.delete(updateId);
    }
    while (seenUpdates.size > MAX_DEDUPE_ENTRIES) {
      seenUpdates.delete(seenUpdates.keys().next().value);
    }
  }

  function verifyWebhookSecret(request) {
    if (!config.enabled) {
      throw serviceError("telegram_disabled", "The Telegram administration bot is disabled.", { status: 503, category: "dependency", retryable: true });
    }
    const values = headerValues(request, "x-telegram-bot-api-secret-token");
    if (values.length !== 1 || !values[0] || values[0] !== values[0].trim() || values[0].length > 256) {
      throw serviceError("webhook_secret_invalid", "Webhook authentication failed.", { status: 401, category: "authorization" });
    }
    if (!constantTimeSecretMatch(values[0], config.webhookSecretToken)) {
      throw serviceError("webhook_secret_invalid", "Webhook authentication failed.", { status: 401, category: "authorization" });
    }
    return true;
  }

  function authorizeUpdate(update) {
    if (update.isBot) return { allowed: false, reason: "bot_message" };
    if (!adapter.isUserAllowed(update.userId)) return { allowed: false, reason: "user_not_allowed" };
    if (!adapter.isChatAllowed(update.chatId)) return { allowed: false, reason: "chat_not_allowed" };
    return { allowed: true, reason: "approved" };
  }

  async function handleWebhook({ payload, request } = {}) {
    verifyWebhookSecret(request);
    let update;
    try {
      update = adapter.normalizeUpdate(payload);
    } catch (error) {
      if (isUnsupported(error)) {
        log("telegram_webhook_ignored", { reason: "unsupported_update" });
        return { statusCode: 202, body: { accepted: true, ignored: true } };
      }
      throw error;
    }

    const authorization = authorizeUpdate(update);
    if (!authorization.allowed) {
      log("telegram_webhook_ignored", {
        reason: authorization.reason,
        chatType: update.chatType,
        userHash: safeIdHash(update.userId),
        chatHash: safeIdHash(update.chatId),
      });
      return { statusCode: 200, body: { accepted: true, ignored: true } };
    }

    if (replyHandler && update.replyToMessageId) {
      const replyResult = await replyHandler.handleAuthorizedUpdate(update);
      if (replyResult?.handled) {
        log("telegram_admin_reply_handled", { outcome: replyResult.outcome || "processed" });
        return {
          statusCode: 200,
          body: replyResult.outcome === "duplicate"
            ? { accepted: true, duplicate: true }
            : { accepted: true, handled: true },
        };
      }
    }

    const now = nowMs(clock);
    cleanup(now);
    if (seenUpdates.has(update.updateId)) {
      log("telegram_webhook_duplicate", { chatType: update.chatType, userHash: safeIdHash(update.userId), chatHash: safeIdHash(update.chatId) });
      return { statusCode: 200, body: { accepted: true, duplicate: true } };
    }
    if (seenUpdates.size >= MAX_DEDUPE_ENTRIES) {
      cleanup(now);
      if (seenUpdates.size >= MAX_DEDUPE_ENTRIES) seenUpdates.delete(seenUpdates.keys().next().value);
    }
    seenUpdates.set(update.updateId, now + DEDUPE_TTL_MS);
    log("telegram_webhook_accepted", { chatType: update.chatType, userHash: safeIdHash(update.userId), chatHash: safeIdHash(update.chatId) });

    // P4-T07 deliberately acknowledges the approved admin update without
    // creating business state or sending an automatic response.
    return { statusCode: 200, body: { accepted: true, handled: true } };
  }

  return Object.freeze({
    handleWebhook,
    verifyWebhookSecret,
    authorizeUpdate,
    health: () => adapter.health(),
    getBotHealth: () => adapter.getBotHealth(),
    getWebhookHealth: () => adapter.getWebhookHealth(),
    registerWebhook: (options) => adapter.registerWebhook(options),
    sendTestMessage: (options) => adapter.sendTestMessage(options),
    get dedupeSize() { return seenUpdates.size; },
    async close() {
      seenUpdates.clear();
      await adapter.close?.();
    },
  });
}
