import { resolveWhatsAppAdapterConfig, whatsappExternalIdPattern, whatsappSessionNameSchema } from "../../config/whatsapp.js";
import {
  DELIVERY_STATUSES,
  normalizedDeliveryEventSchema,
  normalizedInboundMessageSchema,
  normalizedSessionStatusSchema,
  normalizedPresenceHintSchema,
  sendTextInputSchema,
  sendTextResultSchema,
  serviceHealthSchema,
  sessionHealthSchema,
} from "./contracts.js";
import { adapterError, errorCategory, isWhatsAppAdapterError, safeAdapterError } from "./errors.js";
import { WahaClient } from "./wahaClient.js";

const SAFE_EXTERNAL_ID = new RegExp(whatsappExternalIdPattern);
const SESSION_STATUS_MAP = Object.freeze({
  STOPPED: "stopped",
  STARTING: "transitional",
  SCAN_QR_CODE: "action_required",
  PASSKEY_REQUIRED: "action_required",
  PASSKEY_CONFIRMATION_REQUIRED: "action_required",
  WORKING: "operational",
  FAILED: "failed",
});
const ACK_STATUS_MAP = Object.freeze({
  [-1]: "failed",
  0: "accepted",
  1: "sent",
  2: "sent",
  3: "read",
  4: "played",
});
const ACK_NAME_MAP = Object.freeze({
  ERROR: -1,
  PENDING: 0,
  SERVER: 1,
  DEVICE: 2,
  READ: 3,
  PLAYED: 4,
});
const PRESENCE_KIND_MAP = Object.freeze({
  typing: "typing",
  composing: "typing",
  recording: "recording",
  paused: "paused",
  online: "online",
  offline: "offline",
});
const CONTENT_TYPE_MAP = Object.freeze({
  chat: "text",
  text: "text",
  ptt: "voice",
  voice: "voice",
  "voice-message": "voice",
  audio: "unsupported",
  image: "image",
  document: "document",
  location: "location",
  video: "unsupported",
  contact: "unsupported",
  vcard: "unsupported",
  sticker: "unsupported",
});
const RECOGNIZED_CONTENT_TYPE_MAP = Object.freeze({
  ptt: "voice",
  voice: "voice",
  "voice-message": "voice",
  audio: "audio",
  image: "image",
  document: "document",
  location: "location",
  video: "video",
  contact: "contact",
  vcard: "contact",
  sticker: "sticker",
});

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeExternalId(value, label, { required = true } = {}) {
  if (value === undefined || value === null || value === "") {
    if (!required) return undefined;
    throw adapterError("invalid_input", `The WhatsApp ${label} is required.`, { retryable: false });
  }
  if (typeof value !== "string" || !SAFE_EXTERNAL_ID.test(value)) {
    throw adapterError("invalid_input", `The WhatsApp ${label} is invalid.`, { retryable: false });
  }
  return value;
}

function safeSessionName(value, label = "session name") {
  const parsed = whatsappSessionNameSchema.safeParse(value);
  if (!parsed.success) throw adapterError("invalid_input", `The WhatsApp ${label} is invalid.`, { retryable: false });
  return parsed.data;
}

function safeFilename(value) {
  if (typeof value !== "string") return undefined;
  const filename = value.trim();
  if (!filename || filename.length > 255 || /[\\/\u0000-\u001f\u007f]/.test(filename)) return undefined;
  return filename;
}

function normalizeTimestamp(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw adapterError("invalid_input", `The WhatsApp ${label} timestamp is invalid.`, { retryable: false });
  }
  const milliseconds = value < 100_000_000_000 ? value * 1_000 : value;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) throw adapterError("invalid_input", `The WhatsApp ${label} timestamp is invalid.`, { retryable: false });
  return date.toISOString();
}

function providerVersionFromEnvelope(envelope, fallback) {
  const version = envelope?.environment?.version;
  return typeof version === "string" && /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,199}$/.test(version) ? version : fallback;
}

function requireWebjsEnvelope(payload, eventName) {
  if (!isObject(payload)) throw adapterError("invalid_input", "The WhatsApp event payload must be an object.", { retryable: false });
  if (payload.event !== eventName) throw adapterError("unsupported_event", "The WhatsApp event type is not supported by this adapter.", { retryable: false });
  if (payload.engine !== "WEBJS") throw adapterError("unsupported_event", "The WhatsApp event engine is not supported by this adapter.", { retryable: false });
  safeSessionName(payload.session);
  if (payload.timestamp !== undefined) normalizeTimestamp(payload.timestamp, "event");
  if (!isObject(payload.payload)) throw adapterError("invalid_input", "The WhatsApp event body is invalid.", { retryable: false });
  return payload;
}

function detectContent(payload) {
  const rawType = typeof payload.type === "string" ? payload.type.trim().toLowerCase() : "";
  const mediaType = typeof payload.media?.mimetype === "string" ? payload.media.mimetype.toLowerCase() : "";
  const inferredType = rawType || (mediaType.startsWith("image/") ? "image" : mediaType.startsWith("video/") ? "video" : mediaType.startsWith("audio/") ? "audio" : "");
  const recognizedContentType = RECOGNIZED_CONTENT_TYPE_MAP[inferredType] || (inferredType ? "unknown" : undefined);

  if (inferredType && CONTENT_TYPE_MAP[inferredType]) {
    return {
      contentType: CONTENT_TYPE_MAP[inferredType],
      recognizedContentType: recognizedContentType || (CONTENT_TYPE_MAP[inferredType] === "text" ? "text" : "unknown"),
    };
  }
  if (typeof payload.body === "string" && payload.body.trim()) return { contentType: "text", recognizedContentType: "text" };
  if (payload.hasMedia === true) return { contentType: "unsupported", recognizedContentType: recognizedContentType || "unknown" };
  throw adapterError("invalid_input", "The WhatsApp message has no supported content.", { retryable: false });
}

function mapSessionStatus(externalStatus) {
  return SESSION_STATUS_MAP[externalStatus] || "unknown";
}

function statusFlags(normalizedStatus) {
  return {
    authenticated: normalizedStatus === "operational" ? true : normalizedStatus === "unknown" || normalizedStatus === "missing" ? null : false,
    operational: normalizedStatus === "operational" ? true : normalizedStatus === "unknown" || normalizedStatus === "missing" ? null : false,
    actionRequired: normalizedStatus === "action_required" ? true : normalizedStatus === "unknown" || normalizedStatus === "missing" ? null : false,
  };
}

function healthResultBase(config, checkedAt) {
  return {
    version: 1,
    channel: "whatsapp",
    connector: "waha_webjs",
    provider: "waha",
    providerVersion: config.providerVersion,
    checkedAt,
  };
}

function parseContract(schema, value, code, message) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw adapterError(code, message, {
      retryable: false,
      details: { issues: parsed.error.issues.map((issue) => issue.path.join(".")) },
    });
  }
  return parsed.data;
}

function providerExternalId(value, label) {
  const candidates = typeof value === "string"
    ? [value]
    : isObject(value)
      ? [value._serialized, value.id, value.serialized]
      : [];
  const serialized = candidates.find((candidate) => typeof candidate === "string" && candidate.trim());
  try {
    return safeExternalId(serialized, label);
  } catch (error) {
    throw adapterError("provider_invalid_response", `The WhatsApp provider response did not contain a valid ${label}.`, {
      cause: error,
      retryable: false,
    });
  }
}

/**
 * Channel-neutral adapter for the pinned WAHA WEBJS connector. Ingress owns
 * authentication, persistence, identity resolution, and queueing later.
 */
export class WhatsAppAdapter {
  constructor({ config, client, clock = () => Date.now(), sleeper = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)) } = {}) {
    if (!config || typeof config !== "object") throw new TypeError("WhatsApp adapter configuration is required.");
    if (!client) throw new TypeError("A WhatsApp provider client is required.");
    this.config = config;
    this.client = client;
    this.clock = clock;
    this.sleeper = sleeper;
    this.closed = false;
  }

  assertEnabled() {
    if (!this.config.enabled) throw adapterError("adapter_disabled", "The WhatsApp adapter is disabled.", { retryable: false });
    if (this.closed) throw adapterError("internal_adapter_error", "The WhatsApp adapter is closed.", { retryable: false });
  }

  providerVersion(payload) {
    return providerVersionFromEnvelope(payload, this.config.providerVersion);
  }

  normalizeInbound(payload) {
    this.assertEnabled();
    const envelope = requireWebjsEnvelope(payload, "message");
    const message = envelope.payload;
    if (typeof message.hasMedia !== "boolean") throw adapterError("invalid_input", "The WhatsApp media indicator is invalid.", { retryable: false });
    const externalMessageId = safeExternalId(message.id, "message ID");
    const from = safeExternalId(message.from, "chat ID", { required: false });
    const to = safeExternalId(message.to, "recipient ID", { required: false });
    const fromMe = message.fromMe;
    if (typeof fromMe !== "boolean") throw adapterError("invalid_input", "The WhatsApp self-message indicator is invalid.", { retryable: false });
    const externalChatId = fromMe ? to || from : from;
    if (!externalChatId) throw adapterError("invalid_input", "The WhatsApp chat identity is required.", { retryable: false });
    const isGroup = externalChatId.endsWith("@g.us");
    const participant = safeExternalId(message.participant, "participant ID", { required: false });
    if (isGroup && !participant && !fromMe) throw adapterError("invalid_input", "The WhatsApp group participant is required.", { retryable: false });
    const externalUserId = fromMe ? participant || from || to : participant || from;
    if (!externalUserId) throw adapterError("invalid_input", "The WhatsApp sender identity is required.", { retryable: false });
    const content = detectContent(message);
    const timestamp = normalizeTimestamp(message.timestamp, "message");
    const replyToExternalMessageId = isObject(message.replyTo)
      ? safeExternalId(message.replyTo.id, "reply message ID", { required: false })
      : undefined;
    const metadata = {
      isGroup,
      hasMedia: message.hasMedia === true,
      ...(message.source === "api" || message.source === "app" ? { source: message.source } : {}),
      ...(participant ? { participant } : {}),
      ...(content.recognizedContentType && content.recognizedContentType !== "text" ? { recognizedContentType: content.recognizedContentType } : {}),
      ...(typeof message.media?.mimetype === "string" && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(message.media.mimetype.trim())
        ? { mediaMimeType: message.media.mimetype.trim().toLowerCase() }
        : {}),
      ...(safeFilename(message.media?.filename || message.filename) ? { filename: safeFilename(message.media?.filename || message.filename) } : {}),
    };
    const result = {
      version: 1,
      channel: "whatsapp",
      connector: "waha_webjs",
      ...(safeExternalId(envelope.id, "event ID", { required: false }) ? { externalEventId: envelope.id } : {}),
      externalMessageId,
      externalUserId,
      externalChatId,
      sessionName: safeSessionName(envelope.session),
      direction: fromMe ? "outbound" : "inbound",
      isFromSelf: fromMe,
      contentType: content.contentType,
      ...(content.contentType === "text" ? { text: message.body } : {}),
      ...(content.contentType !== "text" && typeof message.body === "string" && message.body.trim() ? { caption: message.body } : {}),
      timestamp,
      ...(replyToExternalMessageId ? { replyToExternalMessageId } : {}),
      rawEventType: "message",
      provider: "waha",
      providerVersion: this.providerVersion(envelope),
      metadata,
    };
    return parseContract(normalizedInboundMessageSchema, result, "invalid_input", "The WhatsApp inbound message could not be normalized.");
  }

  normalizeSessionStatus(payload) {
    this.assertEnabled();
    const envelope = requireWebjsEnvelope(payload, "session.status");
    const statusBody = envelope.payload;
    const sessionName = safeSessionName(envelope.session);
    if (typeof statusBody.status !== "string" || !statusBody.status.trim()) {
      throw adapterError("invalid_input", "The WhatsApp session status is invalid.", { retryable: false });
    }
    const externalStatus = statusBody.status.trim().toUpperCase();
    if (!/^[A-Z0-9_:-]{1,80}$/.test(externalStatus)) {
      throw adapterError("invalid_input", "The WhatsApp session status is invalid.", { retryable: false });
    }
    const normalizedStatus = mapSessionStatus(externalStatus);
    const flags = statusFlags(normalizedStatus);
    const result = {
      version: 1,
      channel: "whatsapp",
      connector: "waha_webjs",
      provider: "waha",
      providerVersion: this.providerVersion(envelope),
      sessionName,
      externalStatus,
      normalizedStatus,
      serviceReachable: true,
      sessionExists: true,
      ...flags,
      checkedAt: normalizeTimestamp(envelope.timestamp, "session status event"),
    };
    return parseContract(normalizedSessionStatusSchema, result, "invalid_input", "The WhatsApp session status could not be normalized.");
  }

  normalizePresence(payload) {
    this.assertEnabled();
    const envelope = requireWebjsEnvelope(payload, "presence.update");
    const body = envelope.payload;
    const rawChatId = body.chatId || body.chat_id || body.id || body.from || body.to || body.chat?.id;
    const externalChatId = safeExternalId(rawChatId, "presence chat ID");
    const rawKind = body.kind || body.presence || body.state || body.type;
    const kind = PRESENCE_KIND_MAP[String(rawKind || "").trim().toLowerCase()];
    if (!kind) throw adapterError("invalid_input", "The WhatsApp presence kind is invalid.", { retryable: false });
    let providerOccurredAt = null;
    if (body.timestamp !== undefined) providerOccurredAt = normalizeTimestamp(body.timestamp, "presence");
    else if (envelope.timestamp !== undefined) providerOccurredAt = normalizeTimestamp(envelope.timestamp, "presence event");
    return parseContract(normalizedPresenceHintSchema, {
      version: 1,
      channel: "whatsapp",
      connector: "waha_webjs",
      provider: "waha",
      providerVersion: this.providerVersion(envelope),
      sessionName: safeSessionName(envelope.session),
      externalChatId,
      kind,
      providerOccurredAt,
      receivedAt: new Date(this.clock()).toISOString(),
    }, "invalid_input", "The WhatsApp presence hint could not be normalized.");
  }

  normalizeDeliveryEvent(payload) {
    this.assertEnabled();
    const envelope = requireWebjsEnvelope(payload, "message.ack");
    const acknowledgement = envelope.payload;
    const externalMessageId = safeExternalId(acknowledgement.id, "acknowledged message ID");
    const ackNumber = typeof acknowledgement.ack === "number" ? acknowledgement.ack : ACK_NAME_MAP[String(acknowledgement.ackName || "").toUpperCase()];
    const status = Object.hasOwn(ACK_STATUS_MAP, ackNumber) ? ACK_STATUS_MAP[ackNumber] : "unknown";
    const providerStatus = typeof acknowledgement.ackName === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(acknowledgement.ackName)
      ? acknowledgement.ackName.toUpperCase()
      : typeof ackNumber === "number" && Number.isInteger(ackNumber) && ackNumber >= -1 && ackNumber <= 4
        ? `ACK_${ackNumber}`
        : "UNKNOWN";
    const participant = safeExternalId(acknowledgement.participant, "acknowledgement participant", { required: false });
    const result = {
      version: 1,
      channel: "whatsapp",
      connector: "waha_webjs",
      provider: "waha",
      providerVersion: this.providerVersion(envelope),
      sessionName: safeSessionName(envelope.session),
      ...(safeExternalId(envelope.id, "event ID", { required: false }) ? { externalEventId: envelope.id } : {}),
      externalMessageId,
      status,
      providerStatus,
      occurredAt: normalizeTimestamp(envelope.timestamp, "acknowledgement"),
      metadata: {
        ...(typeof acknowledgement.fromMe === "boolean" ? { fromMe: acknowledgement.fromMe } : {}),
        ...(participant ? { participant } : {}),
      },
    };
    return parseContract(normalizedDeliveryEventSchema, result, "invalid_input", "The WhatsApp delivery event could not be normalized.");
  }

  validateSendInput(input) {
    const parsed = sendTextInputSchema.safeParse(input);
    if (!parsed.success) throw adapterError("invalid_input", "The WhatsApp text message input is invalid.", { retryable: false, details: { issues: parsed.error.issues.map((issue) => issue.path.join(".")) } });
    return parsed.data;
  }

  async sendText(input) {
    this.assertEnabled();
    const value = this.validateSendInput(input);
    let response;
    try {
      response = await this.client.sendText(value);
    } catch (error) {
      if (isWhatsAppAdapterError(error)) throw error;
      throw safeAdapterError(error);
    }
    const externalMessageId = providerExternalId(response.id, "sent message ID");
    const externalChatId = providerExternalId(response.to || response.chatId || value.recipientExternalId, "sent chat ID");
    return parseContract(sendTextResultSchema, {
      provider: "waha",
      sessionName: value.sessionName,
      externalMessageId,
      externalChatId,
      acceptedAt: new Date(this.clock()).toISOString(),
      providerStatus: "accepted",
    }, "provider_invalid_response", "The WhatsApp send response could not be normalized.");
  }

  async openMediaStream({ sessionName, externalMessageId, contentType } = {}) {
    this.assertEnabled();
    if (typeof sessionName !== "string" || typeof externalMessageId !== "string" || typeof contentType !== "string") {
      throw adapterError("invalid_input", "The WhatsApp media reference is invalid.", { retryable: false });
    }
    try {
      return await this.client.openMediaStream({ sessionName, externalMessageId, contentType });
    } catch (error) {
      if (isWhatsAppAdapterError(error)) throw error;
      throw safeAdapterError(error);
    }
  }

  async withHealthRetry(operation) {
    let lastError;
    for (let attempt = 0; attempt <= this.config.healthRetryCount; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        lastError = safeAdapterError(error);
        if (lastError.code !== "provider_unavailable" || attempt >= this.config.healthRetryCount) throw lastError;
        await this.sleeper(this.config.healthRetryDelayMs);
      }
    }
    throw lastError;
  }

  async getServiceHealth() {
    this.assertEnabled();
    const startedAt = this.clock();
    const checkedAt = () => new Date(this.clock()).toISOString();
    try {
      const response = await this.withHealthRetry(() => this.client.health());
      const healthy = response.status === "ok";
      const result = {
        ...healthResultBase(this.config, checkedAt()),
        reachable: true,
        healthy,
        latencyMs: Math.max(0, this.clock() - startedAt),
        ...(healthy ? {} : { errorCategory: "provider_unavailable" }),
      };
      return serviceHealthSchema.parse(result);
    } catch (error) {
      const safeError = safeAdapterError(error);
      return serviceHealthSchema.parse({
        ...healthResultBase(this.config, checkedAt()),
        reachable: safeError.code !== "provider_unavailable" && safeError.code !== "provider_timeout",
        healthy: false,
        latencyMs: Math.max(0, this.clock() - startedAt),
        errorCategory: errorCategory(safeError),
      });
    }
  }

  async getSessionHealth(sessionName) {
    this.assertEnabled();
    const normalizedSessionName = safeSessionName(sessionName);
    const startedAt = this.clock();
    const checkedAt = () => new Date(this.clock()).toISOString();
    try {
      const response = await this.withHealthRetry(() => this.client.session(normalizedSessionName));
      if (typeof response.status !== "string" || !response.status.trim()) throw adapterError("provider_invalid_response", "The WhatsApp provider returned an invalid session status.");
      const externalStatus = response.status.trim().toUpperCase();
      if (!/^[A-Z0-9_:-]{1,80}$/.test(externalStatus)) throw adapterError("provider_invalid_response", "The WhatsApp provider returned an invalid session status.");
      const normalizedStatus = mapSessionStatus(externalStatus);
      const flags = statusFlags(normalizedStatus);
      return sessionHealthSchema.parse({
        ...healthResultBase(this.config, checkedAt()),
        sessionName: normalizedSessionName,
        exists: true,
        externalStatus,
        normalizedStatus,
        ...flags,
        serviceReachable: true,
        latencyMs: Math.max(0, this.clock() - startedAt),
      });
    } catch (error) {
      const safeError = safeAdapterError(error);
      if (safeError.code === "session_not_found") {
        return sessionHealthSchema.parse({
          ...healthResultBase(this.config, checkedAt()),
          sessionName: normalizedSessionName,
          exists: false,
          externalStatus: "MISSING",
          normalizedStatus: "missing",
          authenticated: false,
          operational: false,
          actionRequired: false,
          serviceReachable: true,
          latencyMs: Math.max(0, this.clock() - startedAt),
        });
      }
      return sessionHealthSchema.parse({
        ...healthResultBase(this.config, checkedAt()),
        sessionName: normalizedSessionName,
        exists: null,
        externalStatus: "UNKNOWN",
        normalizedStatus: "unknown",
        authenticated: null,
        operational: null,
        actionRequired: null,
        serviceReachable: safeError.code !== "provider_unavailable" && safeError.code !== "provider_timeout",
        latencyMs: Math.max(0, this.clock() - startedAt),
        errorCategory: errorCategory(safeError),
      });
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.client.close();
  }
}

export function createWhatsAppAdapter({ env = process.env, config, fetchImpl = globalThis.fetch, clock, sleeper, logger } = {}) {
  const resolvedConfig = config || resolveWhatsAppAdapterConfig({ env });
  const client = new WahaClient({ config: resolvedConfig, fetchImpl, logger });
  return new WhatsAppAdapter({ config: resolvedConfig, client, clock, sleeper });
}

export { DELIVERY_STATUSES };
