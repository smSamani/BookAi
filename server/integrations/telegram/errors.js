import { redactSensitive, redactSensitiveText } from "../../security/redaction.js";

export const TELEGRAM_ERROR_CODES = Object.freeze([
  "telegram_disabled",
  "invalid_configuration",
  "invalid_input",
  "unauthorized",
  "forbidden",
  "admin_not_allowed",
  "chat_not_allowed",
  "provider_timeout",
  "provider_unavailable",
  "provider_rejected",
  "provider_rate_limited",
  "provider_invalid_response",
  "webhook_secret_invalid",
  "unsupported_update",
  "internal_telegram_error",
]);

const TRANSIENT_CODES = new Set(["provider_timeout", "provider_unavailable", "provider_rate_limited"]);
const ERROR_CATEGORIES = Object.freeze({
  telegram_disabled: "dependency",
  invalid_configuration: "validation",
  invalid_input: "validation",
  unauthorized: "authentication",
  forbidden: "authorization",
  admin_not_allowed: "authorization",
  chat_not_allowed: "authorization",
  provider_timeout: "dependency",
  provider_unavailable: "dependency",
  provider_rejected: "dependency",
  provider_rate_limited: "rate_limit",
  provider_invalid_response: "dependency",
  webhook_secret_invalid: "authorization",
  unsupported_update: "unsupported",
  internal_telegram_error: "internal",
});

export class TelegramAdapterError extends Error {
  constructor(code, message, { status, retryable, cause, details, providerErrorCode, retryAfterSeconds } = {}) {
    super(redactSensitiveText(message).slice(0, 500));
    this.name = "TelegramAdapterError";
    this.code = TELEGRAM_ERROR_CODES.includes(code) ? code : "internal_telegram_error";
    this.category = ERROR_CATEGORIES[this.code];
    this.retryable = retryable === undefined ? TRANSIENT_CODES.has(this.code) : Boolean(retryable);
    if (status !== undefined) this.status = status;
    if (providerErrorCode !== undefined) this.providerErrorCode = Number.isSafeInteger(providerErrorCode) ? providerErrorCode : undefined;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = Number.isSafeInteger(retryAfterSeconds) ? retryAfterSeconds : undefined;
    if (details !== undefined) this.details = redactSensitive(details);
    // Provider causes are intentionally not attached: a Telegram API URL contains the bot token.
    void cause;
  }
}

export function telegramError(code, message, options = {}) {
  return new TelegramAdapterError(code, message, options);
}

export function isTelegramAdapterError(error) {
  return error instanceof TelegramAdapterError;
}

export function safeTelegramError(error, fallbackCode = "internal_telegram_error") {
  if (isTelegramAdapterError(error)) return error;
  return new TelegramAdapterError(fallbackCode, "The Telegram adapter could not complete the operation.");
}

export function telegramProviderResponseError(status, { providerErrorCode, retryAfterSeconds } = {}) {
  if (status === 401) return telegramError("unauthorized", "Telegram rejected the bot credential.", { status, retryable: false, providerErrorCode });
  if (status === 403) return telegramError("forbidden", "Telegram denied the bot operation.", { status, retryable: false, providerErrorCode });
  if (status === 429) return telegramError("provider_rate_limited", "Telegram rate-limited the bot operation.", { status, retryable: true, providerErrorCode, retryAfterSeconds });
  if (status >= 500) return telegramError("provider_unavailable", "Telegram is temporarily unavailable.", { status, retryable: true, providerErrorCode });
  return telegramError("provider_rejected", "Telegram rejected the bot operation.", { status, retryable: false, providerErrorCode });
}
