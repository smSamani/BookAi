import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { bookingReferenceSchema } from "../../../shared/contracts/common.js";
import { StatusFlowError } from "./errors.js";

const MAX_ITEM_CHARS = 2_000;
const MAX_TOTAL_CHARS = 4_000;
const REFERENCE_PATTERN = /(?<![A-Z0-9])ATA-\d{8}-[A-Z0-9]{6}(?![A-Z0-9])/g;
const REFERENCE_SIGNAL_PATTERN = /\b(?:ATA|reference|ref|booking\s*(?:number|reference|ref)|tracking\s*(?:number|reference|ref))\b/i;
const CORRECTION_PATTERN = /\b(?:wrong|incorrect|change|correct|update|instead|use)\b.{0,80}\b(?:reference|ref|booking|tracking|number|ATA-)\b/i;
const RETRY_PATTERN = /\b(?:try\s+again|retry|check\s+again|look\s+again|refresh)\b/i;
const CANCEL_PATTERN = /\b(?:cancel|stop|never\s+mind|nevermind)\b/i;

function safeText(value, maximum = MAX_ITEM_CHARS) {
  if (typeof value !== "string") return "";
  const withoutControls = [...value].map((character) => {
    const code = character.charCodeAt(0);
    return ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) ? " " : character;
  }).join("");
  return withoutControls
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}

export function projectStatusTurn(normalizedTurn) {
  const parsed = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsed.success) {
    throw new StatusFlowError("STATUS_FLOW_INPUT_INVALID", "The normalized status turn is invalid.", {
      category: "validation",
      cause: parsed.error,
    });
  }

  let remaining = MAX_TOTAL_CHARS;
  const orderedContent = [];
  let generatedContent = false;
  for (const part of parsed.data.parts) {
    const generated = part.type === "voice_transcript" || part.type === "image_description";
    if (generated) generatedContent = true;
    let content = null;
    let kind = null;
    if (part.type === "text") {
      content = part.text;
      kind = "text";
    } else if (["image", "document", "video"].includes(part.type) && part.caption) {
      content = part.caption;
      kind = "caption";
    }
    if (!content || remaining <= 0) continue;
    const bounded = safeText(content, Math.min(MAX_ITEM_CHARS, remaining));
    remaining -= bounded.length;
    if (bounded) orderedContent.push({ kind, content: bounded, sourcePartId: part.id, generated: false });
  }

  const authoredText = orderedContent.map((item) => item.content).join(" ").trim();
  return Object.freeze({
    normalizedTurnId: parsed.data.id,
    conversationId: parsed.data.conversationId,
    language: parsed.data.customerLanguage?.locale || parsed.data.languageHint || null,
    orderedContent: Object.freeze(orderedContent.map((item) => Object.freeze(item))),
    authoredText,
    hasCustomerAuthoredContent: Boolean(authoredText),
    generatedOnly: !authoredText && generatedContent,
  });
}

function parseReference(text) {
  const normalized = safeText(text, MAX_TOTAL_CHARS).toUpperCase();
  const matches = [...normalized.matchAll(REFERENCE_PATTERN)].map((match) => match[0]);
  const unique = [...new Set(matches)];
  if (unique.length > 1) return { reference: null, issue: "ambiguous" };
  if (unique.length === 1 && bookingReferenceSchema.safeParse(unique[0]).success) {
    return { reference: unique[0], issue: "valid" };
  }
  if (unique.length === 1 || REFERENCE_SIGNAL_PATTERN.test(normalized) || /\b(?:ATA-|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{15,})\b/i.test(normalized)) {
    return { reference: null, issue: "invalid" };
  }
  return { reference: null, issue: "missing" };
}

function isCorrection(text) {
  return CORRECTION_PATTERN.test(text) || /\buse\s+ATA-/i.test(text);
}

export function extractStatusInput(projection) {
  const parsed = projection?.normalizedTurnId ? projection : projectStatusTurn(projection);
  const reference = parseReference(parsed.authoredText);
  return Object.freeze({
    normalizedTurnId: parsed.normalizedTurnId,
    conversationId: parsed.conversationId,
    authoredText: parsed.authoredText,
    generatedOnly: parsed.generatedOnly,
    hasCustomerAuthoredContent: parsed.hasCustomerAuthoredContent,
    reference: reference.reference,
    referenceIssue: reference.issue,
    correction: isCorrection(parsed.authoredText),
    retryRequested: RETRY_PATTERN.test(parsed.authoredText),
    cancelled: CANCEL_PATTERN.test(parsed.authoredText),
  });
}

export { REFERENCE_PATTERN as statusReferencePattern };
