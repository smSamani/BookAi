import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierInputSchema } from "../../../shared/contracts/intentClassification.js";
import { IntentClassifierError } from "./errors.js";

const GENERATED_TYPES = new Set(["voice_transcript", "image_description"]);
const CAPTION_TYPES = new Set(["image", "document", "video"]);
const MEDIA_TYPES = new Set(["voice", "image", "document", "audio", "video", "location", "contact", "sticker", "reaction"]);
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d|\b\d{10,15}\b)/g;
const WHATSAPP_ID_PATTERN = /\b\d{5,20}@[a-z0-9.-]+\b/gi;
const URL_PATTERN = /\b(?:https?|ftp):\/\/[^\s]+/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const BOOKING_REFERENCE_PATTERN = /\b[A-Z]{2,8}-\d{6,12}-[A-Z0-9]{3,12}\b/gi;
const SECRET_ASSIGNMENT_PATTERN = /\b(?:api[_ -]?key|access[_ -]?token|secret|password|private[_ -]?key|key)\s*[:=]\s*[^\s]+/gi;
const ADDRESS_MARKER_PATTERN = /\b(?:address|street|road|postcode|zip code|sokak|cadde|mahalle|adres)\s*[:=-]?\s*[^,;.!?\n]*/gi;
const DEFAULT_MAX_ITEM_CHARS = 4_000;

function safeText(value, maximum = DEFAULT_MAX_ITEM_CHARS) {
  if (typeof value !== "string") return "";
  const withoutControlCharacters = [...value].map((character) => {
    const code = character.codePointAt(0);
    return (code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127
      ? " "
      : character;
  }).join("");
  const normalized = withoutControlCharacters
    .normalize("NFKC")
    .replace(URL_PATTERN, "[redacted]")
    .replace(EMAIL_PATTERN, "[redacted]")
    .replace(WHATSAPP_ID_PATTERN, "[redacted]")
    .replace(PHONE_PATTERN, "[redacted]")
    .replace(UUID_PATTERN, "[redacted]")
    .replace(BOOKING_REFERENCE_PATTERN, "[redacted]")
    .replace(SECRET_ASSIGNMENT_PATTERN, "[redacted]")
    .replace(ADDRESS_MARKER_PATTERN, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.slice(0, maximum);
}

function generatedResultIsUsable(part) {
  const processingStatus = part.metadata?.processingStatus || part.metadata?.processing_status;
  if (["quarantined", "deleted", "invalid", "failed"].includes(processingStatus)) return false;
  if (part.metadata?.valid === false || part.metadata?.usable === false) return false;
  return true;
}

function sourceMessageId(part) {
  return part.type === "voice_transcript" || part.type === "image_description" ? part.sourcePartId : part.id;
}

function contentItem({ kind, content, part, generated }) {
  const normalizedContent = safeText(content);
  return {
    kind,
    ...(normalizedContent ? { content: normalizedContent } : {}),
    sourceMessageId: sourceMessageId(part),
    generated,
  };
}

function projectPart(part) {
  if (GENERATED_TYPES.has(part.type) && !generatedResultIsUsable(part)) return null;
  if (part.type === "text") return contentItem({ kind: "text", content: part.text, part, generated: false });
  if (part.type === "voice_transcript") return contentItem({ kind: "voice_transcript", content: part.text, part, generated: true });
  if (part.type === "image_description") return contentItem({ kind: "image_description", content: part.summary, part, generated: true });
  if (CAPTION_TYPES.has(part.type) && part.caption) return contentItem({ kind: "caption", content: part.caption, part, generated: false });
  if (part.type === "document") return contentItem({ kind: "document_metadata", content: "document attachment", part, generated: false });
  if (MEDIA_TYPES.has(part.type) || part.type === "unknown") return contentItem({ kind: "unknown", part, generated: false });
  return contentItem({ kind: "unknown", part, generated: false });
}

function capTotalContent(items, maximum) {
  let remaining = maximum;
  return items.map((item) => {
    if (!item.content || remaining <= 0) return { ...item, content: undefined };
    const content = item.content.slice(0, remaining);
    remaining -= content.length;
    return content ? { ...item, content } : { ...item, content: undefined };
  });
}

export function projectNormalizedTurn(normalizedTurn, { maxInputChars = 4_000, maxParts = 32 } = {}) {
  const parsed = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsed.success) throw new IntentClassifierError("INTENT_INPUT_INVALID", "The normalized turn is invalid.", { cause: parsed.error });
  if (!Number.isInteger(maxInputChars) || maxInputChars < 256 || maxInputChars > 20_000) {
    throw new IntentClassifierError("INTENT_INPUT_TOO_LARGE", "The classifier input bound is invalid.");
  }
  if (!Number.isInteger(maxParts) || maxParts < 1 || maxParts > 64) {
    throw new IntentClassifierError("INTENT_INPUT_TOO_LARGE", "The classifier part bound is invalid.");
  }
  const sourceParts = parsed.data.parts.slice(0, maxParts);
  const projected = sourceParts.map(projectPart).filter(Boolean);
  if (!projected.length) {
    const source = sourceParts[0];
    projected.push(contentItem({ kind: "unknown", part: source, generated: false }));
  }
  const bounded = capTotalContent(projected, maxInputChars);
  const result = intentClassifierInputSchema.safeParse({
    normalizedTurnId: parsed.data.id,
    languageHint: parsed.data.customerLanguage?.locale || parsed.data.languageHint,
    orderedContent: bounded,
  });
  if (!result.success) throw new IntentClassifierError("INTENT_INPUT_INVALID", "The classifier input projection is invalid.", { cause: result.error });
  return Object.freeze({
    normalizedTurnId: result.data.normalizedTurnId,
    languageHint: result.data.languageHint,
    orderedContent: Object.freeze(result.data.orderedContent.map((item) => Object.freeze({ ...item }))),
  });
}

export const normalizeIntentClassifierInput = projectNormalizedTurn;

export function getProjectedText(input) {
  return input.orderedContent.map((item) => item.content || "").filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function hasGeneratedContent(input) {
  return input.orderedContent.some((item) => item.generated && Boolean(item.content));
}

export function hasCustomerAttachment(input) {
  return input.orderedContent.some((item) => ["caption", "document_metadata", "unknown"].includes(item.kind));
}

export const redactClassifierText = safeText;
