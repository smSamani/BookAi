import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import {
  CUSTOMER_LANGUAGE_POLICY_VERSION,
  languagePolicyInputSchema,
  languagePolicyResultSchema,
  normalizedTurnCustomerLanguageSchema,
  supportedCustomerLocaleSchema,
  validateLanguagePolicyResult,
} from "../../../shared/contracts/customerLanguage.js";

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const TURKISH_CHARACTER_PATTERN = /[çğıöşüİ]/i;
const UNSUPPORTED_SCRIPT_PATTERN = /[\u0370-\u052F\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF]/u;

const ENGLISH_TERMS = new Map([
  ["hello", 3], ["hi", 2], ["please", 1], ["need", 1], ["repair", 1], ["screen", 1], ["broken", 1],
  ["phone", 1], ["battery", 1], ["track", 1], ["booking", 1], ["status", 1], ["issue", 1], ["can", 1],
  ["continue", 1], ["speak", 1], ["talk", 1], ["reply", 1], ["friday", 1], ["saturday", 1],
  ["morning", 1], ["afternoon", 1], ["thanks", 2], ["thank", 2], ["yes", 1], ["no", 1], ["the", 1],
  ["my", 1], ["is", 1], ["what", 1], ["how", 1], ["want", 1], ["use", 1], ["pickup", 1], ["dropoff", 1],
  ["technician", 1], ["estimate", 1], ["price", 1], ["cost", 1],
]);

const TURKISH_TERMS = new Map([
  ["merhaba", 3], ["türkçe", 3], ["turkce", 3], ["telefonum", 2], ["telefon", 1], ["ekran", 2],
  ["kırık", 2], ["kirik", 2], ["kırıldı", 2], ["kirildi", 2], ["batarya", 2], ["tamir", 2],
  ["takip", 2], ["istiyorum", 2], ["lütfen", 2], ["lutfen", 2], ["evet", 1], ["hayır", 2], ["hayir", 2],
  ["hizmet", 1], ["cihaz", 2], ["sorun", 2], ["teslim", 1], ["alma", 1], ["almak", 1], ["teknisyen", 1],
  ["posta", 1], ["devam", 2], ["konuşalım", 3], ["konusalim", 3], ["nedir", 1], ["cumartesi", 2],
  ["cuma", 1], ["öğleden", 2], ["ogleden", 2], ["sonra", 1], ["rezervasyon", 2], ["numara", 1],
  ["adres", 1], ["bölge", 1], ["bolge", 1], ["uygun", 1], ["fiyat", 1], ["sorunu", 1],
]);

const UNSUPPORTED_MARKERS = new Set(["bonjour", "hallo", "hola", "guten", "gracias", "merci", "shalom"]);

export class CustomerLanguagePolicyError extends Error {
  constructor(code, message = "The customer language policy input is invalid.", { cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "CustomerLanguagePolicyError";
    this.code = /^LANGUAGE_POLICY_[A-Z0-9_]{2,79}$/.test(code) ? code : "LANGUAGE_POLICY_INPUT_INVALID";
  }
}

function normalizeDetectionText(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKC")
    .replace(CONTROL_CHARACTER_PATTERN, " ")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function tokens(value) {
  return normalizeDetectionText(value).split(/\s+/).filter(Boolean);
}

function explicitLocaleForText(value) {
  const normalized = normalizeDetectionText(value);
  if (!normalized) return null;
  if (
    /^(?:english|english please)$/.test(normalized)
    || /(?:please\s+)?(?:speak|continue|talk|reply|respond)(?:\s+in)?\s+english/.test(normalized)
    || /can\s+we\s+continue\s+in\s+english/.test(normalized)
    || /(?:i\s+prefer|let us continue in)\s+english/.test(normalized)
  ) return "en";
  if (
    /^(?:türkçe|turkce)(?:\s+(?:lütfen|lutfen|konuşalım|konusalim|devam edelim))?$/.test(normalized)
    || /(?:türkçe|turkce)\s+(?:lütfen|lutfen|konuşalım|konusalim|devam edelim)/.test(normalized)
    || /(?:türkçe|turkce)\s+(?:konuş|devam)/.test(normalized)
  ) return "tr";
  return null;
}

function scoreText(value) {
  const normalized = normalizeDetectionText(value);
  const words = tokens(value);
  let english = 0;
  let turkish = 0;
  for (const word of words) {
    english += ENGLISH_TERMS.get(word) || 0;
    turkish += TURKISH_TERMS.get(word) || 0;
  }
  if (TURKISH_CHARACTER_PATTERN.test(value)) turkish += 2;
  const explicit = explicitLocaleForText(value);
  if (explicit === "en") english += 5;
  if (explicit === "tr") turkish += 5;
  const unsupported = UNSUPPORTED_SCRIPT_PATTERN.test(value) || words.some((word) => UNSUPPORTED_MARKERS.has(word));
  return { english, turkish, explicit, unsupported, hasLetters: /\p{L}/u.test(normalized) };
}

function detectionForTexts(values) {
  const scores = { english: 0, turkish: 0, explicit: null, unsupported: false, hasLetters: false };
  const explicitLocales = new Set();
  for (const value of values) {
    const current = scoreText(value);
    scores.english += current.english;
    scores.turkish += current.turkish;
    scores.unsupported ||= current.unsupported;
    scores.hasLetters ||= current.hasLetters;
    if (current.explicit) explicitLocales.add(current.explicit);
  }
  if (explicitLocales.size > 1) return { locale: null, confidence: "ambiguous", mixed: true, ...scores };
  if (explicitLocales.size === 1) {
    scores.explicit = [...explicitLocales][0];
    return { locale: scores.explicit, confidence: "explicit", mixed: false, ...scores };
  }
  if (scores.english === 0 && scores.turkish === 0) {
    return { locale: null, confidence: "ambiguous", mixed: false, ...scores };
  }
  const difference = Math.abs(scores.english - scores.turkish);
  if (scores.english > 0 && scores.turkish > 0 && difference <= 1) {
    return { locale: null, confidence: "ambiguous", mixed: true, ...scores };
  }
  const locale = scores.english > scores.turkish ? "en" : "tr";
  const winner = Math.max(scores.english, scores.turkish);
  const confidence = winner >= 3 && difference >= 2 ? "strong" : "weak";
  return { locale, confidence, mixed: false, ...scores };
}

export function detectSupportedCustomerLanguage(text) {
  const detection = detectionForTexts([text]);
  return Object.freeze({
    locale: detection.locale,
    confidence: detection.confidence,
    explicit: Boolean(detection.explicit),
    mixed: Boolean(detection.mixed),
  });
}

function turnEvidence(normalizedTurn) {
  if (normalizedTurn === undefined || normalizedTurn === null) return { authoredTexts: [], authoredCaptions: [], trustedTranscriptLocale: null };
  const parsed = normalizedTurnSchema.safeParse(normalizedTurn);
  if (!parsed.success) throw new CustomerLanguagePolicyError("LANGUAGE_POLICY_INPUT_INVALID", "The normalized turn is invalid.", { cause: parsed.error });
  const authoredTexts = [];
  const authoredCaptions = [];
  const transcriptLocales = [];
  for (const part of parsed.data.parts) {
    if (part.type === "text") authoredTexts.push(part.text);
    if (["image", "document", "video"].includes(part.type) && part.caption) authoredCaptions.push(part.caption);
    if (part.type === "voice_transcript" && part.language) transcriptLocales.push(part.language);
  }
  const turnLanguageHint = parsed.data.languageHint;
  const trustedTranscriptLocale = [...transcriptLocales, turnLanguageHint]
    .map((value) => typeof value === "string" ? value.split("-")[0] : "")
    .find((value) => value === "en" || value === "tr") || null;
  return { authoredTexts, authoredCaptions, trustedTranscriptLocale };
}

function safeLocale(value, field, { allowLanguageTag = false } = {}) {
  if (value === undefined || value === null || value === "") return null;
  const candidate = allowLanguageTag && typeof value === "string" ? value.split("-")[0] : value;
  try {
    return supportedCustomerLocaleSchema.parse(candidate);
  } catch (cause) {
    throw new CustomerLanguagePolicyError("LANGUAGE_POLICY_UNSUPPORTED_LOCALE", `${field} is not supported.`, { cause });
  }
}

function result({ locale, confidence, changed, reasonCode }) {
  return Object.freeze(languagePolicyResultSchema.parse({
    locale,
    confidence,
    changed,
    reasonCode,
    policyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
  }));
}

export function resolveCustomerLanguage({
  normalizedTurn,
  establishedLocale,
  conversationLocale,
  explicitLocale,
  trustedTranscriptLocale,
  authoredTexts = [],
  authoredCaptions = [],
} = {}) {
  const turn = turnEvidence(normalizedTurn);
  if (!Array.isArray(authoredTexts) || !Array.isArray(authoredCaptions)) {
    throw new CustomerLanguagePolicyError("LANGUAGE_POLICY_INPUT_INVALID", "Authored language evidence must be arrays.");
  }
  const parsedInput = languagePolicyInputSchema.parse({
    establishedLocale: safeLocale(establishedLocale ?? conversationLocale, "establishedLocale"),
    explicitLocale: safeLocale(explicitLocale, "explicitLocale"),
    authoredTexts: [...turn.authoredTexts, ...authoredTexts],
    authoredCaptions: [...turn.authoredCaptions, ...authoredCaptions],
    trustedTranscriptLocale: safeLocale(trustedTranscriptLocale ?? turn.trustedTranscriptLocale, "trustedTranscriptLocale", { allowLanguageTag: true }),
  });
  const established = parsedInput.establishedLocale;
  const textDetection = detectionForTexts(parsedInput.authoredTexts);
  const captionDetection = detectionForTexts(parsedInput.authoredCaptions);
  const combinedDetection = detectionForTexts([...parsedInput.authoredTexts, ...parsedInput.authoredCaptions]);
  const explicit = parsedInput.explicitLocale || textDetection.explicit;
  if (explicit) {
    return result({
      locale: explicit,
      confidence: "explicit",
      changed: Boolean(established && established !== explicit),
      reasonCode: explicit === "tr" ? "EXPLICIT_TURKISH_REQUEST" : "EXPLICIT_ENGLISH_REQUEST",
    });
  }
  if (textDetection.locale && textDetection.confidence === "strong") {
    return result({
      locale: textDetection.locale,
      confidence: textDetection.confidence,
      changed: Boolean(established && established !== textDetection.locale),
      reasonCode: textDetection.locale === "tr" ? "CURRENT_TURN_TURKISH" : "CURRENT_TURN_ENGLISH",
    });
  }
  if (captionDetection.explicit) {
    return result({
      locale: captionDetection.explicit,
      confidence: "explicit",
      changed: Boolean(established && established !== captionDetection.explicit),
      reasonCode: captionDetection.explicit === "tr" ? "EXPLICIT_TURKISH_REQUEST" : "EXPLICIT_ENGLISH_REQUEST",
    });
  }
  if (captionDetection.locale && captionDetection.confidence === "strong") {
    return result({
      locale: captionDetection.locale,
      confidence: captionDetection.confidence,
      changed: Boolean(established && established !== captionDetection.locale),
      reasonCode: captionDetection.locale === "tr" ? "CURRENT_TURN_TURKISH" : "CURRENT_TURN_ENGLISH",
    });
  }
  const detected = combinedDetection;
  if (established && (detected.mixed || !detected.locale || detected.confidence === "weak" || detected.locale === established)) {
    return result({
      locale: established,
      confidence: detected.mixed || !detected.locale ? "ambiguous" : "weak",
      changed: false,
      reasonCode: detected.mixed ? "MIXED_PRESERVE_ESTABLISHED" : detected.locale === established ? "ESTABLISHED_CONVERSATION_LOCALE" : "AMBIGUOUS_PRESERVE_ESTABLISHED",
    });
  }
  if (detected.locale) {
    return result({
      locale: detected.locale,
      confidence: detected.confidence,
      changed: false,
      reasonCode: detected.locale === "tr" ? "CURRENT_TURN_TURKISH" : "CURRENT_TURN_ENGLISH",
    });
  }
  if (parsedInput.trustedTranscriptLocale) {
    return result({
      locale: parsedInput.trustedTranscriptLocale,
      confidence: "weak",
      changed: false,
      reasonCode: "TRUSTED_TRANSCRIPT_LOCALE",
    });
  }
  return result({
    locale: "en",
    confidence: "fallback",
    changed: false,
    reasonCode: detected.unsupported && detected.hasLetters ? "UNSUPPORTED_LANGUAGE_FALLBACK" : "NO_LANGUAGE_SIGNAL_FALLBACK",
  });
}

export function attachCustomerLanguageMetadata(normalizedTurn, languagePolicyResult) {
  const turn = normalizedTurnSchema.parse(normalizedTurn);
  const validated = validateLanguagePolicyResult(languagePolicyResult);
  const language = normalizedTurnCustomerLanguageSchema.parse({
    locale: validated.locale,
    confidence: validated.confidence,
    reasonCode: validated.reasonCode,
    policyVersion: validated.policyVersion,
  });
  return Object.freeze({ ...turn, customerLanguage: language });
}

export const resolveCustomerLanguagePolicy = resolveCustomerLanguage;
