import { renderConversationReply } from "../../../shared/contracts/conversationReply.js";
import { parseKnowledgeContent } from "../../../shared/contracts/knowledge.js";
import { customerResponseSafeVariablesSchema } from "../../../shared/contracts/customerResponse.js";
import { CustomerResponseError } from "./errors.js";
import { sanitizeCustomerResponseText } from "./render.js";

const SERVICE_LABELS = Object.freeze({
  en: Object.freeze({ pickup: "pickup", technician: "technician visit", dropoff: "drop-off", post: "post" }),
  tr: Object.freeze({ pickup: "teslim alma", technician: "teknisyen ziyareti", dropoff: "teslim etme", post: "posta" }),
});

const STATUS_LABELS = Object.freeze({
  en: Object.freeze({
    submitted: "submitted",
    confirmed: "confirmed",
    assigned: "assigned",
    collected: "collected",
    diagnosing: "diagnosis in progress",
    awaiting_parts: "awaiting parts",
    repairing: "repair in progress",
    quality_check: "quality check",
    ready: "ready",
    out_for_delivery: "out for delivery",
    completed: "completed",
    cancelled: "cancelled",
  }),
  tr: Object.freeze({
    submitted: "alındı",
    confirmed: "onaylandı",
    assigned: "atanmış",
    collected: "teslim alındı",
    diagnosing: "inceleme sürüyor",
    awaiting_parts: "parça bekleniyor",
    repairing: "onarım sürüyor",
    quality_check: "kalite kontrolü",
    ready: "hazır",
    out_for_delivery: "teslimata çıktı",
    completed: "tamamlandı",
    cancelled: "iptal edildi",
  }),
});

function cleanValue(value, field, max = 320) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", `The ${field} response variable is invalid.`, { category: "validation" });
  }
  return value.normalize("NFKC").trim();
}

function listLabels(items, { fallback, max = 8 } = {}) {
  const values = (Array.isArray(items) ? items : []).slice(0, max).map((item) => cleanValue(item, "candidate label", 200));
  if (!values.length) return fallback;
  return values.map((value, index) => `${index + 1}. ${value}`).join("\n");
}

function formatAmount(value, locale) {
  if (!Number.isFinite(value) || value < 0) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "The estimate amount is invalid.", { category: "validation" });
  return Number(value).toLocaleString(locale === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatEstimate(estimate, locale) {
  if (!estimate || typeof estimate !== "object") throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_MISSING", "The authoritative estimate is missing.", { category: "validation" });
  const currency = cleanValue(estimate.currency, "currency", 3);
  if (!/^[A-Z]{3}$/.test(currency)) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "The estimate currency is invalid.", { category: "validation" });
  const label = locale === "tr" ? "Tahmini aralık" : "Estimated range";
  const time = estimate.timeEstimate ? ` ${locale === "tr" ? "Tahmini süre" : "Estimated time"}: ${cleanValue(estimate.timeEstimate, "timeEstimate", 160)}.` : "";
  return `${label}: ${currency} ${formatAmount(estimate.minPrice, locale)}-${formatAmount(estimate.maxPrice, locale)}.${time}`;
}

function formatReview(review, locale) {
  if (!review || typeof review !== "object") throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_MISSING", "The booking review is missing.", { category: "validation" });
  const issueNames = review.issues.map((issue) => cleanValue(issue.displayName, "issue display name", 200));
  const parts = [
    `${locale === "tr" ? "Cihaz" : "Device"}: ${cleanValue(review.device.displayName, "device display name")}`,
    `${locale === "tr" ? "Sorun" : "Issues"}: ${issueNames.join(", ")}`,
    `${locale === "tr" ? "Hizmet" : "Service"}: ${SERVICE_LABELS[locale][review.serviceMode]}`,
    `${locale === "tr" ? "Tahmin" : "Estimate"}: ${formatEstimate(review.estimate, locale)}`,
    `${locale === "tr" ? "İsim" : "Name"}: ${cleanValue(review.customerName, "customer name", 200)}`,
    `${locale === "tr" ? "Telefon" : "Phone"}: ${cleanValue(review.maskedPhone, "masked phone", 32)}`,
  ];
  if (review.requestedDate || review.requestedWindow) {
    parts.push(`${locale === "tr" ? "Tercih" : "Preference"}: ${cleanValue([review.requestedDate, review.requestedWindow].filter(Boolean).join(" "), "schedule preference", 120)}`);
  }
  return parts.join("\n");
}

function formatContentValue(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function selectedKnowledgeText(content, fields) {
  const lines = [];
  for (const field of fields) {
    if (field === "policy_items" && Array.isArray(content.items)) {
      for (const item of content.items.slice(0, 8)) {
        const label = formatContentValue(item.label);
        const value = Array.isArray(item.value) ? item.value.map(formatContentValue).join(", ") : formatContentValue(item.value);
        if (label && value) lines.push(`${label}: ${value}`);
      }
      continue;
    }
    const value = content[field];
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 8)) {
        const text = formatContentValue(item);
        if (text) lines.push(text);
      }
    } else {
      const text = formatContentValue(value);
      if (text) lines.push(text);
    }
  }
  return lines.join("\n");
}

async function approvedGuidanceText(directive, locale, resolver, config) {
  const plan = directive.guidancePlan;
  if (!plan || !plan.steps.length) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_MISSING", "Approved guidance content is missing.", { category: "dependency" });
  if (typeof resolver !== "function") throw new CustomerResponseError("CUSTOMER_RESPONSE_APPROVED_CONTENT_REQUIRED", "Approved guidance content must come from the Knowledge Gateway boundary.", { category: "dependency" });
  const renderedSteps = [];
  for (const step of plan.steps.slice(0, config.maxGuidanceSteps)) {
    const resolved = await resolver({ reference: step.source, locale, contentFields: step.contentFields });
    const content = resolved?.content || resolved?.guidance?.content;
    const reference = resolved?.reference || resolved?.guidance || step.source;
    if (!content || reference.knowledgeKey !== step.source.knowledgeKey || reference.locale !== step.source.locale || Number(reference.versionNumber) !== Number(step.source.versionNumber)) {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_APPROVED_CONTENT_INVALID", "Approved guidance content did not match the workflow source.", { category: "dependency" });
    }
    const parsed = parseKnowledgeContent(content, step.source.category === "structured_policy" ? "structured_policy" : "approved_guidance");
    if (!parsed.success) throw new CustomerResponseError("CUSTOMER_RESPONSE_APPROVED_CONTENT_INVALID", "Approved guidance content is invalid.", { category: "dependency", cause: parsed.error });
    const text = selectedKnowledgeText(parsed.data, step.contentFields);
    if (!text) throw new CustomerResponseError("CUSTOMER_RESPONSE_APPROVED_CONTENT_MISSING", "Approved guidance content is empty.", { category: "dependency" });
    renderedSteps.push(text);
  }
  return sanitizeCustomerResponseText(renderedSteps.join("\n"), { maxChars: 3_600, maxLines: 16 });
}

function statusLastUpdated(value, locale) {
  if (!value) return locale === "tr" ? "mevcut değil" : "not available";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "The status timestamp is invalid.", { category: "validation" });
  return date.toISOString();
}

export async function projectCustomerResponseVariables({ workflowType, directive, locale, template, approvedGuidanceResolver, config }) {
  const variables = {};
  if (workflowType === "conversation") {
    variables.dialogueText=renderConversationReply(directive);
  } else if (workflowType === "booking") {
    if (directive.action === "ASK_DEVICE_DISAMBIGUATION") {
      variables.candidateLabels = listLabels(directive.deviceCandidates?.map((candidate) => candidate.displayName), { fallback: "1. Please describe the device.", max: config.maxChoices });
    } else if (directive.action === "ASK_ISSUE") {
      variables.candidateLabels = directive.issueOptions?.length
        ? `\n${listLabels(directive.issueOptions.map((issue) => issue.displayName), { fallback: "Please describe the issue.", max: config.maxChoices })}`
        : " Please describe the issue in your own words.";
    } else if (["SHOW_BOOKING_REVIEW", "ASK_CONFIRMATION"].includes(directive.action)) {
      variables.reviewSummary = formatReview(directive.review, locale);
    } else if (["BOOKING_CREATED", "BOOKING_ALREADY_CREATED"].includes(directive.action)) {
      if (!directive.booking || directive.status !== "completed") throw new CustomerResponseError("CUSTOMER_RESPONSE_BOOKING_NOT_COMPLETE", "A booking confirmation requires an authoritative completed booking.", { category: "authorization" });
      variables.bookingReference = cleanValue(directive.booking.reference, "booking reference", 32);
      variables.estimateDisplay = formatEstimate(directive.booking.estimate, locale);
    }
  } else if (workflowType === "status") {
    if (directive.action === "SHOW_PUBLIC_STATUS") {
      if (!directive.result?.found || !directive.result.publicStatus) throw new CustomerResponseError("CUSTOMER_RESPONSE_STATUS_PROJECTION_INVALID", "A public status response requires a found safe projection.", { category: "authorization" });
      variables.publicStatusLabel = STATUS_LABELS[locale][directive.result.publicStatus];
      variables.lastUpdatedDisplay = statusLastUpdated(directive.result.lastUpdatedAt, locale);
    }
  } else if (["SHOW_APPROVED_GUIDANCE", "SHOW_APPROVED_SAFETY_WARNING"].includes(directive.action)) {
    const content = await approvedGuidanceText(directive, locale, approvedGuidanceResolver, config);
    variables[directive.action === "SHOW_APPROVED_SAFETY_WARNING" ? "approvedSafetyText" : "approvedGuidanceText"] = content;
  }
  const parsed = customerResponseSafeVariablesSchema.safeParse(variables);
  if (!parsed.success) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "Projected response variables are invalid.", { category: "validation", cause: parsed.error });
  const allowed = new Set(template.allowedVariables);
  if (Object.keys(parsed.data).some((key) => !allowed.has(key))) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_VARIABLE_INVALID", "Projected variables are not allowed by the template.", { category: "validation" });
  return parsed.data;
}

export { formatEstimate, formatReview, listLabels, SERVICE_LABELS, STATUS_LABELS };
