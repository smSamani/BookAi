import { createHash, timingSafeEqual } from "node:crypto";
import { canonicalTelegramId } from "../../config/telegram.js";
import { resolveTelegramCustomerConfig } from "../../config/telegramCustomer.js";
import { TelegramBotApiClient } from "./telegramClient.js";
import { telegramError } from "./errors.js";

const TEXT_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;
function fail(code, message, status) { throw telegramError(code, message, { status, retryable: false }); }
function object(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function validText(value) { return typeof value === "string" && value.trim().length > 0 && value.length <= 4096 && !TEXT_CONTROL.test(value); }
function safePositive(value) {
  // The provider sends numeric JSON IDs. Reject lossy numeric representations.
  if (!Number.isSafeInteger(value) || value < 1) fail("invalid_input", "Telegram ID is invalid.", 422);
  return String(value);
}
function stableId(prefix, ...parts) {
  return `${prefix}_${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}
function headerValues(request, name) {
  if (Array.isArray(request?.rawHeaders)) {
    const values = [];
    for (let i = 0; i < request.rawHeaders.length; i += 2) {
      if (String(request.rawHeaders[i]).toLowerCase() === name) values.push(String(request.rawHeaders[i + 1] ?? ""));
    }
    return values;
  }
  const value = request?.headers?.[name];
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function verifySecret(request, expected) {
  const values = headerValues(request, "x-telegram-bot-api-secret-token");
  if (values.length !== 1 || typeof values[0] !== "string" || values[0].length < 1 || values[0].length > 256) {
    fail("webhook_secret_invalid", "Webhook authentication failed.", 401);
  }
  const a = createHash("sha256").update(values[0]).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) fail("webhook_secret_invalid", "Webhook authentication failed.", 401);
}

/**
 * Separate customer bot boundary. A fetch implementation must be explicitly
 * supplied; there is no ambient live-provider fallback in BookAi's demo.
 */
export function createTelegramCustomerAdapter({ config = resolveTelegramCustomerConfig(), fetchImpl } = {}) {
  if (!config.enabled) return Object.freeze({
    enabled: false,
    authenticate() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    acceptWebhook() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    async sendText() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    close() {},
  });
  if (!config.botToken || !config.botId || !config.webhookSecretToken || typeof fetchImpl !== "function") {
    throw new TypeError("An explicitly configured customer bot and fetch transport are required.");
  }
  const client = new TelegramBotApiClient({ config, fetchImpl });
  const botScope = stableId("tgbot", config.botId);

  function acceptWebhook({ payload, request } = {}) {
    verifySecret(request, config.webhookSecretToken);
    if (!object(payload)) fail("invalid_input", "Telegram update is invalid.", 422);
    const updateId = safePositive(payload.update_id);
    const eventId = stableId("tgupdate", config.botId, updateId);
    if (!object(payload.message)) return Object.freeze({ ignored: true, eventId });
    const message = payload.message;
    // Private direct conversation only; never accept group/admin identities,
    // service events, anonymous senders, bots or forwarded messages.
    if (!object(message.from) || !object(message.chat) || message.from.is_bot !== false
      || message.chat.type !== "private" || message.sender_chat || message.forward_origin || message.forward_from || message.forward_from_chat || message.via_bot
      || !validText(message.text)) return Object.freeze({ ignored: true, eventId });
    const userId = safePositive(message.from.id);
    const chatId = safePositive(message.chat.id);
    if (chatId !== userId || userId === config.botId) return Object.freeze({ ignored: true, eventId });
    const messageId = safePositive(message.message_id);
    if (!Number.isSafeInteger(message.date) || message.date < 1 || message.date > 8_640_000_000_000) {
      fail("invalid_input", "Telegram timestamp is invalid.", 422);
    }
    const text = message.text;
    const command = text.trim() === "/start" ? "start" : text.trim() === "/consent" ? "consent" : text.trim() === "/stop" ? "stop" : "text";
    // Bot + private chat + message ID scope avoids provider chat-local collisions.
    const result = {
      ignored: false, eventId, botScope,
      externalMessageId: stableId("tgmsg", config.botId, chatId, messageId),
      senderExternalId: stableId("tgcustomer", config.botId, userId),
      recipientTarget: chatId,
      messageSequence: Number(messageId),
      occurredAt: new Date(message.date * 1000).toISOString(),
      command, text,
    };
    if (object(message.reply_to_message) && object(message.reply_to_message.chat)
      && message.reply_to_message.chat.type === "private" && message.reply_to_message.chat.id === message.chat.id) {
      result.replyToExternalMessageId = stableId("tgmsg", config.botId, chatId, safePositive(message.reply_to_message.message_id));
    }
    return Object.freeze(result);
  }

  async function sendText({ recipientTarget, text } = {}) {
    let chatId;
    try {
      chatId = canonicalTelegramId(recipientTarget, "Customer chat ID", { user: true, allowNumber: false });
    } catch { fail("invalid_input", "Telegram recipient is invalid.", 422); }
    if (!validText(text) || chatId === config.botId || BigInt(chatId) > BigInt(Number.MAX_SAFE_INTEGER)) fail("invalid_input", "Telegram message is invalid.", 422);
    try {
      const result = await client.sendMessage({ chatId, text });
      if (result.chatId !== chatId || !/^[1-9][0-9]*$/u.test(result.messageId) || !Number.isSafeInteger(Number(result.messageId)) || !result.accepted) fail("provider_invalid_response", "Telegram send result is invalid.", 502);
      return Object.freeze({ provider: "telegram", externalMessageId: stableId("tgmsg", config.botId, chatId, result.messageId), providerMessageSequence: Number(result.messageId), accepted: true });
    } catch (error) {
      // Discard provider description, raw body, recipient and token. No send retry.
      const code = ["provider_timeout", "provider_unavailable", "provider_rate_limited", "provider_invalid_response", "provider_rejected", "unauthorized", "forbidden"].includes(error?.code)
        ? error.code : "internal_telegram_error";
      throw telegramError(code, "Telegram customer send did not complete.", { retryable: false });
    }
  }

  return Object.freeze({ enabled: true, botScope, authenticate: (request) => verifySecret(request, config.webhookSecretToken), acceptWebhook, sendText, close: () => client.close() });
}
