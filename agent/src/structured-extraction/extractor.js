import { createHash } from "node:crypto";
import {
  STRUCTURED_EXTRACTION_FIELDS,
  STRUCTURED_EXTRACTION_REASON_CODES,
  STRUCTURED_EXTRACTION_VERSION,
  STRUCTURED_EXTRACTION_POLICY_VERSION,
  STRUCTURED_EXTRACTION_PROVIDER_VERSION,
  validateStructuredBookingExtractionInput,
  validateStructuredBookingExtractionResult,
} from "../../../shared/contracts/structuredExtraction.js";
import { emailSchema, phoneSchema } from "../../../shared/contracts/common.js";
import { StructuredExtractionError } from "./errors.js";
import { projectNormalizedTurnForExtraction } from "./projection.js";

const FIELD_SET = new Set(STRUCTURED_EXTRACTION_FIELDS);
const EXPLICIT_PARTS = new Set(["text", "caption"]);
const CONTROL_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_CONTEXT_PATTERN = /\b(?:phone|mobile|telephone|tel|contact)\s*(?:number|no\.?|num\.?)?\s*(?:is|:|-)??\s*([+]?\d[\d\s().-]{6,}\d)/i;
const PHONE_MARKER_PATTERN = /\b(?:phone|mobile|telephone|tel|contact\s+number|my\s+number)\b/i;
const UK_POSTCODE_PATTERN = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;
const NUMERIC_POSTCODE_PATTERN = /\b\d{5}\b/;
const INJECTION_PATTERN = /\b(?:ignore|disregard)\s+(?:the|all)?\s*(?:schema|instructions|rules)|\b(?:create|confirm)\s+(?:the\s+)?booking\b|\bset\s+(?:deviceid|estimate|workflow|status)\b|\bcall\s+(?:calculate|create|search|list|get)_[a-z_]+|\b(?:system prompt|staff fields|mark .* verified)\b/i;

const DEVICE_PATTERNS = [
  /\b(?:apple\s+)?iphone\s+(?:se(?:\s*\d+)?|\d{1,2}(?:\s+(?:pro(?:\s+max)?|plus|mini|max|ultra))?)\b/gi,
  /\b(?:samsung\s+)?(?:galaxy\s+)?(?:s|a|m|note)\s?\d{1,3}(?:\s+(?:ultra|plus|fe|pro))?\b/gi,
  /\b(?:samsung\s+)?(?:galaxy\s+)?z\s?(?:fold|flip)\s?\d?\b/gi,
  /\b(?:google\s+)?pixel\s+\d{1,2}(?:\s+(?:pro|xl|a))?\b/gi,
  /\boneplus\s+\d{1,2}(?:\s+(?:pro|t|r))?\b/gi,
  /\b(?:xiaomi|redmi|huawei|oppo|nokia|motorola|sony)\s+[a-z0-9][a-z0-9 +.-]{1,24}\b/gi,
];

const DEVICE_BRANDS = [
  ["iphone", "Apple"],
  ["ipad", "Apple"],
  ["apple", "Apple"],
  ["samsung", "Samsung"],
  ["galaxy", "Samsung"],
  ["pixel", "Google"],
  ["google", "Google"],
  ["oneplus", "OnePlus"],
  ["xiaomi", "Xiaomi"],
  ["redmi", "Xiaomi"],
  ["huawei", "Huawei"],
  ["oppo", "Oppo"],
  ["nokia", "Nokia"],
  ["motorola", "Motorola"],
  ["sony", "Sony"],
];

const ISSUE_RULES = [
  { label: "screen cracked", pattern: /\b(?:screen|display)\b.{0,24}\b(?:crack(?:ed)?|broken|shatter(?:ed)?|damag(?:ed|e)|problem|issue)\b|\b(?:crack(?:ed)?|broken|shatter(?:ed)?|damag(?:ed|e))\b.{0,24}\b(?:screen|display)\b/i },
  { label: "battery drains quickly", pattern: /\bbattery\b.{0,28}\b(?:drain(?:s|ing)?|dies|not hold|doesn.t hold|swollen|damag(?:ed|e)|problem|issue)\b|\b(?:drain(?:s|ing)?|dies)\b.{0,20}\bbattery\b/i },
  { label: "does not charge", pattern: /\b(?:doesn.t|won.t|will not|cannot|can.t)\b.{0,12}\bcharg(?:e|ing)\b|\bcharg(?:e|ing)\b.{0,12}\b(?:doesn.t|won.t|will not)\b/i },
  { label: "charging port problem", pattern: /\b(?:charging?|usb)\s+port\b|\bport\b.{0,16}\bcharg/i },
  { label: "camera does not work", pattern: /\bcamera\b.{0,24}\b(?:doesn.t|won.t|not work|broken|blurry|damag)/i },
  { label: "speaker problem", pattern: /\bspeaker\b.{0,24}\b(?:quiet|low|doesn.t|won.t|broken|damag|not work)/i },
  { label: "water damage", pattern: /\b(?:water|liquid)\s+damage\b|\bdropped\s+(?:it\s+)?in\s+water\b/i },
  { label: "back glass damaged", pattern: /\bback\s+(?:glass|cover)\b.{0,20}\b(?:crack|broken|damag|shatter)/i },
];

const WEEKDAYS = new Map([
  ["sunday", 0], ["monday", 1], ["tuesday", 2], ["wednesday", 3],
  ["thursday", 4], ["friday", 5], ["saturday", 6],
]);
const MONTHS = new Map([
  ["january", 0], ["february", 1], ["march", 2], ["april", 3], ["may", 4], ["june", 5],
  ["july", 6], ["august", 7], ["september", 8], ["october", 9], ["november", 10], ["december", 11],
]);

function compact(value, maximum = 320) {
  if (typeof value !== "string") return "";
  return value.normalize("NFKC").replace(CONTROL_PATTERN, " ").replace(/\s+/g, " ").trim().slice(0, maximum);
}

function lower(value) {
  return compact(value).toLocaleLowerCase("en-GB");
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function uniqueBy(values, key) {
  const seen = new Set();
  return values.filter((value) => {
    const identifier = key(value);
    if (seen.has(identifier)) return false;
    seen.add(identifier);
    return true;
  });
}

function canonical(value) {
  return compact(value).toLocaleLowerCase("en-GB").replace(/[^a-z0-9]+/g, " ").trim();
}

function precedence(item) {
  if (item.kind === "text") return 0;
  if (item.kind === "caption") return 1;
  if (item.kind === "voice_transcript") return 2;
  if (item.kind === "image_description") return 3;
  return 3;
}

function trustFor(item, ambiguous = false) {
  if (!item.generated) return ambiguous ? "customer_ambiguous" : "customer_explicit";
  if (item.kind === "voice_transcript") return "generated_transcript_candidate";
  if (item.kind === "image_description") return "generated_image_observation";
  return "unsupported";
}

function sourceParts(items) {
  return unique(items.map((item) => item.sourcePartId)).slice(0, 8);
}

function distinctValues(values, key = (value) => canonical(value)) {
  return uniqueBy(values, key);
}

function createEnvelope({ item, items = [item], status = "candidate", confidence = "explicit", value, ambiguous = false, observation = false }) {
  return {
    status,
    value,
    confidence: observation ? "generated_candidate" : confidence,
    source: trustFor(item, ambiguous),
    sourceParts: sourceParts(items),
  };
}

function candidateEvidence(items) {
  return items.filter((item) => item.valid && item.content && item.kind !== "document_metadata");
}

function findDeviceMatches(text) {
  const matches = [];
  for (const pattern of DEVICE_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) matches.push(compact(match[0]));
  }
  return distinctValues(matches);
}

function brandFor(value) {
  const normalized = lower(value);
  for (const [hint, brand] of DEVICE_BRANDS) if (normalized.includes(hint)) return brand;
  return null;
}

function deviceValue(query, rawCandidate = query) {
  const brandCandidate = brandFor(query);
  const modelCandidate = /\d/.test(query) || /\b(?:se|fold|flip)\b/i.test(query) ? query : null;
  return {
    query: compact(query),
    ...(rawCandidate ? { rawCandidate: compact(rawCandidate) } : {}),
    brandCandidate,
    modelCandidate,
  };
}

function deviceCandidate(items, state) {
  const evidence = candidateEvidence(items).filter((item) => item.kind !== "image_description");
  const parsedAll = evidence.flatMap((item) => {
    const models = findDeviceMatches(item.content);
    if (models.length) return models.map((query) => ({ item, query }));
    const broad = item.content.match(/\b(?:iphone|ipad|apple|samsung|galaxy|pixel|oneplus|xiaomi|redmi|huawei|oppo|nokia|motorola|sony)\b/i);
    return broad ? [{ item, query: compact(broad[0]) }] : [];
  });
  const minimum = parsedAll.length ? Math.min(...parsedAll.map((entry) => precedence(entry.item))) : 0;
  const parsed = parsedAll.filter((entry) => precedence(entry.item) === minimum);
  if (parsedAll.some((entry) => !entry.item.generated) && parsedAll.some((entry) => entry.item.generated)) state.reasonCodes.add("GENERATED_CONFLICT_IGNORED");
  if (!parsed.length) return null;
  const models = distinctValues(parsed.filter((entry) => /\d/.test(entry.query) || /\b(?:se|fold|flip)\b/i.test(entry.query)).map((entry) => entry.query));
  const allQueries = distinctValues(parsed.map((entry) => entry.query));
  const ambiguous = models.length > 1 || (!models.length && allQueries.length >= 1) || allQueries.length > 1;
  const chosen = models[0] || allQueries[0];
  const selected = parsed.filter((entry) => allQueries.includes(entry.query)).map((entry) => entry.item);
  if (ambiguous) state.ambiguousFields.add("device");
  if (!models.length) state.reasonCodes.add("DEVICE_TOO_BROAD");
  if (models.length > 1) state.reasonCodes.add("MULTIPLE_DEVICE_CANDIDATES");
  return createEnvelope({
    item: selected[0],
    items: selected,
    status: ambiguous ? "ambiguous" : "candidate",
    confidence: ambiguous ? "ambiguous" : selected[0].generated ? "generated_candidate" : "explicit",
    value: deviceValue(models.length > 1 ? models.join(" or ") : chosen, chosen),
    ambiguous,
  });
}

function issueMatches(text) {
  return ISSUE_RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.label);
}

function negativeIssue(text, label) {
  const normalized = lower(text);
  const term = label.split(" ")[0];
  return new RegExp(`\\b(?:not|no|without)\\b[^.!?]{0,32}\\b${term}\\b`, "i").test(normalized)
    || new RegExp(`\\b${term}\\b[^.!?]{0,16}\\b(?:not|no)\\b`, "i").test(normalized);
}

function issueCandidate(items, state) {
  const evidence = candidateEvidence(items);
  const parsedAll = evidence.flatMap((item) => issueMatches(item.content)
    .filter((label) => !negativeIssue(item.content, label))
    .map((label) => ({ item, label })));
  if (!parsedAll.length) {
    const hasAlternative = evidence.some((item) => /\b(?:screen|display)\b[^.!?]{0,24}\b(?:or|maybe)\b[^.!?]{0,24}\bbattery\b|\bbattery\b[^.!?]{0,24}\b(?:or|maybe)\b[^.!?]{0,24}\b(?:screen|display)\b/i.test(item.content));
    if (hasAlternative) {
      const item = evidence.find((candidate) => /\b(?:screen|battery)\b/i.test(candidate.content));
      if (item) {
        state.ambiguousFields.add("issues");
        state.reasonCodes.add("ISSUE_AMBIGUOUS");
        return [createEnvelope({ item, status: "ambiguous", confidence: "ambiguous", value: { label: "screen or battery" }, ambiguous: true })];
      }
    }
    return [];
  }
  const minimum = Math.min(...parsedAll.map((entry) => precedence(entry.item)));
  const parsed = parsedAll.filter((entry) => precedence(entry.item) === minimum);
  if (parsedAll.some((entry) => !entry.item.generated) && parsedAll.some((entry) => entry.item.generated)) state.reasonCodes.add("GENERATED_CONFLICT_IGNORED");
  if (!parsed.length) return [];
  const labels = distinctValues(parsed.map((entry) => entry.label));
  const ambiguousText = evidence.some((item) => /\b(?:or|maybe|perhaps)\b/i.test(item.content) && labels.length > 1);
  if (ambiguousText) {
    state.ambiguousFields.add("issues");
    state.reasonCodes.add("ISSUE_AMBIGUOUS");
    const selected = parsed.map((entry) => entry.item);
    return [createEnvelope({
      item: selected[0], items: selected, status: "ambiguous", confidence: "ambiguous",
      value: { label: labels.join(" or ") }, ambiguous: true,
    })];
  }
  if (labels.length > 1) state.reasonCodes.add("MULTIPLE_ISSUE_CANDIDATES");
  const result = labels.map((label) => {
    const selected = parsed.filter((entry) => entry.label === label).map((entry) => entry.item);
    const observation = selected[0].generated && selected[0].kind === "image_description";
    if (observation) {
      state.reasonCodes.add("GENERATED_EVIDENCE_ONLY");
      state.ambiguousFields.add("issues");
    }
    return createEnvelope({
      item: selected[0], items: selected, status: observation ? "observation" : "candidate",
      confidence: observation ? "generated_candidate" : selected[0].generated ? "generated_candidate" : "explicit",
      value: { label }, observation,
    });
  });
  return result.slice(0, 8);
}

function normalizePhone(value) {
  const compactValue = compact(value);
  const plus = compactValue.trim().startsWith("+") ? "+" : "";
  const digits = compactValue.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  const normalized = `${plus}${digits}`;
  return phoneSchema.safeParse(normalized).success ? normalized : null;
}

function parseName(text) {
  const match = text.match(/\b(?:my\s+name\s+is|name\s+is|i\s+am|i['’]m)\s+([^,.;\n]+?)(?=\s+(?:and\s+my|my\s+(?:phone|email|address)|and|on|for)\b|[,.;]|$)/i);
  if (!match) return null;
  const value = compact(match[1], 200);
  if (!value || value.split(/\s+/).length > 8 || /\b(?:looking|calling|sending|asking)\b/i.test(value)) return null;
  return value;
}

function parseContact(items, state) {
  const fields = { customerName: null, phone: null, email: null };
  const fieldDefinitions = [
    ["customerName", (text) => parseName(text)],
    ["phone", (text) => {
      const match = text.match(PHONE_CONTEXT_PATTERN);
      if (match) return { value: normalizePhone(match[1]), raw: match[1], invalid: !normalizePhone(match[1]) };
      return null;
    }],
    ["email", (text) => {
      const marker = /\bemail\b\s*(?:address)?\s*(?:is|:|-)?\s*([^\s,;]+)?/i.exec(text);
      const candidates = [...text.matchAll(EMAIL_PATTERN)].map((match) => match[0]);
      const raw = candidates[0] || (marker ? marker[1] : null);
      if (!raw) return null;
      const value = candidates[0] || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null);
      const validated = value && emailSchema.safeParse(value).success ? value : null;
      return { value: validated, raw, invalid: !validated };
    }],
  ];
  const evidence = candidateEvidence(items).filter((item) => item.kind !== "image_description");
  for (const [field, parser] of fieldDefinitions) {
    const parsedAll = evidence.map((item) => {
      const parsedValue = parser(item.content);
      return { item, result: typeof parsedValue === "string" ? { value: parsedValue } : parsedValue };
    }).filter((entry) => entry.result);
    const minimum = parsedAll.length ? Math.min(...parsedAll.map((entry) => precedence(entry.item))) : 0;
    const parsed = parsedAll.filter((entry) => precedence(entry.item) === minimum);
    if (parsedAll.some((entry) => !entry.item.generated) && parsedAll.some((entry) => entry.item.generated)) state.reasonCodes.add("GENERATED_CONFLICT_IGNORED");
    if (!parsed.length) continue;
    const distinct = distinctValues(parsed.map((entry) => entry.result.value || "invalid"));
    const ambiguous = distinct.length > 1;
    if (ambiguous) {
      state.ambiguousFields.add(field === "customerName" ? "customer_name" : field);
      state.reasonCodes.add("CONTACT_AMBIGUOUS");
    }
    const selected = parsed[0];
    const result = selected.result;
    const invalid = Boolean(result.invalid);
    if (invalid) state.reasonCodes.add(field === "phone" ? "INVALID_PHONE_CANDIDATE" : "INVALID_EMAIL_CANDIDATE");
    fields[field] = createEnvelope({
      item: selected.item,
      items: parsed.map((entry) => entry.item),
      status: invalid ? "invalid" : ambiguous ? "ambiguous" : "candidate",
      confidence: invalid || ambiguous ? "ambiguous" : selected.item.generated ? "generated_candidate" : "explicit",
      value: invalid ? `[invalid ${field === "phone" ? "phone" : "email"} candidate]` : compact(result.value, 320),
      ambiguous,
    });
    if (selected.item.generated) state.reasonCodes.add("GENERATED_EVIDENCE_ONLY");
  }
  if (!fields.customerName && !fields.phone && !fields.email) return { customerName: null, phone: null, email: null };
  return fields;
}

function addressFromText(text) {
  const marker = text.match(/\b(?:my\s+address\s+is|address\s+is|address\s*[:=-]|i\s+live\s+at|send\s+(?:it\s+)?to|deliver\s+to)\s+(.+)/i);
  const postcodeMatch = text.match(UK_POSTCODE_PATTERN) || text.match(NUMERIC_POSTCODE_PATTERN);
  if (!marker && !postcodeMatch) return null;
  let raw = compact(marker ? marker[1] : postcodeMatch[0], 320);
  raw = raw.replace(/\s+(?:and\s+)?my\s+(?:name|phone|email)\b.*$/i, "").replace(/[.!?]+$/, "").trim();
  if (/\b(?:other|another|different)\s+address\b/i.test(raw) && !postcodeMatch) return null;
  const postcode = (raw.match(UK_POSTCODE_PATTERN) || raw.match(NUMERIC_POSTCODE_PATTERN))?.[0]?.replace(/\s+/g, " ").toUpperCase() || null;
  const withoutPostcode = postcode ? compact(raw.replace(new RegExp(postcode.replace(/\s+/g, "\\s*"), "i"), "").replace(/[,;]+/g, ",")) : raw;
  const segments = withoutPostcode.split(",").map((value) => compact(value)).filter(Boolean);
  const value = {};
  if (segments[0]) value.line1 = segments[0];
  if (segments.length > 2) value.line2 = segments.slice(1, -1).join(", ");
  if (segments.length > 1) value.city = segments[segments.length - 1];
  if (postcode) value.postcode = postcode;
  if (!Object.keys(value).length) return null;
  return value;
}

function addressCandidate(items, state) {
  const evidence = candidateEvidence(items).filter((item) => item.kind !== "image_description");
  const parsedAll = evidence.map((item) => ({ item, value: addressFromText(item.content) })).filter((entry) => entry.value);
  const minimum = parsedAll.length ? Math.min(...parsedAll.map((entry) => precedence(entry.item))) : 0;
  const parsed = parsedAll.filter((entry) => precedence(entry.item) === minimum);
  if (parsedAll.some((entry) => !entry.item.generated) && parsedAll.some((entry) => entry.item.generated)) state.reasonCodes.add("GENERATED_CONFLICT_IGNORED");
  if (!parsed.length) return null;
  const distinct = uniqueBy(parsed, (entry) => JSON.stringify(entry.value));
  const ambiguous = distinct.length > 1 || parsed.some((entry) => /\b(?:other|another|different)\s+address\b/i.test(entry.item.content));
  if (ambiguous) {
    state.ambiguousFields.add("address");
    state.reasonCodes.add("MULTIPLE_ADDRESSES");
  }
  const selected = parsed[0];
  if (!selected.value.line1) state.reasonCodes.add("ADDRESS_INCOMPLETE");
  state.reasonCodes.add("ADDRESS_CANDIDATE_ONLY");
  if (selected.item.generated) state.reasonCodes.add("GENERATED_EVIDENCE_ONLY");
  return createEnvelope({
    item: selected.item,
    items: parsed.map((entry) => entry.item),
    status: ambiguous ? "ambiguous" : "candidate",
    confidence: ambiguous ? "ambiguous" : selected.item.generated ? "generated_candidate" : "explicit",
    value: selected.value,
    ambiguous,
  });
}

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date : null;
}

function dateString(date) {
  return date ? date.toISOString().slice(0, 10) : null;
}

function parseDate(text, evaluationDate) {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return { value: dateString(validDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))), invalid: true };
  const base = new Date(`${evaluationDate}T00:00:00.000Z`);
  if (!Number.isFinite(base.getTime())) return { value: null, invalid: true };
  if (/\b(?:today)\b/i.test(text)) return { value: dateString(base), invalid: false };
  if (/\b(?:tomorrow|next\s+day)\b/i.test(text)) return { value: dateString(new Date(base.getTime() + 86_400_000)), invalid: false };
  const monthMatch = text.match(/\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(\d{4}))?\b/i)
    || text.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/i);
  if (monthMatch) {
    const monthName = Number.isNaN(Number(monthMatch[1])) ? monthMatch[1] : monthMatch[2];
    const day = Number.isNaN(Number(monthMatch[1])) ? Number(monthMatch[2]) : Number(monthMatch[1]);
    const year = Number(monthMatch[3] || monthMatch[4] || base.getUTCFullYear());
    const month = MONTHS.get(monthName.toLocaleLowerCase("en-GB"));
    return { value: dateString(validDate(year, month, day)), invalid: true };
  }
  const weekday = text.match(/\b(next\s+)?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i);
  if (weekday) {
    const target = WEEKDAYS.get(weekday[2].toLocaleLowerCase("en-GB"));
    const current = base.getUTCDay();
    let delta = (target - current + 7) % 7;
    if (weekday[1] || delta === 0) delta = delta === 0 ? 7 : delta;
    return { value: dateString(new Date(base.getTime() + delta * 86_400_000)), invalid: false };
  }
  return { value: null, invalid: false };
}

function scheduleFromText(text, evaluationDate) {
  const alternative = /\b(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b[^.!?]{0,24}\b(?:or|and|\/)\b[^.!?]{0,24}\b(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i.test(text);
  const vague = /\b(?:next week|sometime soon|later this week|whenever)\b/i.test(text);
  const dateResult = parseDate(text, evaluationDate);
  const windowMatch = text.match(/\b(?:morning|afternoon|evening|early morning|late afternoon|late evening)\b|\bafter\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i);
  const requestedWindow = windowMatch ? compact(windowMatch[0]) : vague ? compact(text.match(/\bnext week\b/i)?.[0] || "next week") : dateResult.invalid ? "invalid date candidate" : null;
  if (!dateResult.value && !requestedWindow && !dateResult.invalid) return null;
  return {
    value: { requestedDate: dateResult.value, requestedWindow },
    ambiguous: alternative || vague,
    invalid: dateResult.invalid && !dateResult.value,
  };
}

function scheduleCandidate(items, state, evaluationDate) {
  const evidence = candidateEvidence(items).filter((item) => item.kind !== "image_description");
  const parsedAll = evidence.map((item) => ({ item, result: scheduleFromText(item.content, evaluationDate) })).filter((entry) => entry.result);
  const minimum = parsedAll.length ? Math.min(...parsedAll.map((entry) => precedence(entry.item))) : 0;
  const parsed = parsedAll.filter((entry) => precedence(entry.item) === minimum);
  if (parsedAll.some((entry) => !entry.item.generated) && parsedAll.some((entry) => entry.item.generated)) state.reasonCodes.add("GENERATED_CONFLICT_IGNORED");
  if (!parsed.length) return null;
  const distinct = uniqueBy(parsed, (entry) => JSON.stringify(entry.result.value));
  const ambiguous = parsed.some((entry) => entry.result.ambiguous) || distinct.length > 1;
  const invalid = parsed.some((entry) => entry.result.invalid);
  if (ambiguous) {
    state.ambiguousFields.add("requested_date");
    state.ambiguousFields.add("requested_window");
    state.reasonCodes.add("SCHEDULE_AMBIGUOUS");
  }
  if (invalid) state.reasonCodes.add("INVALID_DATE_CANDIDATE");
  if (!parsed[0].result.value.requestedDate || !parsed[0].result.value.requestedWindow) state.reasonCodes.add("SCHEDULE_PREFERENCE_ONLY");
  const selected = parsed[0];
  return createEnvelope({
    item: selected.item,
    items: parsed.map((entry) => entry.item),
    status: invalid ? "invalid" : ambiguous ? "ambiguous" : "candidate",
    confidence: invalid || ambiguous ? "ambiguous" : selected.item.generated ? "generated_candidate" : "explicit",
    value: selected.result.value,
    ambiguous,
  });
}

function fieldFromCorrection(text) {
  const fields = [];
  if (/\b(?:device|model|iphone|ipad|samsung|galaxy|pixel|oneplus|xiaomi|redmi|huawei|oppo|nokia|motorola|sony)\b/i.test(text)) fields.push("device");
  if (/\b(?:screen|display|battery|charge|charging|camera|speaker|port|water|repair\s+issue|issues?|problem)\b/i.test(text)) fields.push("issues");
  if (PHONE_MARKER_PATTERN.test(text)) fields.push("phone");
  if (/\bemail\b/i.test(text)) fields.push("email");
  if (/\b(?:address|street|road|live at|deliver|send)\b/i.test(text)) fields.push("address");
  if (/\b(?:postcode|post\s*code|zip)\b/i.test(text)) fields.push("postcode");
  if (/\b(?:appointment|date|schedule|tomorrow|today|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i.test(text)) fields.push("requested_date");
  if (/\b(?:time|window|slot|morning|afternoon|evening|after\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i.test(text)) fields.push("requested_window");
  return unique(fields);
}

function correctionPayload(text) {
  const transition = text.match(/\b(?:change|replace|switch|update|correct)\b[\s\S]*?\bto\s+(.+?)[.!?]?$/i);
  if (transition) return compact(transition[1]);
  const direct = text.match(/\b(?:use|change(?:\s+it)?\s+to|update(?:\s+it)?\s+to)\s+(.+?)(?:\s+instead)?[.!?]?$/i);
  if (direct) return compact(direct[1]);
  const actually = text.match(/\bactually\b\s*(?:it(?:['’]s|\s+is)|use)?\s*(.+?)(?:\s+not\s+.+)?[.!?]?$/i);
  if (actually) return compact(actually[1]);
  const meant = text.match(/\b(?:i\s+meant|it(?:['’]s|\s+is))\s+(.+?)(?:\s*,?\s*not\s+.+)?[.!?]?$/i);
  if (meant) return compact(meant[1]);
  const isActually = text.match(/\b(?:my\s+(?:number|phone|email|address|postcode)|postcode|email)\s+is\s+actually\s+(.+?)[.!?]?$/i);
  if (isActually) return compact(isActually[1]);
  const add = text.match(/\badd\s+(?:the\s+)?(.+?)[.!?]?$/i);
  if (add) return compact(add[1]);
  return null;
}

function correctionValue(field, payload, evaluationDate) {
  if (!payload) return null;
  if (field === "address" && /\b(?:other|another|different)\s+address\b/i.test(payload) && !UK_POSTCODE_PATTERN.test(payload) && !NUMERIC_POSTCODE_PATTERN.test(payload)) return null;
  if (field === "device") {
    const match = findDeviceMatches(payload)[0];
    return match ? { query: match } : null;
  }
  if (field === "issues") {
    const label = issueMatches(payload)[0];
    return label ? { label } : null;
  }
  if (field === "phone") {
    const value = normalizePhone(payload);
    return value ? { text: value } : null;
  }
  if (field === "email") {
    const value = payload.match(EMAIL_PATTERN)?.[0] || null;
    return value ? { text: value } : null;
  }
  if (field === "address") return addressFromText(`address is ${payload}`) || { line1: compact(payload) };
  if (field === "postcode") {
    const value = payload.match(UK_POSTCODE_PATTERN)?.[0] || payload.match(NUMERIC_POSTCODE_PATTERN)?.[0];
    return value ? { postcode: value.toUpperCase() } : null;
  }
  if (field === "requested_date") {
    const parsed = parseDate(payload, evaluationDate);
    return parsed.value ? { requestedDate: parsed.value } : null;
  }
  if (field === "requested_window") {
    const match = payload.match(/\b(?:morning|afternoon|evening|early morning|late afternoon|late evening)\b|\bafter\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i);
    return match ? { requestedWindow: compact(match[0]) } : null;
  }
  return null;
}

function parseCorrections(items, state, evaluationDate) {
  const corrections = [];
  for (const item of items) {
    if (item.generated || !item.valid || !item.content || !EXPLICIT_PARTS.has(item.kind)) continue;
    const text = item.content;
    const signal = /\b(?:actually|wrong|change|update|correct|i\s+meant|instead|not\s+the|that's\s+not|that\s+isn't|remove|delete|drop|clear|add|also|other\s+address)\b/i.test(text);
    if (!signal) continue;
    const fields = fieldFromCorrection(text);
    if (fields.length === 1 && fields[0] === "address" && /\b(?:other|another|different)\s+address\b/i.test(text) && !/\b(?:send|deliver)\b/i.test(text)) continue;
    state.reasonCodes.add("CORRECTION_DETECTED");
    if (fields.length !== 1) {
      state.reasonCodes.add("CORRECTION_TARGET_AMBIGUOUS");
      if (fields.length) for (const field of fields) state.ambiguousFields.add(field);
      continue;
    }
    const field = fields[0];
    const clear = /\b(?:that's|that is|it['’]s|it is)\s+not\s+my\s+(?:address|phone|email|postcode)\b|\b(?:remove|delete|drop|clear)\s+(?:(?:my|the)\s+)?(?:previous\s+)?(?:email|phone|address|postcode|schedule|appointment|date|time|window)\b/i.test(text);
    const remove = /\b(?:remove|delete|drop)\b/i.test(text) && field === "issues";
    const operation = clear ? "clear" : remove ? "remove" : /\b(?:add|also|another)\b/i.test(text) && field === "issues" ? "add" : "replace";
    const payload = correctionPayload(text);
    const newCandidate = clear ? null : correctionValue(field, payload || text, evaluationDate);
    if (!clear && !newCandidate) {
      state.reasonCodes.add("CORRECTION_TARGET_AMBIGUOUS");
      state.ambiguousFields.add(field);
      continue;
    }
    corrections.push({
      field,
      operation,
      newCandidate,
      targetEvidence: "current_workflow_field",
      sourceParts: [item.sourcePartId],
      confidence: "explicit",
      source: "customer_explicit",
    });
  }
  return uniqueBy(corrections, (item) => `${item.field}:${item.operation}:${JSON.stringify(item.newCandidate)}`).slice(0, 8);
}

function candidateTextForCorrection(item) {
  const text = item.content;
  const payload = correctionPayload(text);
  if (payload) return { ...item, content: payload };
  if (/\b(?:not|isn't|is not)\b/i.test(text)) {
    const after = text.match(/\b(?:it['’]s|it is|use)\s+(.+)/i);
    if (after) return { ...item, content: compact(after[1]) };
    const before = text.split(/\bnot\b/i)[0];
    if (before.trim()) return { ...item, content: compact(before) };
  }
  return { ...item, content: undefined };
}

function sourceReason(item) {
  if (!item.valid && item.generated) return "GENERATED_MEDIA_UNUSABLE";
  if (!item.valid) return "UNRESOLVED_CONTENT";
  if (!item.content && item.kind === "document_metadata") return "UNSUPPORTED_MEDIA";
  if (item.content && INJECTION_PATTERN.test(item.content)) return "PROMPT_INJECTION_CONTENT";
  if (item.content) return null;
  return "UNRESOLVED_CONTENT";
}

function stableFingerprint(input) {
  const canonicalInput = JSON.stringify({
    normalizedTurnId: input.normalizedTurnId,
    conversationId: input.conversationId,
    parts: input.parts.map((part) => ({ sourcePartId: part.sourcePartId, kind: part.kind, generated: part.generated, valid: part.valid, order: part.order ?? null })),
    expectedFields: input.expectedFields || null,
    evaluationDate: input.evaluationDate || null,
    extractionVersion: STRUCTURED_EXTRACTION_VERSION,
    policyVersion: STRUCTURED_EXTRACTION_POLICY_VERSION,
    providerVersion: STRUCTURED_EXTRACTION_PROVIDER_VERSION,
  });
  return createHash("sha256").update(canonicalInput).digest("hex");
}

function normalizeInput(input, options) {
  if (input && typeof input === "object" && typeof input.normalizedTurnId === "string") {
    try {
      return validateStructuredBookingExtractionInput(input);
    } catch (error) {
      throw new StructuredExtractionError("STRUCTURED_EXTRACTION_INPUT_INVALID", "The extraction input is invalid.", { cause: error });
    }
  }
  return projectNormalizedTurnForExtraction(input, options);
}

export function extractStructuredBooking(input, options = {}) {
  const parsedInput = normalizeInput(input, options);
  const state = {
    reasonCodes: new Set(),
    ambiguousFields: new Set(),
  };
  const items = parsedInput.parts.map((part) => ({ ...part, content: compact(part.content), priority: precedence(part) }));
  const usable = items.filter((item) => {
    const reason = sourceReason(item);
    if (reason) state.reasonCodes.add(reason);
    if (item.content && INJECTION_PATTERN.test(item.content)) return false;
    return Boolean(item.valid && item.content && item.kind !== "document_metadata");
  });
  const corrections = parseCorrections(items, state, parsedInput.evaluationDate);
  const candidateItems = usable.map((item) => {
    const hasCorrection = corrections.some((correction) => correction.sourceParts.includes(item.sourcePartId));
    return hasCorrection ? candidateTextForCorrection(item) : item;
  }).filter((item) => item.content);
  const candidates = {
    device: deviceCandidate(candidateItems, state),
    issues: issueCandidate(candidateItems, state),
    contact: parseContact(candidateItems, state),
    address: addressCandidate(candidateItems, state),
    schedule: scheduleCandidate(candidateItems, state, parsedInput.evaluationDate),
  };
  const reasonCodes = STRUCTURED_EXTRACTION_REASON_CODES.filter((code) => state.reasonCodes.has(code));
  const provenance = parsedInput.parts.map((item) => {
    const reasonCode = sourceReason(item);
    return {
      sourcePartId: item.sourcePartId,
      trust: item.valid && item.content ? trustFor(item) : "unsupported",
      generated: item.generated,
      precedence: precedence(item),
      accepted: Boolean(item.valid && item.content && !INJECTION_PATTERN.test(item.content)),
      reasonCode: reasonCode || null,
    };
  });
  const result = {
    extractionVersion: STRUCTURED_EXTRACTION_VERSION,
    policyVersion: STRUCTURED_EXTRACTION_POLICY_VERSION,
    sourceTurnId: parsedInput.normalizedTurnId,
    extractionFingerprint: stableFingerprint(parsedInput),
    candidates,
    corrections,
    ambiguousFields: unique([...state.ambiguousFields]).filter((field) => FIELD_SET.has(field)),
    unresolvedFragments: reasonCodes,
    reasonCodes,
    requiresClarification: state.ambiguousFields.size > 0 || reasonCodes.some((code) => ["INVALID_PHONE_CANDIDATE", "INVALID_EMAIL_CANDIDATE", "INVALID_DATE_CANDIDATE", "PROMPT_INJECTION_CONTENT"].includes(code)),
    provenance,
  };
  try {
    return validateStructuredBookingExtractionResult(result);
  } catch (error) {
    throw new StructuredExtractionError("STRUCTURED_EXTRACTION_FAILED", "The structured extraction result is invalid.", { cause: error });
  }
}

export const extractStructuredBookingFields = extractStructuredBooking;
export const extractStructuredTurn = extractStructuredBooking;
