import {
  normalizeInboundMessage,
  normalizeInboundMessages,
} from "../../shared/contracts/multimodal.js";

const CONTENT_TYPES = new Set(["text", "voice", "image", "document", "audio", "video", "location", "contact", "sticker", "reaction", "system"]);
const CHANNEL_MAP = Object.freeze({ website: "web", web: "web", whatsapp: "whatsapp", telegram: "telegram" });
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function internalUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value) ? value : null;
}

function safeType(message) {
  const type = String(message?.contentType || message?.messageType || "unknown");
  return CONTENT_TYPES.has(type) ? type : "unknown";
}

function safeChannel(message) {
  const channel = CHANNEL_MAP[message?.channel];
  if (!channel) throw new TypeError("Persisted message channel cannot be represented by the normalized turn contract.");
  return channel;
}

function repositoryPart(message, { sequence = 0, arrivalOrder = 0 } = {}) {
  const requestedType = safeType(message);
  const mediaReference = internalUuid(message?.mediaId);
  const type = ["voice", "image", "document", "audio", "video", "sticker"].includes(requestedType) && !mediaReference
    ? "unknown"
    : requestedType;
  const part = {
    id: message?.id,
    type,
    sequence,
    arrivalOrder,
    arrivedAt: message?.createdAt,
    metadata: {},
    replyReference: internalUuid(message?.replyToMessageId)
      ? { messageId: message.replyToMessageId }
      : null,
  };

  if (type === "text") part.text = message.body;
  if (type === "system") part.code = "persisted.system";
  if (["voice", "image", "document", "audio", "video", "sticker"].includes(type)) {
    part.mediaReference = mediaReference;
    part.mimeType = "application/octet-stream";
    part.size = 0;
    if (type === "image" || type === "document" || type === "video") part.caption = message.body || null;
    if (type === "sticker") part.emoji = null;
    if (["voice", "audio", "video"].includes(type)) part.duration = null;
  }
  if (type === "unknown") {
    part.mediaReference = null;
    part.mimeType = null;
    part.size = null;
  }
  return part;
}

export { normalizeInboundMessage, normalizeInboundMessages };

export function normalizePersistedInboundMessage({ message, turnId, processingBatchId, sequence = 0, arrivalOrder = sequence, languageHint = null } = {}) {
  if (!message || typeof message !== "object") throw new TypeError("A persisted inbound message is required.");
  if (message.direction !== undefined && message.direction !== "inbound") throw new TypeError("Only persisted inbound messages may be normalized.");
  return normalizeInboundMessage({
    turnId,
    conversationId: message.conversationId,
    processingBatchId,
    channel: safeChannel(message),
    createdAt: message.createdAt,
    languageHint,
    metadata: {},
    part: repositoryPart(message, { sequence, arrivalOrder }),
  });
}
