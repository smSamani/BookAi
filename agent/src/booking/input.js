import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { BookingFlowError } from "./errors.js";

const MAX_ITEM_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
const DEVICE_HINT_PATTERN = /\b(?:iphone|ipad|ipod|macbook|imac|galaxy|samsung|pixel|google\s+pixel|oneplus|xiaomi|redmi|huawei|oppo|nokia|motorola|sony|phone|tablet|smartwatch|watch)\b/i;
const EMAIL_PATTERN = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/i;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const POSTCODE_PATTERN = /\b\d{5}\b/;
const DATE_PATTERN = /\b(\d{4}-\d{2}-\d{2})\b/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function safeText(value, maximum = MAX_ITEM_CHARS) {
  if (typeof value !== "string") return "";
  return value
    .replace(CONTROL_CHARACTER_PATTERN, " ")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}

function sourcePartId(part) {
  return part.type === "voice_transcript" || part.type === "image_description"
    ? part.sourcePartId
    : part.id;
}

function contentItem(part, kind, content, generated) {
  const normalized = safeText(content);
  return {
    kind,
    ...(normalized ? { content: normalized } : {}),
    sourcePartId: sourcePartId(part),
    generated,
  };
}

export function projectBookingTurn(normalizedTurn) {
  const parsed = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsed.success) {
    throw new BookingFlowError("BOOKING_FLOW_INPUT_INVALID", "The normalized booking turn is invalid.", {
      category: "validation",
      cause: parsed.error,
    });
  }

  let remaining = MAX_TOTAL_CHARS;
  const orderedContent = [];
  for (const part of parsed.data.parts) {
    let item;
    if (part.type === "text") item = contentItem(part, "text", part.text, false);
    else if (part.type === "voice_transcript") item = contentItem(part, "voice_transcript", part.text, true);
    else if (part.type === "image_description") item = contentItem(part, "image_description", part.summary, true);
    else if (["image", "document", "video"].includes(part.type) && part.caption) item = contentItem(part, "caption", part.caption, false);
    else continue;

    if (item.content && remaining > 0) {
      const bounded = item.content.slice(0, remaining);
      remaining -= bounded.length;
      orderedContent.push({ ...item, ...(bounded ? { content: bounded } : {}) });
    } else {
      orderedContent.push({ ...item, content: undefined });
    }
  }

  return Object.freeze({
    normalizedTurnId: parsed.data.id,
    conversationId: parsed.data.conversationId,
    language: parsed.data.customerLanguage?.locale || parsed.data.languageHint || null,
    orderedContent: Object.freeze(orderedContent.map((item) => Object.freeze(item))),
    hasCustomerAuthoredContent: orderedContent.some((item) => !item.generated && Boolean(item.content)),
  });
}

function authoredText(projection) {
  return projection.orderedContent
    .filter((item) => !item.generated && Boolean(item.content))
    .map((item) => item.content)
    .join(" ")
    .trim();
}

function candidateText(projection) {
  return projection.orderedContent
    .filter((item) => Boolean(item.content) && (item.kind !== "image_description"))
    .map((item) => item.content)
    .join(" ")
    .trim();
}

function normalizedLookup(value) {
  return safeText(value, 1_000).toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function sourceTurnId(projection) {
  return projection.normalizedTurnId;
}

function extractDeviceQuery(text) {
  const normalized = safeText(text, 120);
  if (!normalized || /^(?:yes|no|ok|okay|fine|confirm|confirmed|book it|go ahead|proceed|cancel)$/i.test(normalized)) return null;
  if (!DEVICE_HINT_PATTERN.test(normalized)) return null;
  return normalized
    .replace(/^(?:i have|i've got|it is|it's|my device is|my phone is|the device is|model is)\s+/i, "")
    .replace(/\b(?:please|can you|could you)\s+(?:search|find)\s+/i, "")
    .split(/\b(?:my\s+name\s+is|name\s+is|phone\s+is|email\s+is|postcode|post\s*code)\b/i)[0]
    .replace(/\b(?:for|with)\s+(?:pickup|pick-up|pick\s+up|technician|on-site|onsite|dropoff|drop-off|post|postal|shipping|ship)\b.*$/i, "")
    .replace(/\b(?:in|at)\s+\d{5}\b.*$/i, "")
    .trim()
    .slice(0, 120);
}

function extractServiceMode(text) {
  const matches = [];
  const patterns = [
    ["pickup", /\b(?:pickup|pick-up|pick up|courier)\b/i],
    ["technician", /\b(?:technician|on-site|onsite|on site|visit)\b/i],
    ["dropoff", /\b(?:dropoff|drop-off|drop off|in store|store visit)\b/i],
    ["post", /\b(?:post|postal|mail|shipping|ship)\b/i],
  ];
  for (const [mode, pattern] of patterns) if (pattern.test(text)) matches.push(mode);
  return [...new Set(matches)];
}

function extractPhone(text) {
  const values = text.match(PHONE_PATTERN) || [];
  for (const value of values) {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15 || /^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
    return value.trim().replace(/[().\s-]+/g, "");
  }
  return null;
}

function extractName(text) {
  const match = text.match(/\b(?:my\s+name\s+is|name\s+is|i\s+am|i'm)\s+([\p{L}][\p{L}' .-]{1,119})/iu);
  if (!match) return null;
  const value = match[1]
    .replace(/\s+and\s+my\s+(?:phone|email|postcode|post\s*code|number)\b.*$/i, "")
    .split(/\b(?:phone|email|postcode|post\s*code|my\s+number)\b/i)[0]
    .trim();
  return /^[\p{L}][\p{L}' .-]{1,119}$/u.test(value) ? value : null;
}

function extractSchedule(text) {
  const date = text.match(DATE_PATTERN)?.[1] || null;
  const windowMatch = text.match(/\b(?:morning|afternoon|evening|early|late)\b(?:\s+\([^)]{1,100}\))?/i);
  return {
    requestedDate: date,
    requestedWindow: windowMatch ? safeText(windowMatch[0], 120) : null,
  };
}

function correctionKind(text) {
  if (/\b(?:wrong|change|different|instead|use)\b.{0,40}\b(?:device|phone|model|iphone|ipad|galaxy|pixel)\b/i.test(text)) return "device";
  if (/\b(?:wrong|change|different|instead|use)\b.{0,40}\b(?:issue|repair|problem|damage|screen|battery|camera|port)\b/i.test(text)) return "issues";
  if (/\b(?:wrong|change|different|instead|use)\b.{0,40}\b(?:service|pickup|dropoff|drop-off|technician|post|postal|shipping)\b/i.test(text)) return "service_mode";
  if (/\b(?:wrong|change|different)\b.{0,40}\b(?:postcode|post code|zip)\b/i.test(text)) return "postcode";
  if (/\b(?:change|update)\b.{0,40}\b(?:name|phone number|contact number|email|address)\b/i.test(text)) return "contact";
  return null;
}

function isCancellation(text) {
  return /\b(?:cancel|cancelled|do not book|don't book|stop|never mind|nevermind)\b/i.test(text);
}

function isExplicitConfirmation(text) {
  if (isCancellation(text) || correctionKind(text)) return false;
  return /^(?:yes|yes please|confirm|confirmed|book it|go ahead|proceed|please proceed)[.!\s]*$/i.test(text.trim());
}

function isAmbiguousAcknowledgement(text) {
  return /^(?:okay|ok|fine|maybe|looks good|that works)[.!\s]*$/i.test(text.trim());
}

function selectionTokens(value) {
  return normalizedLookup(value).split(" ").filter((token) => token.length > 2 && !["repair", "issue", "problem", "the", "for"].includes(token));
}

export function selectDeviceFromText(text, candidates) {
  const normalized = normalizedLookup(text);
  const ordinal = normalized.match(/\b(\d{1,2})\b/)?.[1];
  if (ordinal) {
    const index = Number(ordinal) - 1;
    if (index >= 0 && index < candidates.length) return [candidates[index]];
  }
  const exact = candidates.filter((candidate) => normalized === normalizedLookup(candidate.displayName));
  if (exact.length === 1) return exact;
  const matching = candidates.filter((candidate) => {
    const tokens = selectionTokens(candidate.displayName);
    return tokens.length > 0 && tokens.every((token) => normalized.includes(token));
  });
  return matching.length === 1 ? matching : [];
}

export function selectIssuesFromText(text, issues) {
  const normalized = normalizedLookup(text);
  const selected = [];
  const ordinalMatches = [...normalized.matchAll(/\b(\d{1,2})\b/g)].map((match) => Number(match[1]) - 1);
  for (const index of ordinalMatches) if (index >= 0 && index < issues.length) selected.push(issues[index].issueId);
  for (const issue of issues) {
    if (normalized.includes(normalizedLookup(issue.issueId))) selected.push(issue.issueId);
    const tokens = selectionTokens(issue.displayName);
    if (tokens.length > 0 && tokens.some((token) => normalized.includes(token))) selected.push(issue.issueId);
  }
  return [...new Set(selected)];
}

export function extractBookingInput(projection) {
  const authored = authoredText(projection);
  const candidates = candidateText(projection);
  const modeMatches = extractServiceMode(authored);
  const schedule = extractSchedule(authored);
  const email = authored.match(EMAIL_PATTERN)?.[0]?.trim().toLowerCase() || null;
  const phone = extractPhone(authored);
  const postcode = authored.match(POSTCODE_PATTERN)?.[0] || null;
  return Object.freeze({
    normalizedTurnId: sourceTurnId(projection),
    conversationId: projection.conversationId,
    authoredText: authored,
    candidateText: candidates,
    generatedOnly: !projection.hasCustomerAuthoredContent && projection.orderedContent.some((item) => item.generated && item.content),
    deviceQuery: extractDeviceQuery(authored),
    serviceModes: modeMatches,
    serviceMode: modeMatches.length === 1 ? modeMatches[0] : null,
    serviceModeAmbiguous: modeMatches.length > 1,
    postcode,
    email,
    phone,
    name: extractName(authored),
    requestedDate: schedule.requestedDate,
    requestedWindow: schedule.requestedWindow,
    cancelled: isCancellation(authored),
    correction: correctionKind(authored),
    explicitConfirmation: isExplicitConfirmation(authored),
    ambiguousAcknowledgement: isAmbiguousAcknowledgement(authored),
  });
}
