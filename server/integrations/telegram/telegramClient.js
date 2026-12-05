import { canonicalTelegramId, TELEGRAM_API_ORIGIN } from "../../config/telegram.js";
import {
  telegramError,
  telegramProviderResponseError,
} from "./errors.js";

const JSON_CONTENT_TYPE = /(^|;)\s*application\/json(?:\s*;|$)/i;
const MAX_DESCRIPTION_LENGTH = 240;

function isAbortError(error) {
  return error?.name === "AbortError" || error?.code === "ABORT_ERR";
}

function byteLength(value) {
  return typeof Buffer === "undefined" ? new TextEncoder().encode(value).byteLength : Buffer.byteLength(value, "utf8");
}

async function readBoundedBody(response, maxBytes) {
  const declaredLength = response.headers?.get?.("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    throw telegramError("provider_invalid_response", "Telegram returned an oversized response.", { retryable: false });
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (byteLength(text) > maxBytes) throw telegramError("provider_invalid_response", "Telegram returned an oversized response.", { retryable: false });
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      const chunk = result.value instanceof Uint8Array ? result.value : new Uint8Array(result.value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw telegramError("provider_invalid_response", "Telegram returned an oversized response.", { retryable: false });
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock?.();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(merged);
}

function parseJson(text) {
  if (!text.trim()) throw telegramError("provider_invalid_response", "Telegram returned an empty response.", { retryable: false });
  try {
    return JSON.parse(text);
  } catch {
    throw telegramError("provider_invalid_response", "Telegram returned invalid JSON.", { retryable: false });
  }
}

function boundedDescription(value) {
  return typeof value === "string" ? value.replace(/\p{Cc}/gu, " ").slice(0, MAX_DESCRIPTION_LENGTH) : undefined;
}

function safeProviderErrorDetails(payload) {
  const errorCode = Number.isSafeInteger(payload?.error_code) ? payload.error_code : undefined;
  const retryAfter = Number.isSafeInteger(payload?.parameters?.retry_after) && payload.parameters.retry_after >= 0
    ? payload.parameters.retry_after
    : undefined;
  return { providerErrorCode: errorCode, retryAfterSeconds: retryAfter, description: boundedDescription(payload?.description) };
}

function ensureObject(value, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw telegramError("provider_invalid_response", message, { retryable: false });
  }
  return value;
}

function safeId(value, label, { user = false } = {}) {
  try {
    return canonicalTelegramId(value, label, { user });
  } catch {
    throw telegramError("provider_invalid_response", "Telegram returned an invalid identifier.", { retryable: false });
  }
}

function safeUsername(value) {
  return typeof value === "string" && /^[A-Za-z0-9_]{1,32}$/.test(value) ? value : undefined;
}

export class TelegramBotApiClient {
  constructor({ config, fetchImpl = globalThis.fetch, clock = () => Date.now(), sleeper = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)), maxResponseBytes = 256 * 1024 } = {}) {
    if (!config || typeof config !== "object") throw new TypeError("Telegram configuration is required.");
    if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");
    this.config = config;
    this.fetchImpl = fetchImpl;
    this.clock = clock;
    this.sleeper = sleeper;
    this.maxResponseBytes = maxResponseBytes;
    this.controllers = new Set();
    this.closed = false;
  }

  assertEnabled() {
    if (!this.config.enabled) throw telegramError("telegram_disabled", "The Telegram administration bot is disabled.", { status: 503, retryable: false });
    if (this.closed) throw telegramError("internal_telegram_error", "The Telegram adapter is closed.", { retryable: false });
  }

  buildUrl(methodName) {
    if (!this.config.botToken || !/^[A-Za-z0-9:_-]+$/.test(this.config.botToken)) {
      throw telegramError("invalid_configuration", "The Telegram bot credential is not configured safely.", { status: 503, retryable: false });
    }
    return new URL(`/bot${this.config.botToken}/${methodName}`, `${TELEGRAM_API_ORIGIN}/`);
  }

  async requestOnce(methodName, { body, operation }) {
    this.assertEnabled();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
    timer.unref?.();
    this.controllers.add(controller);
    try {
      let response;
      try {
        const url = this.buildUrl(methodName);
        const headers = { Accept: "application/json" };
        let requestBody;
        if (body !== undefined) {
          headers["Content-Type"] = "application/json";
          requestBody = JSON.stringify(body);
        }
        response = await this.fetchImpl(url, {
          method: "POST",
          headers,
          body: requestBody,
          redirect: "error",
          signal: controller.signal,
        });
      } catch (error) {
        if (this.closed) throw telegramError("internal_telegram_error", "The Telegram adapter was closed while a request was active.", { retryable: false });
        if (isAbortError(error)) throw telegramError("provider_timeout", "The Telegram request timed out.", { retryable: false });
        throw telegramError("provider_unavailable", "Telegram could not be reached.", { retryable: true });
      }

      let text;
      try {
        text = await readBoundedBody(response, this.maxResponseBytes);
      } catch (error) {
        if (error instanceof Error && error.name === "TypeError") {
          throw telegramError("provider_invalid_response", "Telegram returned an unreadable response.", { retryable: false });
        }
        throw error;
      }

      let payload;
      try {
        if (!JSON_CONTENT_TYPE.test(response.headers?.get?.("content-type") || "application/json")) {
          throw telegramError("provider_invalid_response", "Telegram returned a non-JSON response.", { retryable: false });
        }
        payload = parseJson(text);
      } catch (error) {
        if (error instanceof Error && error.name === "TelegramAdapterError") throw error;
        throw telegramError("provider_invalid_response", "Telegram returned an invalid response.", { retryable: false });
      }

      if (!payload || typeof payload !== "object" || Array.isArray(payload) || typeof payload.ok !== "boolean") {
        throw telegramError("provider_invalid_response", "Telegram returned an invalid API envelope.", { retryable: false });
      }
      if (!payload.ok) {
        const details = safeProviderErrorDetails(payload);
        const providerError = telegramProviderResponseError(response.status, details);
        if (details.description) providerError.providerDescription = details.description;
        throw providerError;
      }
      if (response.status < 200 || response.status >= 300) {
        throw telegramProviderResponseError(response.status);
      }
      if (!("result" in payload)) throw telegramError("provider_invalid_response", "Telegram returned no result.", { retryable: false });
      void operation;
      return payload.result;
    } finally {
      clearTimeout(timer);
      this.controllers.delete(controller);
    }
  }

  async request(methodName, options = {}) {
    const readOnly = options.readOnly === true;
    const retryCount = readOnly ? 1 : 0;
    let attempt = 0;
    while (true) {
      try {
        return await this.requestOnce(methodName, options);
      } catch (error) {
        if (!readOnly || attempt >= retryCount || !error?.retryable) throw error;
        attempt += 1;
        await this.sleeper(50);
      }
    }
  }

  async getMe() {
    const result = ensureObject(await this.request("getMe", { operation: "get_me", readOnly: true }), "Telegram returned an invalid bot profile.");
    if (result.is_bot !== true) throw telegramError("provider_invalid_response", "Telegram returned an invalid bot profile.", { retryable: false });
    return {
      id: safeId(result.id, "bot ID", { user: true }),
      isBot: true,
      ...(safeUsername(result.username) ? { username: safeUsername(result.username) } : {}),
    };
  }

  async getWebhookInfo() {
    const result = ensureObject(await this.request("getWebhookInfo", { operation: "get_webhook_info", readOnly: true }), "Telegram returned invalid webhook information.");
    const pendingUpdateCount = result.pending_update_count;
    if (!Number.isSafeInteger(pendingUpdateCount) || pendingUpdateCount < 0 || pendingUpdateCount > 1_000_000) {
      throw telegramError("provider_invalid_response", "Telegram returned an invalid pending update count.", { retryable: false });
    }
    const allowedUpdates = Array.isArray(result.allowed_updates)
      ? result.allowed_updates.filter((value) => typeof value === "string" && value.length <= 80).slice(0, 100)
      : [];
    const lastErrorAt = Number.isSafeInteger(result.last_error_date) && result.last_error_date > 0
      ? new Date(result.last_error_date * 1_000).toISOString()
      : undefined;
    const maxConnections = Number.isSafeInteger(result.max_connections) && result.max_connections > 0 && result.max_connections <= 100
      ? result.max_connections
      : undefined;
    return {
      url: typeof result.url === "string" ? result.url.slice(0, 2_048) : "",
      pendingUpdateCount,
      ...(lastErrorAt ? { lastErrorAt } : {}),
      ...(result.last_error_message ? { lastErrorCategory: "provider_reported_error" } : {}),
      ...(maxConnections ? { maxConnections } : {}),
      allowedUpdates,
    };
  }

  async setWebhook({ url, secretToken, allowedUpdates, dropPendingUpdates = false } = {}) {
    if (typeof url !== "string" || !url.trim()) throw telegramError("invalid_input", "A Telegram webhook URL is required.", { retryable: false });
    if (typeof secretToken !== "string" || !secretToken.trim()) throw telegramError("invalid_configuration", "The Telegram webhook secret is not configured.", { retryable: false });
    const result = await this.request("setWebhook", {
      operation: "set_webhook",
      body: {
        url,
        secret_token: secretToken,
        allowed_updates: Array.isArray(allowedUpdates) ? [...allowedUpdates] : ["message"],
        drop_pending_updates: Boolean(dropPendingUpdates),
      },
    });
    if (result !== true) throw telegramError("provider_invalid_response", "Telegram did not confirm webhook registration.", { retryable: false });
    return Object.freeze({ registered: true, droppedPendingUpdates: Boolean(dropPendingUpdates) });
  }

  async sendMessage({ chatId, text } = {}) {
    const result = ensureObject(await this.request("sendMessage", {
      operation: "send_message",
      body: { chat_id: chatId, text },
    }), "Telegram returned an invalid message result.");
    const messageId = safeId(result.message_id, "message ID");
    const chat = ensureObject(result.chat, "Telegram returned no message chat.");
    const resultChatId = safeId(chat.id, "message chat ID");
    return Object.freeze({ provider: "telegram", messageId, chatId: resultChatId, accepted: true });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const controller of this.controllers) controller.abort();
    this.controllers.clear();
  }
}
