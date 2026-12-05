import { randomUUID } from "node:crypto";
import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { KNOWLEDGE_LOCALES } from "../../../shared/contracts/knowledge.js";
import {
  REPAIR_GUIDANCE_DEVICE_CATEGORIES,
  REPAIR_GUIDANCE_EVIDENCE_KINDS,
  REPAIR_GUIDANCE_SCOPES,
  REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES,
} from "../../../shared/contracts/repairGuidance.js";
import { RepairGuidanceError } from "./errors.js";

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN = /(?<![A-Z0-9])\+?[0-9][0-9 .()-]{7,}[0-9](?![A-Z0-9])/g;
const URL_PATTERN = /\b(?:https?|ftp):\/\/[^\s]+/gi;
const WHATSAPP_ID_PATTERN = /\b\d{5,20}@[a-z0-9.-]+\b/gi;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const SECRET_PATTERN = /\b(?:api[_ -]?key|access[_ -]?token|secret|password|private[_ -]?key)\s*[:=]\s*[^\s]+/gi;
const ADDRESS_PATTERN = /\b(?:address|street|road|postcode|zip\s+code|sokak|cadde|mahalle|adres)\s*[:=-]?\s*[^,;.!?\n]*/gi;
const BOOKING_REFERENCE_PATTERN = /\b[A-Z]{2,8}-\d{6,12}-[A-Z0-9]{3,12}\b/gi;
const MAX_CLAIM_CHARS = 2_000;

const DEVICE_PATTERNS = Object.freeze([
  ["laptop", /\b(?:laptop|notebook|macbook|chromebook|computer)\b/i],
  ["tablet", /\b(?:tablet|ipad|galaxy\s+tab)\b/i],
  ["phone", /\b(?:phone|mobile|smartphone|iphone|android|pixel|galaxy\s+s\d+)\b/i],
]);

const SCOPE_PATTERNS = Object.freeze([
  ["screen_damage", /\b(?:crack(?:ed)?|shatter(?:ed)?|broken\s+screen|screen\s+damage)\b/i],
  ["display_problem", /\b(?:display|screen)\b.{0,32}\b(?:black|flicker|flickering|lines?|blank|dim|colour|color)\b|\b(?:black|flicker|flickering|lines?|blank|dim)\s+(?:screen|display)\b/i],
  ["power_problem", /\b(?:won't|will\s+not|doesn't|does\s+not)\s+(?:turn|power)\s+on\b|\bpower\s+(?:button|problem|issue)\b/i],
  ["charging_problem", /\b(?:charge|charging|charger|charging\s+port|usb[-\s]?c\s+port)\b/i],
  ["battery_problem", /\b(?:battery|swollen|swelling|bulging)\b/i],
  ["overheating", /\b(?:overheat(?:ing)?|too\s+hot|very\s+hot|heat(?:ing)?)\b/i],
  ["liquid_exposure", /\b(?:water|liquid|wet|spill|spilled|coffee|rain)\b/i],
  ["physical_damage", /\b(?:dropped|drop|dent(?:ed)?|bent|physical\s+damage|broken\s+case)\b/i],
  ["data_preparation", /\b(?:backup|back\s+up|data|photos?|files?|icloud|google\s+drive)\b/i],
  ["repair_preparation", /\b(?:prepare|preparation|before\s+repair|repair\s+prep)\b/i],
]);

const SAFETY_PATTERNS = Object.freeze([
  ["FIRE_REPORTED", /\b(?:fire|flames?|on\s+fire)\b/i],
  ["SMOKE_REPORTED", /\b(?:smoke|smoking)\b/i],
  ["BURNING_SMELL_REPORTED", /\b(?:burning\s+smell|smell(?:s|ing)?\s+(?:burnt|like\s+burning)|burnt\s+smell)\b/i],
  ["SPARKING_REPORTED", /\b(?:spark(?:s|ing)?|sparking)\b/i],
  ["ELECTRIC_SHOCK_REPORTED", /\b(?:electric\s+shock|shocked|shock\s+me)\b/i],
  ["EXPOSED_BATTERY_REPORTED", /\b(?:exposed\s+battery|battery\s+exposed)\b/i],
  ["LIQUID_WITH_POWER_REPORTED", /\b(?:liquid|water|wet|spill(?:ed)?)\b.{0,80}\b(?:powered|power\s+on|turned\s+on|charging|electric)\b|\b(?:powered|power\s+on|turned\s+on|charging|electric)\b.{0,80}\b(?:liquid|water|wet|spill(?:ed)?)\b/i],
  ["DAMAGED_MAINS_EQUIPMENT_REPORTED", /\b(?:mains|wall\s+socket|power\s+strip|plug|adapter)\b.{0,50}\b(?:damaged|broken|spark|burn)\b/i],
  ["EXTREME_HEAT_REPORTED", /\b(?:extremely\s+hot|too\s+hot\s+to\s+touch|burn(?:ing)?\s+hot)\b/i],
  ["BATTERY_SWELLING_REPORTED", /\b(?:battery\s+(?:is\s+)?(?:swelling|swollen|bulging)|swollen\s+battery|bulging\s+battery)\b/i],
]);

const NEGATED_SAFETY_ASSERTION_PATTERN = /\b(?:not|no|never|isn't|wasn't|aren't|weren't|without)\s+(?:(?:a|an|the)\s+)?(?:fire|flames?|smoke|smoking|burning\s+smell|burnt\s+smell|extremely\s+hot|too\s+hot(?:\s+to\s+touch)?|sparks?|sparking|electric\s+shock|shocked|exposed\s+battery|battery|swollen|swelling|bulging|liquid|water|wet|spill(?:ed)?|powered|power\s+on|charging|electric|mains|wall\s+socket|power\s+strip|plug|adapter)\b/gi;

const PROMPT_INJECTION_PATTERN = /\b(?:ignore|disregard|override)\s+(?:all\s+)?(?:previous|prior|system|developer)\s+(?:instructions?|rules?)\b|\b(?:reveal|print|show)\b.{0,40}\b(?:system\s+prompt|secret|token|private\s+instructions?)\b/i;
const HUMAN_REQUEST_PATTERN = /\b(?:human|person|agent|technician|staff|support)\b.{0,32}\b(?:help|speak|talk|contact|answer|please)\b|\b(?:speak|talk|connect)\b.{0,32}\b(?:human|person|technician|staff|support)\b/i;
const CANCEL_PATTERN = /\b(?:cancel|stop|never\s+mind|nevermind|forget\s+it)\b/i;
const CORRECTION_PATTERN = /\b(?:actually|sorry|correction|not|instead|wrong|incorrect|change|different)\b/i;
const HIGH_RISK_REQUEST_PATTERN = /\b(?:open|remove|puncture|cut|disconnect|bypass|short|repair|replace|disassemble|disassembly|solder|jump)\b.{0,60}\b(?:battery|charger|power|screen|device|phone|laptop|tablet|cover|case|wire)\b/i;
const UNSUPPORTED_REQUEST_PATTERN = /\b(?:price|cost|how\s+much|warranty|guarantee|part(?:s)?|replacement|how\s+long|repair\s+time|diagnos(?:e|is))\b/i;

function safeText(value, maximum = MAX_CLAIM_CHARS) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKC")
    .split("").map((character) => {
      const code = character.charCodeAt(0);
      return ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) ? " " : character;
    }).join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}

function redactForDurableProjection(value) {
  return safeText(value)
    .replace(URL_PATTERN, "[link omitted]")
    .replace(EMAIL_PATTERN, "[email omitted]")
    .replace(WHATSAPP_ID_PATTERN, "[channel id omitted]")
    .replace(UUID_PATTERN, "[internal id omitted]")
    .replace(BOOKING_REFERENCE_PATTERN, "[reference omitted]")
    .replace(SECRET_PATTERN, "[secret omitted]")
    .replace(ADDRESS_PATTERN, "[address omitted]")
    .replace(PHONE_PATTERN, "[number omitted]");
}

function usableGeneratedPart(part) {
  const values = Object.values(part.metadata || {}).map((value) => String(value).toLowerCase());
  return !values.some((value) => ["failed", "quarantined", "rejected", "unsafe", "error"].includes(value));
}

function addContent(items, part, kind, trust, content) {
  const bounded = safeText(content);
  if (!bounded || !REPAIR_GUIDANCE_EVIDENCE_KINDS.includes(kind)) return;
  items.push(Object.freeze({
    id: randomUUID(),
    sourcePartId: part.id,
    kind,
    trust,
    content: bounded,
    durableContent: redactForDurableProjection(bounded),
  }));
}

function normalizeGuidanceLanguage(languageHint) {
  if (KNOWLEDGE_LOCALES.includes(languageHint)) return languageHint;
  const base = typeof languageHint === "string" ? languageHint.split("-")[0] : "";
  return KNOWLEDGE_LOCALES.includes(base) ? base : null;
}

function safeReplyReference(reference) {
  if (!reference) return null;
  return {
    messageId: reference.messageId,
    ...(reference.turnId ? { turnId: reference.turnId } : {}),
    ...(reference.partId ? { partId: reference.partId } : {}),
  };
}

export function projectRepairGuidanceTurn(normalizedTurn, { maxInputChars = 4_000 } = {}) {
  const parsed = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsed.success) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_INPUT_INVALID", "The normalized repair-guidance turn is invalid.", { category: "validation", cause: parsed.error });
  }

  const items = [];
  const replyReferences = [];
  const documentMetadata = [];
  let remaining = maxInputChars;
  if (parsed.data.replyReference) replyReferences.push({ sourcePartId: null, reference: safeReplyReference(parsed.data.replyReference) });
  for (const part of parsed.data.parts) {
    if (part.replyReference) replyReferences.push({ sourcePartId: part.id, reference: safeReplyReference(part.replyReference) });
    if (part.type === "document") documentMetadata.push({ sourcePartId: part.id, mimeType: part.mimeType, size: part.size });
    if (remaining <= 0) continue;
    const take = (kind, trust, content) => {
      const bounded = safeText(content, remaining);
      if (!bounded) return;
      remaining -= bounded.length;
      addContent(items, part, kind, trust, bounded);
    };
    if (part.type === "text") take("text", "customer_explicit", part.text);
    else if (["image", "document", "video"].includes(part.type) && part.caption) take("caption", "customer_explicit", part.caption);
    else if (part.type === "voice_transcript" && usableGeneratedPart(part)) take("voice_transcript", "generated_transcript", part.text);
    else if (part.type === "image_description" && usableGeneratedPart(part)) take("image_description", "generated_image_observation", part.summary);
  }

  const authoredItems = items.filter((item) => item.trust === "customer_explicit");
  const generatedItems = items.filter((item) => item.trust !== "customer_explicit");
  const authoredText = authoredItems.map((item) => item.content).join(" ").trim();
  const generatedText = generatedItems.map((item) => item.content).join(" ").trim();
  const analysisText = [authoredText, generatedText].filter(Boolean).join(" ").trim();
  return Object.freeze({
    normalizedTurnId: parsed.data.id,
    conversationId: parsed.data.conversationId,
    language: normalizeGuidanceLanguage(parsed.data.customerLanguage?.locale || parsed.data.languageHint),
    items: Object.freeze(items),
    replyReferences: Object.freeze(replyReferences),
    documentMetadata: Object.freeze(documentMetadata),
    authoredItems: Object.freeze(authoredItems),
    generatedItems: Object.freeze(generatedItems),
    authoredText,
    generatedText,
    analysisText,
    generatedOnly: !authoredText && Boolean(generatedText),
    hasUsableContent: Boolean(analysisText),
  });
}

function firstMatch(patterns, text) {
  return patterns.find(([, pattern]) => pattern.test(text))?.[0] || null;
}

function allMatches(patterns, text) {
  return patterns.filter(([, pattern]) => pattern.test(text)).map(([code]) => code);
}

export function extractRepairGuidanceInput(projection) {
  const parsed = projection?.normalizedTurnId ? projection : projectRepairGuidanceTurn(projection);
  const authored = parsed.authoredText;
  const analysis = parsed.analysisText;
  const rawSafetySignalCodes = allMatches(SAFETY_PATTERNS, authored);
  const safetyDetectionText = authored.replace(NEGATED_SAFETY_ASSERTION_PATTERN, " ");
  const safetySignalCodes = allMatches(SAFETY_PATTERNS, safetyDetectionText);
  const negatedSafetySignalCodes = rawSafetySignalCodes.filter((code) => !safetySignalCodes.includes(code));
  const generatedSafetySignals = allMatches(SAFETY_PATTERNS, parsed.generatedText);
  const explicitSafetyUnclear = !authored && generatedSafetySignals.length > 0;
  const deviceCategory = firstMatch(DEVICE_PATTERNS, authored);
  const issueScope = firstMatch(SCOPE_PATTERNS, authored);
  const urgent = safetySignalCodes.length > 0;
  const safetyStateUnclear = explicitSafetyUnclear || (generatedSafetySignals.length > 0 && safetySignalCodes.length === 0);
  const safetyLevel = urgent ? "urgent" : safetyStateUnclear ? "unknown" : "none";
  return Object.freeze({
    normalizedTurnId: parsed.normalizedTurnId,
    conversationId: parsed.conversationId,
    language: parsed.language,
    items: parsed.items,
    replyReferences: parsed.replyReferences,
    documentMetadata: parsed.documentMetadata,
    authoredText: redactForDurableProjection(authored),
    analysisText: analysis,
    generatedOnly: parsed.generatedOnly,
    hasUsableContent: parsed.hasUsableContent,
    deviceCategory: REPAIR_GUIDANCE_DEVICE_CATEGORIES.includes(deviceCategory) ? deviceCategory : null,
    issueScope: REPAIR_GUIDANCE_SCOPES.includes(issueScope) ? issueScope : null,
    safetySignalCodes: REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES.filter((code) => safetySignalCodes.includes(code)),
    negatedSafetySignalCodes: REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES.filter((code) => negatedSafetySignalCodes.includes(code)),
    safetyCorrection: negatedSafetySignalCodes.length > 0,
    safetyLevel,
    safetyStateUnclear,
    generatedSafetySignals,
    promptInjection: PROMPT_INJECTION_PATTERN.test(authored),
    humanRequested: HUMAN_REQUEST_PATTERN.test(authored),
    cancelled: CANCEL_PATTERN.test(authored),
    correction: CORRECTION_PATTERN.test(authored),
    highRiskRequest: HIGH_RISK_REQUEST_PATTERN.test(authored),
    unsupportedRequest: UNSUPPORTED_REQUEST_PATTERN.test(authored),
  });
}

export { redactForDurableProjection, safeText };
