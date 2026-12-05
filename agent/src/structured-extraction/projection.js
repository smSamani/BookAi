import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import {
  STRUCTURED_EXTRACTION_PART_KINDS,
  validateStructuredBookingExtractionInput,
} from "../../../shared/contracts/structuredExtraction.js";
import { StructuredExtractionError } from "./errors.js";

const GENERATED_TYPES = new Set(["voice_transcript", "image_description"]);
const CAPTION_TYPES = new Set(["image", "document", "video"]);
const MEDIA_TYPES = new Set(["voice", "image", "document", "audio", "video", "location", "contact", "sticker", "reaction"]);
const MAX_PARTS = 32;
const MAX_PART_CHARS = 4_000;
const MAX_TOTAL_CHARS = 12_000;

function usableGeneratedPart(part) {
  const status = part.metadata?.processingStatus || part.metadata?.processing_status;
  return !["quarantined", "deleted", "invalid", "failed"].includes(status)
    && part.metadata?.valid !== false
    && part.metadata?.usable !== false;
}

function boundedContent(value) {
  if (typeof value !== "string") return undefined;
  const normalized = value.normalize("NFKC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim();
  return normalized ? normalized.slice(0, MAX_PART_CHARS) : undefined;
}

function evaluationDateFromTurn(turn) {
  return new Date(turn.createdAt).toISOString().slice(0, 10);
}

function partProjection(part) {
  const generated = GENERATED_TYPES.has(part.type);
  const valid = !generated || usableGeneratedPart(part);
  let kind;
  let content;
  if (part.type === "text") {
    kind = "text";
    content = boundedContent(part.text);
  } else if (CAPTION_TYPES.has(part.type)) {
    kind = "caption";
    content = boundedContent(part.caption);
  } else if (part.type === "voice_transcript") {
    kind = "voice_transcript";
    content = boundedContent(part.text);
  } else if (part.type === "image_description") {
    kind = "image_description";
    content = boundedContent(part.summary);
  } else if (part.type === "document") {
    kind = "document_metadata";
    content = boundedContent(part.caption);
  } else if (MEDIA_TYPES.has(part.type) || part.type === "unknown") {
    kind = "document_metadata";
  } else {
    kind = "document_metadata";
  }
  return {
    sourcePartId: part.id,
    kind,
    ...(content ? { content } : {}),
    generated,
    valid,
    order: part.sequence,
  };
}

function safePresence(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const knownFields = ["device", "issues", "customer_name", "phone", "email", "address", "postcode", "requested_date", "requested_window"];
  const result = {};
  for (const field of knownFields) {
    if (!value[field] || typeof value[field] !== "object" || Array.isArray(value[field])) continue;
    result[field] = {
      present: Boolean(value[field].present),
      ...(typeof value[field].state === "string" ? { state: value[field].state } : {}),
    };
  }
  return Object.keys(result).length ? result : undefined;
}

export function projectNormalizedTurnForExtraction(normalizedTurn, {
  expectedFields,
  currentFieldPresence,
  knownFields,
  languageHint,
  evaluationDate,
  maxParts = MAX_PARTS,
  maxInputChars = MAX_TOTAL_CHARS,
} = {}) {
  const parsedTurn = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsedTurn.success) {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_INPUT_INVALID", "The normalized turn is invalid.", { cause: parsedTurn.error });
  }
  if (!Number.isInteger(maxParts) || maxParts < 1 || maxParts > MAX_PARTS || !Number.isInteger(maxInputChars) || maxInputChars < 256 || maxInputChars > MAX_TOTAL_CHARS) {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_INPUT_TOO_LARGE", "The extraction input bound is invalid.");
  }
  const projectedParts = parsedTurn.data.parts.slice(0, maxParts).map(partProjection);
  let remaining = maxInputChars;
  const boundedParts = projectedParts.map((part) => {
    if (!part.content || remaining <= 0) return { ...part, content: undefined };
    const content = part.content.slice(0, remaining);
    remaining -= content.length;
    return content ? { ...part, content } : { ...part, content: undefined };
  });
  const value = {
    normalizedTurnId: parsedTurn.data.id,
    conversationId: parsedTurn.data.conversationId,
    parts: boundedParts,
    ...(Array.isArray(expectedFields) ? { expectedFields } : {}),
    ...((currentFieldPresence || knownFields) ? { currentFieldPresence: safePresence(currentFieldPresence || knownFields) } : {}),
    languageHint: languageHint === undefined
      ? parsedTurn.data.customerLanguage?.locale || parsedTurn.data.languageHint
      : languageHint,
    evaluationDate: evaluationDate || evaluationDateFromTurn(parsedTurn.data),
  };
  try {
    return validateStructuredBookingExtractionInput(value);
  } catch (error) {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_INPUT_INVALID", "The extraction input is invalid.", { cause: error });
  }
}

export const normalizeStructuredExtractionInput = projectNormalizedTurnForExtraction;
export { STRUCTURED_EXTRACTION_PART_KINDS };
