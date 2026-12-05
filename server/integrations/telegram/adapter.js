import { createHash } from "node:crypto";
import {
  canonicalTelegramId,
  resolveTelegramAdminConfig,
  TELEGRAM_ALLOWED_UPDATES,
  TELEGRAM_TEST_MESSAGE,
} from "../../config/telegram.js";
import {
  telegramAdminUpdateSchema,
  telegramBotUserSchema,
  telegramHealthProjectionSchema,
  telegramSendResultSchema,
  telegramWebhookInfoSchema,
} from "./contracts.js";
import { TelegramBotApiClient } from "./telegramClient.js";
import { telegramError, isTelegramAdapterError, safeTelegramError } from "./errors.js";

const SUPPORTED_CHAT_TYPES = new Set(["private", "group", "supergroup"]);
const MAX_TEXT_LENGTH = 4_096;
const FORBIDDEN_TEXT_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : Date.now();
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The Telegram clock must return a valid time.");
  return date;
}

function safeId(value, label, { user = false } = {}) {
  try {
    return canonicalTelegramId(value, label, { user });
  } catch {
    throw telegramError("invalid_input", "The Telegram update contains an invalid identifier.", { status: 422, retryable: false });
  }
}

function safeUsername(value) {
  return typeof value === "string" && /^[A-Za-z0-9_]{1,32}$/.test(value) ? value : undefined;
}

function requireObject(value, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw telegramError("invalid_input", message, { status: 422, retryable: false });
  }
  return value;
}

function safeIdHash(value) {
  return `sha256:${createHash("sha256").update(`telegram-id:${value}`, "utf8").digest("hex").slice(0, 16)}`;
}

function healthError(error) {
  return isTelegramAdapterError(error) ? error.code : "internal_telegram_error";
}

function healthTime(clock) {
  return nowDate(clock).toISOString();
}

export class TelegramAdminAdapter {
  constructor({ config, client = new TelegramBotApiClient({ config }), clock = () => Date.now() } = {}) {
    if (!config || typeof config !== "object") throw new TypeError("Telegram configuration is required.");
    if (!client || typeof client.getMe !== "function" || typeof client.getWebhookInfo !== "function") {
      throw new TypeError("A Telegram Bot API client is required.");
    }
    this.config = config;
    this.client = client;
    this.clock = clock;
    this.closed = false;
    this.allowedUserIds = new Set(config.allowedUserIds || []);
    this.allowedChatIds = new Set(config.allowedChatIds || []);
  }

  assertEnabled() {
    if (!this.config.enabled) throw telegramError("telegram_disabled", "The Telegram administration bot is disabled.", { status: 503, retryable: false });
    if (this.closed) throw telegramError("internal_telegram_error", "The Telegram adapter is closed.", { retryable: false });
  }

  normalizeUpdate(payload) {
    const envelope = requireObject(payload, "The Telegram update must be an object.");
    if (envelope.message === undefined) {
      throw telegramError("unsupported_update", "The Telegram update type is not supported by this skeleton.", { status: 202, retryable: false });
    }
    const message = requireObject(envelope.message, "The Telegram message is invalid.");
    const from = requireObject(message.from, "The Telegram message sender is required.");
    const chat = requireObject(message.chat, "The Telegram message chat is required.");
    if (typeof from.is_bot !== "boolean") throw telegramError("invalid_input", "The Telegram sender type is invalid.", { status: 422, retryable: false });
    if (typeof chat.type !== "string" || !SUPPORTED_CHAT_TYPES.has(chat.type)) {
      throw telegramError("unsupported_update", "The Telegram chat type is not supported by this skeleton.", { status: 202, retryable: false });
    }
    if (typeof message.text !== "string" || !message.text.trim() || message.text.length > MAX_TEXT_LENGTH || FORBIDDEN_TEXT_CONTROL.test(message.text)) {
      throw telegramError("unsupported_update", "Only bounded Telegram text messages are supported.", { status: 202, retryable: false });
    }
    if (!Number.isSafeInteger(message.date) || message.date <= 0) {
      throw telegramError("invalid_input", "The Telegram message timestamp is invalid.", { status: 422, retryable: false });
    }
    const updateId = safeId(envelope.update_id, "Telegram update ID");
    if (updateId.startsWith("-")) {
      throw telegramError("invalid_input", "The Telegram update ID is invalid.", { status: 422, retryable: false });
    }
    let replyToMessageId;
    if (message.reply_to_message !== undefined) {
      const reply = requireObject(message.reply_to_message, "The Telegram reply target is invalid.");
      replyToMessageId = safeId(reply.message_id, "Telegram reply message ID");
      if (replyToMessageId.startsWith("-")) {
        throw telegramError("invalid_input", "The Telegram reply message ID is invalid.", { status: 422, retryable: false });
      }
    }
    const result = {
      updateId,
      userId: safeId(from.id, "Telegram user ID", { user: true }),
      chatId: safeId(chat.id, "Telegram chat ID"),
      chatType: chat.type,
      messageId: safeId(message.message_id, "Telegram message ID"),
      ...(replyToMessageId ? { replyToMessageId } : {}),
      text: message.text,
      timestamp: new Date(message.date * 1_000).toISOString(),
      isBot: from.is_bot,
      ...(safeUsername(from.username) ? { usernameSafe: safeUsername(from.username) } : {}),
    };
    return telegramAdminUpdateSchema.parse(result);
  }

  isUserAllowed(userId) {
    return this.allowedUserIds.has(userId);
  }

  isChatAllowed(chatId) {
    return this.allowedChatIds.has(chatId);
  }

  async getBotHealth() {
    const checkedAt = healthTime(this.clock);
    if (!this.config.enabled) {
      return Object.freeze({ enabled: false, reachable: false, authenticated: false, checkedAt, errorCategory: "telegram_disabled" });
    }
    const startedAt = nowDate(this.clock).getTime();
    try {
      const bot = telegramBotUserSchema.parse(await this.client.getMe());
      return Object.freeze({
        enabled: true,
        reachable: true,
        authenticated: true,
        botIdSafe: safeIdHash(bot.id),
        ...(bot.username ? { botUsername: bot.username } : {}),
        checkedAt: healthTime(this.clock),
        latencyMs: Math.max(0, Math.min(60_000, nowDate(this.clock).getTime() - startedAt)),
      });
    } catch (error) {
      const code = healthError(error);
      return Object.freeze({
        enabled: true,
        reachable: !["provider_timeout", "provider_unavailable", "provider_rate_limited"].includes(code),
        authenticated: false,
        checkedAt: healthTime(this.clock),
        latencyMs: Math.max(0, Math.min(60_000, nowDate(this.clock).getTime() - startedAt)),
        errorCategory: code,
      });
    }
  }

  async getWebhookHealth() {
    const checkedAt = healthTime(this.clock);
    if (!this.config.enabled) {
      return Object.freeze({
        configured: false,
        expectedUrlMatches: this.config.webhookPublicUrl ? false : null,
        checkedAt,
        errorCategory: "telegram_disabled",
      });
    }
    try {
      const webhook = telegramWebhookInfoSchema.parse(await this.client.getWebhookInfo());
      return Object.freeze({
        configured: Boolean(webhook.url),
        expectedUrlMatches: this.config.webhookPublicUrl ? webhook.url === this.config.webhookPublicUrl : null,
        pendingUpdateCount: webhook.pendingUpdateCount,
        ...(webhook.lastErrorAt ? { lastErrorAt: webhook.lastErrorAt } : {}),
        ...(webhook.lastErrorCategory ? { lastErrorCategory: webhook.lastErrorCategory } : {}),
        ...(webhook.maxConnections ? { maxConnections: webhook.maxConnections } : {}),
        allowedUpdates: webhook.allowedUpdates,
        checkedAt: healthTime(this.clock),
      });
    } catch (error) {
      return Object.freeze({
        configured: false,
        expectedUrlMatches: this.config.webhookPublicUrl ? false : null,
        checkedAt: healthTime(this.clock),
        errorCategory: healthError(error),
      });
    }
  }

  async health() {
    const bot = await this.getBotHealth();
    const webhook = await this.getWebhookHealth();
    return telegramHealthProjectionSchema.parse({ ...bot, webhook });
  }

  async registerWebhook({ dropPendingUpdates = false } = {}) {
    this.assertEnabled();
    if (!this.config.webhookPublicUrl) throw telegramError("invalid_configuration", "Telegram webhook public URL is not configured.", { status: 503, retryable: false });
    const result = await this.client.setWebhook({
      url: this.config.webhookPublicUrl,
      secretToken: this.config.webhookSecretToken,
      allowedUpdates: TELEGRAM_ALLOWED_UPDATES,
      dropPendingUpdates,
    });
    return Object.freeze({
      ...result,
      urlConfigured: true,
      allowedUpdates: [...TELEGRAM_ALLOWED_UPDATES],
    });
  }

  async sendTestMessage({ chatId = this.config.testChatId, text = TELEGRAM_TEST_MESSAGE } = {}) {
    this.assertEnabled();
    let normalizedChatId;
    try {
      normalizedChatId = canonicalTelegramId(chatId, "Telegram test chat ID", { allowNumber: false });
    } catch {
      throw telegramError("invalid_input", "The Telegram test chat is invalid.", { status: 400, retryable: false });
    }
    if (!this.allowedChatIds.has(normalizedChatId) || normalizedChatId !== this.config.testChatId) {
      throw telegramError("chat_not_allowed", "The configured Telegram test chat is not approved.", { status: 403, retryable: false });
    }
    if (text !== TELEGRAM_TEST_MESSAGE) {
      throw telegramError("invalid_input", "Only the fixed Telegram connectivity test message is permitted.", { status: 400, retryable: false });
    }
    const result = telegramSendResultSchema.parse(await this.client.sendMessage({ chatId: normalizedChatId, text }));
    if (result.chatId !== normalizedChatId) {
      throw telegramError("provider_invalid_response", "Telegram returned a different test chat.", { retryable: false });
    }
    return result;
  }

  async sendEscalationNotification({ text } = {}) {
    this.assertEnabled();
    if (this.config.escalationNotificationsEnabled !== true || !this.config.escalationChatId) {
      throw telegramError("invalid_configuration", "Telegram escalation notifications are not enabled.", { status: 503, retryable: false });
    }
    if (typeof text !== "string" || text.length < 1 || text.length > MAX_TEXT_LENGTH || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(text)) {
      throw telegramError("invalid_input", "The Telegram escalation notification text is invalid.", { status: 400, retryable: false });
    }
    const chatId = canonicalTelegramId(this.config.escalationChatId, "Telegram escalation chat ID", { allowNumber: false });
    if (!this.allowedChatIds.has(chatId)) {
      throw telegramError("chat_not_allowed", "The configured Telegram escalation chat is not approved.", { status: 403, retryable: false });
    }
    const result = telegramSendResultSchema.parse(await this.client.sendMessage({ chatId, text }));
    if (result.chatId !== chatId) {
      throw telegramError("provider_invalid_response", "Telegram returned a different escalation chat.", { retryable: false });
    }
    return result;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.client.close?.();
    } catch (error) {
      throw safeTelegramError(error);
    }
  }
}

export function createTelegramAdminAdapter({ env = process.env, config = resolveTelegramAdminConfig({ env }), fetchImpl, clock, client } = {}) {
  return new TelegramAdminAdapter({
    config,
    client: client || new TelegramBotApiClient({ config, fetchImpl, clock }),
    clock,
  });
}
