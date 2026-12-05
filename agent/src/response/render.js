import {
  customerResponseSafeVariablesSchema,
  validateCustomerResponseTemplateDeclaration,
} from "../../../shared/contracts/customerResponse.js";
import { CustomerResponseError } from "./errors.js";

// These ranges intentionally remove non-printing and formatting controls from customer text.
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const DIRECTION_CONTROL_PATTERN = /[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u206A-\u206F\uFFF9-\uFFFB]/g;
const HTML_PATTERN = /<\/?[a-z!/][^>]*>/i;
const UNSAFE_SCHEME_PATTERN = /(?:javascript|data|vbscript):/i;
const URL_PATTERN = /(?:https?|ftp):\/\//i;
const PLACEHOLDER_PATTERN = /{{([a-z][a-zA-Z0-9]*)}}/g;

function safeString(value, field) {
  if (typeof value !== "string") throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", `The ${field} response variable is invalid.`, { category: "validation" });
  const normalized = value.normalize("NFKC").replace(CONTROL_CHARACTER_PATTERN, "").replace(DIRECTION_CONTROL_PATTERN, "");
  if (!normalized.trim()) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_MISSING", `The ${field} response variable is missing.`, { category: "validation" });
  if (HTML_PATTERN.test(normalized) || UNSAFE_SCHEME_PATTERN.test(normalized) || URL_PATTERN.test(normalized)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_CONTENT_UNSAFE", "The response content contains unsupported markup or a link.", { category: "validation" });
  }
  if (/^\s*[[{]/.test(normalized)) throw new CustomerResponseError("CUSTOMER_RESPONSE_CONTENT_UNSAFE", "Raw structured data cannot be rendered to a customer.", { category: "validation" });
  return normalized.trim();
}

function lineCount(value) {
  return value.split("\n").length;
}

export function sanitizeCustomerResponseText(value, { maxChars = 4_096, maxLines = 24 } = {}) {
  const normalized = safeString(value, "text").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  if (normalized.length > maxChars) throw new CustomerResponseError("CUSTOMER_RESPONSE_CONTENT_TOO_LARGE", "The response is too long.", { category: "validation" });
  if (lineCount(normalized) > maxLines) throw new CustomerResponseError("CUSTOMER_RESPONSE_CONTENT_TOO_LARGE", "The response contains too many lines.", { category: "validation" });
  return normalized;
}

export function renderCustomerResponseTemplate(template, variables = {}, config = {}) {
  if (!template || typeof template !== "object") throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_NOT_FOUND", "The approved response template is not available.", { category: "validation" });
  let declaration;
  try {
    declaration = validateCustomerResponseTemplateDeclaration(template);
  } catch (error) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_INVALID", "The approved response template is invalid.", { category: "validation", cause: error });
  }
  const parsedVariables = customerResponseSafeVariablesSchema.safeParse(variables);
  if (!parsedVariables.success) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "Response variables are invalid.", { category: "validation", cause: parsedVariables.error });
  const allowed = new Set(declaration.allowedVariables);
  const supplied = Object.keys(parsedVariables.data).filter((key) => parsedVariables.data[key] !== undefined);
  if (supplied.some((key) => !allowed.has(key)) || supplied.length !== allowed.size) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "Response variables do not match the approved template.", { category: "validation" });
  }
  let text = declaration.text.replace(PLACEHOLDER_PATTERN, (_, name) => safeString(parsedVariables.data[name], name));
  text = sanitizeCustomerResponseText(text, {
    maxChars: Math.min(Number(config.maxTextChars || 4_096), declaration.maxChars),
    maxLines: Math.min(Number(config.maxLines || 24), declaration.maxLines),
  });
  return Object.freeze({
    text,
    renderedLength: text.length,
    choices: undefined,
    interactiveCapability: declaration.interactiveCapability,
  });
}

export function countCustomerResponseLines(value) {
  return lineCount(String(value || ""));
}
