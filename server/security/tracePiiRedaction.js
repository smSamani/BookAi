import { redactSensitiveText } from "./redaction.js";

export const TRACE_REDACTION_POLICY_VERSION = "trace-redaction-policy-v1";

export const TRACE_REDACTION_LIMITS = Object.freeze({
  maxDepth: 8,
  maxVisitedNodes: 512,
  maxEntriesPerContainer: 128,
  maxStringLength: 8_192,
  maxOutputBytes: 64 * 1024,
});

export const TRACE_REDACTION_POLICY = Object.freeze({
  version: TRACE_REDACTION_POLICY_VERSION,
  categories: Object.freeze([
    "phone",
    "email",
    "address",
    "postcode",
    "tracking_reference",
    "customer_name",
    "payment_data",
    "secret",
  ]),
  placeholderMode: "trace_local_ordinal",
  inputsAndOutputs: "non_exportable",
  limits: TRACE_REDACTION_LIMITS,
});

const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const SENSITIVE_KEY_CATEGORIES = new Map([
  ["phone", "phone"],
  ["phonenumber", "phone"],
  ["mobile", "phone"],
  ["mobilephone", "phone"],
  ["telephone", "phone"],
  ["tel", "phone"],
  ["maskedphone", "phone"],
  ["email", "email"],
  ["emailaddress", "email"],
  ["trackingreference", "tracking_reference"],
  ["trackingcode", "tracking_reference"],
  ["bookingreference", "tracking_reference"],
  ["publicreference", "tracking_reference"],
  ["repairreference", "tracking_reference"],
  ["address", "address"],
  ["addressline1", "address"],
  ["addressline2", "address"],
  ["street", "address"],
  ["streetaddress", "address"],
  ["deliveryaddress", "address"],
  ["serviceaddress", "address"],
  ["postcode", "postcode"],
  ["postalcode", "postcode"],
  ["zipcode", "postcode"],
  ["zip", "postcode"],
  ["customername", "customer_name"],
  ["fullname", "customer_name"],
  ["firstname", "customer_name"],
  ["lastname", "customer_name"],
  ["contactname", "customer_name"],
  ["cardholdername", "payment_data"],
  ["cardnumber", "payment_data"],
  ["creditcard", "payment_data"],
  ["pan", "payment_data"],
  ["card", "payment_data"],
  ["cvv", "payment_data"],
  ["cvc", "payment_data"],
  ["securitycode", "payment_data"],
  ["expirydate", "payment_data"],
  ["expirationdate", "payment_data"],
  ["paymenttoken", "payment_data"],
  ["paymentmethod", "payment_data"],
  ["paymentdata", "payment_data"],
  ["payment", "payment_data"],
  ["apikey", "secret"],
  ["accesskey", "secret"],
  ["accesstoken", "secret"],
  ["refreshtoken", "secret"],
  ["token", "secret"],
  ["authorization", "secret"],
  ["password", "secret"],
  ["passwd", "secret"],
  ["secret", "secret"],
  ["privkey", "secret"],
  ["privatekey", "secret"],
  ["clientsecret", "secret"],
  ["databaseurl", "secret"],
  ["connectionstring", "secret"],
  ["cookie", "secret"],
  ["session", "secret"],
  ["credential", "secret"],
  ["webhooksecret", "secret"],
  ["encryptionkey", "secret"],
  ["bottoken", "secret"],
]);

const NON_EXPORTABLE_KEYS = new Set([
  "input",
  "inputs",
  "output",
  "outputs",
  "prompt",
  "prompts",
  "message",
  "messages",
  "customermessage",
  "conversation",
  "conversationtext",
  "graphstate",
  "state",
  "toolinput",
  "toolinputs",
  "tooloutput",
  "tooloutputs",
  "modelinput",
  "modelinputs",
  "modeloutput",
  "modeloutputs",
  "completion",
  "question",
  "answer",
  "chainofthought",
  "privatereasoning",
  "raw",
  "rawpayload",
]);

const EMAIL_PATTERN = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+/giu;
const TRACKING_REFERENCE_PATTERN = /\bATA-\d{8}-[A-Z0-9]{6}\b/giu;
const UK_POSTCODE_PATTERN = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/giu;
const PHONE_CANDIDATE_PATTERN = /(?<![A-Za-z0-9])(?:\+|00)?\d[\d () .-]{5,20}\d(?![A-Za-z0-9])/gu;
const CARD_CANDIDATE_PATTERN = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/gu;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu;
const STREET_ADDRESS_PATTERN = /\b\d{1,5}\s+[A-Za-zÀ-ÖØ-öø-ÿ0-9.'-]{2,}\s+(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|close|court|way|sokak|cadde|mahallesi)\b/giu;
const SECRET_TEXT_PATTERNS = [
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|webhook[_-]?secret|password|passwd)\s*[:=]\s*["']?[^\s,"']+/giu,
  /\b(?:sk|pk|rk|ghp|github_pat|xox[bap]|AIza)[A-Za-z0-9_-]{10,}\b/gu,
];

const PLACEHOLDER_BY_CATEGORY = Object.freeze({
  payment_data: "[PAYMENT_DATA]",
  secret: "[SECRET]",
  address: "[ADDRESS]",
  postcode: "[POSTCODE]",
  customer_name: "[CUSTOMER_NAME]",
  phone: "[PHONE]",
  email: "[EMAIL]",
  tracking_reference: "[TRACKING_REFERENCE]",
});

const CATEGORY_LABELS = Object.freeze({
  phone: "PHONE",
  email: "EMAIL",
  address: "ADDRESS",
  postcode: "POSTCODE",
  tracking_reference: "TRACKING_REFERENCE",
  customer_name: "CUSTOMER_NAME",
});

export class TraceRedactionError extends Error {
  constructor(code, message = "Trace redaction could not establish a safe payload.") {
    super(message);
    this.name = "TraceRedactionError";
    this.code = code;
  }
}

function normalizedKey(value) {
  return String(value).replace(/[^a-z0-9]/giu, "").toLowerCase();
}

function safeReasonCode(value) {
  return /^TRACE_REDACTION_[A-Z0-9_]{2,79}$/.test(value || "") ? value : "TRACE_REDACTION_FAILED";
}

function isEmptyContainer(value) {
  return value === null || value === undefined || value === ""
    || (Array.isArray(value) && value.length === 0)
    || (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0);
}

function isLuhnValid(value) {
  let sum = 0;
  let doubleDigit = false;
  for (let index = value.length - 1; index >= 0; index -= 1) {
    let digit = Number(value[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

function createContext() {
  return {
    placeholders: new Map(),
    seen: new WeakSet(),
    visitedNodes: 0,
  };
}

function normalizedPlaceholderValue(category, value) {
  const text = String(value ?? "").normalize("NFKC").trim();
  if (category === "phone") return text.replace(/\D/gu, "");
  if (category === "email") return text.match(new RegExp(EMAIL_PATTERN.source, "iu"))?.[0]?.toLowerCase() || text.toLowerCase();
  if (category === "address" || category === "customer_name") return text.toLowerCase().replace(/\s+/gu, " ");
  if (category === "tracking_reference") return text.match(new RegExp(TRACKING_REFERENCE_PATTERN.source, "iu"))?.[0]?.toUpperCase() || text.toUpperCase();
  if (category === "postcode") return text.toUpperCase().replace(/\s+/gu, " ");
  return text.toLowerCase();
}

function placeholderFor(category, value, context) {
  if (PLACEHOLDER_BY_CATEGORY[category] && !CATEGORY_LABELS[category]) return PLACEHOLDER_BY_CATEGORY[category];
  const normalized = normalizedPlaceholderValue(category, value);
  let values = context.placeholders.get(category);
  if (!values) {
    values = new Map();
    context.placeholders.set(category, values);
  }
  if (!values.has(normalized)) values.set(normalized, values.size + 1);
  return `[${CATEGORY_LABELS[category]}_${values.get(normalized)}]`;
}

function replaceMatches(text, pattern, category, context, normalize = (value) => value) {
  return text.replace(pattern, (match) => placeholderFor(category, normalize(match), context));
}

function redactPhoneMatches(text, context) {
  return text.replace(PHONE_CANDIDATE_PATTERN, (match) => {
    const digits = match.replace(/\D/gu, "");
    if (digits.length < 7 || digits.length > 15 || !/^(?:0|00|\+)/u.test(match.trim())) return match;
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,4}$/u.test(match.trim())) return match;
    return placeholderFor("phone", digits, context);
  });
}

function redactCardMatches(text) {
  return text.replace(CARD_CANDIDATE_PATTERN, (match, offset, input) => {
    for (const uuidMatch of input.matchAll(UUID_PATTERN)) {
      if (offset >= uuidMatch.index && offset < uuidMatch.index + uuidMatch[0].length) return match;
    }
    const digits = match.replace(/[ -]/gu, "");
    return digits.length >= 13 && digits.length <= 19 && isLuhnValid(digits)
      ? PLACEHOLDER_BY_CATEGORY.payment_data
      : match;
  });
}

function redactText(value, context) {
  if (value.length > TRACE_REDACTION_LIMITS.maxStringLength) {
    throw new TraceRedactionError("TRACE_REDACTION_OVERSIZE");
  }
  let result = value.normalize("NFKC");
  result = Array.from(result, (character) => {
    const codePoint = character.codePointAt(0);
    return codePoint !== undefined && (codePoint <= 0x08 || codePoint === 0x0b || codePoint === 0x0c
      || (codePoint >= 0x0e && codePoint <= 0x1f) || codePoint === 0x7f) ? " " : character;
  }).join("");
  result = replaceMatches(result, EMAIL_PATTERN, "email", context, (match) => match.toLowerCase());
  result = replaceMatches(result, TRACKING_REFERENCE_PATTERN, "tracking_reference", context, (match) => match.toUpperCase());
  result = replaceMatches(result, STREET_ADDRESS_PATTERN, "address", context, (match) => match.toLowerCase());
  result = replaceMatches(result, UK_POSTCODE_PATTERN, "postcode", context, (match) => match.replace(/\s+/gu, " ").toUpperCase());
  result = redactCardMatches(result);
  result = redactPhoneMatches(result, context);
  result = SECRET_TEXT_PATTERNS.reduce((current, pattern) => current.replace(pattern, PLACEHOLDER_BY_CATEGORY.secret), result);
  result = redactSensitiveText(result);
  return result;
}

function safeErrorProjection(value, context) {
  const name = typeof value.name === "string" ? redactText(value.name, context) : "Error";
  const code = typeof value.code === "string" ? redactText(value.code, context).slice(0, 120) : undefined;
  return {
    name,
    ...(code ? { code } : {}),
  };
}

function hasResidualSensitiveString(value) {
  const context = createContext();
  try {
    return redactText(value, context) !== value;
  } catch {
    return true;
  }
}

function safePlaceholder(value, category) {
  if (typeof value !== "string") return false;
  const label = CATEGORY_LABELS[category];
  if (PLACEHOLDER_BY_CATEGORY[category] && !label) return value === PLACEHOLDER_BY_CATEGORY[category];
  return new RegExp(`^\\[${label}_[1-9][0-9]*\\]$`, "u").test(value);
}

function assertNoResidualPii(value, depth = 0) {
  if (depth > TRACE_REDACTION_LIMITS.maxDepth) throw new TraceRedactionError("TRACE_REDACTION_MAX_DEPTH");
  if (typeof value === "string") {
    if (hasResidualSensitiveString(value)) throw new TraceRedactionError("TRACE_REDACTION_FAILED");
    return;
  }
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoResidualPii(item, depth + 1);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizedKey(key);
    const category = SENSITIVE_KEY_CATEGORIES.get(normalized);
    if (category && child !== null && child !== undefined && !safePlaceholder(child, category)) {
      throw new TraceRedactionError("TRACE_REDACTION_FAILED");
    }
    if (NON_EXPORTABLE_KEYS.has(normalized) && !isEmptyContainer(child)) {
      throw new TraceRedactionError("TRACE_REDACTION_FAILED");
    }
    assertNoResidualPii(child, depth + 1);
  }
}

function visit(value, context, depth) {
  context.visitedNodes += 1;
  if (context.visitedNodes > TRACE_REDACTION_LIMITS.maxVisitedNodes) {
    throw new TraceRedactionError("TRACE_REDACTION_LIMIT");
  }
  if (typeof value === "string") return redactText(value, context);
  if (value === null || value === undefined || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
    return value;
  }
  if (typeof value === "bigint" || typeof value === "function" || typeof value === "symbol") {
    throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
  }
  if (depth > TRACE_REDACTION_LIMITS.maxDepth) throw new TraceRedactionError("TRACE_REDACTION_MAX_DEPTH");
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
    return value.toISOString();
  }
  if (value instanceof Error) return safeErrorProjection(value, context);
  if (context.seen.has(value)) throw new TraceRedactionError("TRACE_REDACTION_CIRCULAR");
  context.seen.add(value);
  if (Array.isArray(value)) {
    if (value.length > TRACE_REDACTION_LIMITS.maxEntriesPerContainer) throw new TraceRedactionError("TRACE_REDACTION_LIMIT");
    return value.map((item) => visit(item, context, depth + 1));
  }
  let entries;
  try {
    entries = Object.entries(value);
  } catch {
    throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
  }
  if (entries.length > TRACE_REDACTION_LIMITS.maxEntriesPerContainer) throw new TraceRedactionError("TRACE_REDACTION_LIMIT");
  const output = {};
  for (const [key, child] of entries) {
    const normalized = normalizedKey(key);
    if (RESERVED_KEYS.has(key.toLowerCase())) throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
    if (hasResidualSensitiveString(key)) throw new TraceRedactionError("TRACE_REDACTION_UNSUPPORTED");
    if (NON_EXPORTABLE_KEYS.has(normalized)) {
      if (!isEmptyContainer(child)) throw new TraceRedactionError("TRACE_REDACTION_UNEXPORTABLE_CONTENT");
      output[key] = Array.isArray(child) ? [] : child && typeof child === "object" ? {} : child;
      continue;
    }
    const category = SENSITIVE_KEY_CATEGORIES.get(normalized);
    if (category && !isEmptyContainer(child)) {
      output[key] = placeholderFor(category, typeof child === "string" ? child : normalized, context);
      continue;
    }
    output[key] = visit(child, context, depth + 1);
  }
  return output;
}

export function redactTracePayload(value) {
  const context = createContext();
  try {
    const sanitized = visit(value, context, 0);
    const serialized = JSON.stringify(sanitized);
    if (typeof serialized !== "string" || Buffer.byteLength(serialized, "utf8") > TRACE_REDACTION_LIMITS.maxOutputBytes) {
      throw new TraceRedactionError("TRACE_REDACTION_OVERSIZE");
    }
    assertNoResidualPii(sanitized);
    return Object.freeze({ ok: true, policyVersion: TRACE_REDACTION_POLICY_VERSION, value: sanitized });
  } catch (error) {
    return Object.freeze({
      ok: false,
      policyVersion: TRACE_REDACTION_POLICY_VERSION,
      reasonCode: safeReasonCode(error?.code),
    });
  }
}

export function redactTraceMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  const result = redactTracePayload(metadata);
  return result.ok && result.value && typeof result.value === "object" && !Array.isArray(result.value) ? result.value : {};
}
