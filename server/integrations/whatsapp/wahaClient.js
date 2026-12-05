import { adapterError, providerResponseError, safeAdapterError } from "./errors.js";

const JSON_CONTENT_TYPE = /(^|;)\s*application\/json(?:\s*;|$)/i;

function isAbortError(error) {
  return error?.name === "AbortError" || error?.code === "ABORT_ERR";
}

function byteLength(value) {
  return typeof Buffer === "undefined" ? new TextEncoder().encode(value).byteLength : Buffer.byteLength(value);
}

async function readBoundedBody(response, maxBytes) {
  if (!response.body?.getReader) {
    const text = await response.text();
    if (byteLength(text) > maxBytes) throw adapterError("provider_invalid_response", "The WhatsApp provider response was too large.");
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
        throw adapterError("provider_invalid_response", "The WhatsApp provider response was too large.");
      }
      chunks.push(chunk);
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error?.code === "provider_invalid_response") throw error;
    throw adapterError("provider_invalid_response", "The WhatsApp provider response could not be read.", { cause: error });
  }

  if (typeof Buffer !== "undefined") return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
  const decoder = new TextDecoder();
  return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode();
}

function parseJson(text, contentType) {
  if (!text.trim()) return undefined;
  if (contentType && !JSON_CONTENT_TYPE.test(contentType)) {
    throw adapterError("provider_invalid_response", "The WhatsApp provider returned a non-JSON response.");
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw adapterError("provider_invalid_response", "The WhatsApp provider returned invalid JSON.", { cause: error });
  }
}

function assertResponseBodyObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw adapterError("provider_invalid_response", "The WhatsApp provider returned an invalid response shape.");
  }
  return body;
}

/**
 * The client knows WAHA paths and transport details only. It has no business,
 * persistence, queue, or webhook responsibilities.
 */
export class WahaClient {
  constructor({ config, fetchImpl = globalThis.fetch, logger } = {}) {
    if (!config || typeof config !== "object") throw new TypeError("WhatsApp adapter configuration is required.");
    if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");
    this.config = config;
    this.fetchImpl = fetchImpl;
    this.logger = logger;
    this.controllers = new Set();
    this.closed = false;
  }

  assertOpen() {
    if (this.closed) throw adapterError("internal_adapter_error", "The WhatsApp adapter is closed.", { retryable: false });
  }

  buildUrl(path) {
    if (!this.config.baseUrl || !path.startsWith("/")) {
      throw adapterError("invalid_configuration", "The WhatsApp provider URL is not configured.", { retryable: false });
    }
    const url = new URL(path, `${this.config.baseUrl}/`);
    if (url.origin !== new URL(this.config.baseUrl).origin) {
      throw adapterError("invalid_configuration", "The WhatsApp provider URL is invalid.", { retryable: false });
    }
    return url;
  }

  async request(path, { method = "GET", body, timeoutMs, operation, sessionLookup = false, expectedStatuses = [200] } = {}) {
    this.assertOpen();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    this.controllers.add(controller);
    try {
      let response;
      try {
        const url = this.buildUrl(path);
        const headers = {
          Accept: "application/json",
          "X-Api-Key": this.config.apiKey,
        };
        let requestBody;
        if (body !== undefined) {
          headers["Content-Type"] = "application/json";
          requestBody = JSON.stringify(body);
        }
        response = await this.fetchImpl(url, {
          method,
          headers,
          body: requestBody,
          redirect: "error",
          signal: controller.signal,
        });
      } catch (error) {
        if (this.closed) throw adapterError("internal_adapter_error", "The WhatsApp adapter was closed while a request was active.", { cause: error, retryable: false });
        if (isAbortError(error)) {
          throw adapterError(operation === "send_text" ? "unknown_outcome" : "provider_timeout", "The WhatsApp provider request timed out.", {
            cause: error,
            retryable: false,
          });
        }
        throw adapterError("provider_unavailable", "The WhatsApp provider could not be reached.", { cause: error, retryable: true });
      }

      let text;
      try {
        text = await readBoundedBody(response, this.config.maxResponseBytes);
      } catch (error) {
        if (this.closed) throw adapterError("internal_adapter_error", "The WhatsApp adapter was closed while a response was active.", { cause: error, retryable: false });
        if (isAbortError(error)) {
          throw adapterError(operation === "send_text" ? "unknown_outcome" : "provider_timeout", "The WhatsApp provider response timed out.", {
            cause: error,
            retryable: false,
          });
        }
        throw safeAdapterError(error, "provider_invalid_response");
      }

      if (!expectedStatuses.includes(response.status)) {
        throw providerResponseError(response.status, { operation, sessionLookup });
      }

      let bodyValue;
      try {
        bodyValue = parseJson(text, response.headers?.get?.("content-type"));
      } catch (error) {
        throw safeAdapterError(error, "provider_invalid_response");
      }

      return { status: response.status, body: bodyValue };
    } finally {
      clearTimeout(timer);
      this.controllers.delete(controller);
    }
  }

  async health() {
    const result = await this.request("/health", {
      timeoutMs: this.config.healthTimeoutMs,
      operation: "health",
      expectedStatuses: [200],
    });
    return assertResponseBodyObject(result.body);
  }

  async session(sessionName) {
    const result = await this.request(`/api/sessions/${encodeURIComponent(sessionName)}`, {
      timeoutMs: this.config.healthTimeoutMs,
      operation: "session_health",
      sessionLookup: true,
      expectedStatuses: [200],
    });
    return assertResponseBodyObject(result.body);
  }

  async sendText({ sessionName, recipientExternalId, text, replyToExternalMessageId }) {
    const body = {
      session: sessionName,
      chatId: recipientExternalId,
      text,
      ...(replyToExternalMessageId ? { reply_to: replyToExternalMessageId } : {}),
    };
    const result = await this.request("/api/sendText", {
      method: "POST",
      body,
      timeoutMs: this.config.requestTimeoutMs,
      operation: "send_text",
      expectedStatuses: [200, 201],
    });
    return assertResponseBodyObject(result.body);
  }

  // Media retrieval is deliberately kept behind a provider-owned boundary.
  // The pinned WAHA contract in this repository does not expose a verified
  // media-download endpoint, so callers receive a bounded provider-pending
  // error instead of being allowed to fetch arbitrary URLs.
  async openMediaStream() {
    throw adapterError("provider_unavailable", "WAHA media download is not configured for this connector.", { retryable: false });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const controller of this.controllers) controller.abort();
    this.controllers.clear();
  }
}
