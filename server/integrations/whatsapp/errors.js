import { redactSensitive, redactSensitiveText } from "../../security/redaction.js";

export const WHATSAPP_ADAPTER_ERROR_CODES = Object.freeze([
  "adapter_disabled",
  "invalid_configuration",
  "invalid_input",
  "unauthorized",
  "forbidden",
  "session_not_found",
  "session_not_ready",
  "provider_unavailable",
  "provider_timeout",
  "provider_rejected",
  "provider_invalid_response",
  "unknown_outcome",
  "unsupported_event",
  "unsupported_content",
  "internal_adapter_error",
]);

const TRANSIENT_CODES = new Set(["provider_unavailable", "provider_timeout"]);

export class WhatsAppAdapterError extends Error {
  constructor(code, message, { status, retryable, cause, details } = {}) {
    super(redactSensitiveText(message).slice(0, 500), { cause });
    this.name = "WhatsAppAdapterError";
    this.code = WHATSAPP_ADAPTER_ERROR_CODES.includes(code) ? code : "internal_adapter_error";
    this.retryable = retryable === undefined ? TRANSIENT_CODES.has(this.code) : Boolean(retryable);
    if (status !== undefined) this.status = status;
    if (details !== undefined) this.details = redactSensitive(details);
  }
}

export function adapterError(code, message, options = {}) {
  return new WhatsAppAdapterError(code, message, options);
}

export function isWhatsAppAdapterError(error) {
  return error instanceof WhatsAppAdapterError;
}

export function errorCategory(error) {
  return WHATSAPP_ADAPTER_ERROR_CODES.includes(error?.code) ? error.code : "internal_adapter_error";
}

export function safeAdapterError(error, fallbackCode = "internal_adapter_error") {
  if (isWhatsAppAdapterError(error)) return error;
  return new WhatsAppAdapterError(fallbackCode, "The WhatsApp adapter could not complete the operation.", { cause: error });
}

export function providerResponseError(status, { operation = "request", sessionLookup = false } = {}) {
  if (status === 401) return adapterError("unauthorized", "The WhatsApp provider rejected the adapter credential.", { status, retryable: false });
  if (status === 403) return adapterError("forbidden", "The WhatsApp provider denied the adapter operation.", { status, retryable: false });
  if (status === 404 && sessionLookup) return adapterError("session_not_found", "The WhatsApp session was not found.", { status, retryable: false });
  if (status === 404 && operation === "send_text") return adapterError("session_not_found", "The WhatsApp session was not found.", { status, retryable: false });
  if (status === 409 && operation === "send_text") return adapterError("session_not_ready", "The WhatsApp session is not ready to send messages.", { status, retryable: false });
  if (status >= 500) return adapterError("provider_unavailable", "The WhatsApp provider is temporarily unavailable.", { status, retryable: true });
  return adapterError("provider_rejected", "The WhatsApp provider rejected the adapter operation.", { status, retryable: false });
}
