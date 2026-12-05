import { conversationReplyDirectiveSchema } from "../../../shared/contracts/conversationReply.js";
import { createHash, randomUUID } from "node:crypto";
import {
  CUSTOMER_RESPONSE_FLOW_VERSION,
  CUSTOMER_LANGUAGE_POLICY_VERSION,
  customerResponseRequestSchema,
  customerResponseResultSchema,
  queueCustomerResponseCommandSchema,
  validateCustomerLanguagePolicyResult,
} from "../../../shared/contracts/customerResponse.js";
import { bookingDirectiveSchema, BOOKING_NEXT_ACTIONS } from "../../../shared/contracts/bookingConversation.js";
import { statusDirectiveSchema, STATUS_NEXT_ACTIONS } from "../../../shared/contracts/statusConversation.js";
import { repairGuidanceDirectiveSchema, REPAIR_GUIDANCE_NEXT_ACTIONS } from "../../../shared/contracts/repairGuidance.js";
import { escalationFollowUpDirectiveSchema, ESCALATION_FOLLOW_UP_RESPONSE_KEYS } from "../../../shared/contracts/escalationFollowUp.js";
import { CustomerResponseError, safeCustomerResponseError } from "./errors.js";
import { getCustomerResponseTemplate } from "./templates.js";
import { projectCustomerResponseVariables } from "./variables.js";
import { renderCustomerResponseTemplate } from "./render.js";

const ACTIONS = Object.freeze({
  booking: new Set(BOOKING_NEXT_ACTIONS),
  status: new Set(STATUS_NEXT_ACTIONS),
  repair_guidance: new Set(REPAIR_GUIDANCE_NEXT_ACTIONS),
  escalation_follow_up: new Set(ESCALATION_FOLLOW_UP_RESPONSE_KEYS),
  conversation: new Set(["CONVERSATION_REPLY"]),
});

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function digestFor(request, template, config) {
  return createHash("sha256")
    .update(stableJson({
      workflowType: request.workflowType,
      workflowId: request.workflowId,
      workflowVersion: request.workflowVersion,
      directive: request.workflowType === "escalation_follow_up" ? request.directive.responseKey : request.directive.action,
      templateKey: template.key,
      templateVersion: template.version,
      locale: request.locale,
      languagePolicyVersion: request.languagePolicyVersion || null,
      responseFlowVersion: config.flowVersion,
      ...(request.channel === "telegram" ? { channel: request.channel, conversationId: request.conversationId, normalizedTurnId: request.normalizedTurnId } : {}),
    }))
    .digest("hex");
}

function deterministicUuid(digest) {
  const hex = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-${((parseInt(digest.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0")}${digest.slice(18, 20)}-${digest.slice(20, 32)}`;
  return hex;
}

function safeDirective(request) {
  const parsed = request.workflowType === "booking"
    ? bookingDirectiveSchema.parse(request.directive)
    : request.workflowType === "status"
      ? statusDirectiveSchema.parse(request.directive)
      : request.workflowType === "repair_guidance"
        ? repairGuidanceDirectiveSchema.parse(request.directive)
        : request.workflowType === "conversation" ? conversationReplyDirectiveSchema.parse(request.directive) : escalationFollowUpDirectiveSchema.parse(request.directive);
  const responseDirective = request.workflowType === "escalation_follow_up" ? parsed.responseKey : parsed.action;
  if (!ACTIONS[request.workflowType].has(responseDirective)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_DIRECTIVE_NOT_ALLOWED", "The workflow directive is not approved for customer response.", { category: "authorization" });
  }
  const directiveWorkflowId = request.workflowType === "escalation_follow_up" ? parsed.ticketId : parsed.workflowId;
  const directiveWorkflowVersion = request.workflowType === "escalation_follow_up" ? parsed.stateVersion : parsed.version;
  if (directiveWorkflowId !== request.workflowId || parsed.conversationId !== request.conversationId || directiveWorkflowVersion !== request.workflowVersion) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_WORKFLOW_MISMATCH", "The workflow directive does not match the response request.", { category: "authorization" });
  }
  if (request.workflowType === "booking") {
    if (["SHOW_BOOKING_REVIEW", "ASK_CONFIRMATION"].includes(parsed.action) && !parsed.review) {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_REVIEW_REQUIRED", "A booking review response requires the current review projection.", { category: "authorization" });
    }
    if (["BOOKING_CREATED", "BOOKING_ALREADY_CREATED"].includes(parsed.action) && (parsed.status !== "completed" || !parsed.booking)) {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_BOOKING_NOT_COMPLETE", "A booking confirmation requires an authoritative completed booking.", { category: "authorization" });
    }
    if (parsed.action === "BOOKING_CANCELLED" && parsed.status !== "cancelled") {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_WORKFLOW_MISMATCH", "A cancellation response requires a cancelled booking workflow.", { category: "authorization" });
    }
  }
  if (request.workflowType === "status" && parsed.action === "SHOW_PUBLIC_STATUS" && (parsed.status !== "completed" || !parsed.result?.found)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_STATUS_PROJECTION_INVALID", "A status response requires a safe public projection.", { category: "authorization" });
  }
  if (request.workflowType === "repair_guidance" && ["SHOW_APPROVED_GUIDANCE", "SHOW_APPROVED_SAFETY_WARNING"].includes(parsed.action) && !parsed.guidancePlan) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_GUIDANCE_PLAN_REQUIRED", "Approved guidance responses require a validated guidance plan.", { category: "authorization" });
  }
  return parsed;
}

async function assertCurrentWorkflow(request, getCurrentWorkflowVersion, config) {
  if (!config.staleCheckEnabled) return;
  if (typeof getCurrentWorkflowVersion !== "function") {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_STALE_CHECK_UNAVAILABLE", "The current workflow version could not be checked.", { category: "dependency", retryable: true });
  }
  let current;
  try {
    current = await getCurrentWorkflowVersion({
      workflowType: request.workflowType,
      workflowId: request.workflowId,
      conversationId: request.conversationId,
    });
  } catch (error) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_STALE_CHECK_UNAVAILABLE", "The current workflow version could not be checked.", { category: "dependency", retryable: true, cause: error });
  }
  const currentVersion = typeof current === "number" ? current : current?.version;
  if (!Number.isInteger(currentVersion)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_WORKFLOW_NOT_FOUND", "The current workflow could not be resolved.", { category: "not_found" });
  }
  if (currentVersion !== request.workflowVersion || (current?.nextAction && current.nextAction !== request.directive.action)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_WORKFLOW_VERSION_STALE", "The workflow directive is stale.", { category: "conflict" });
  }
}

function normalizeEnqueueResult(value) {
  if (!value || typeof value !== "object" || typeof value.outboxMessageId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.outboxMessageId)) {
    throw new CustomerResponseError("CUSTOMER_RESPONSE_OUTBOX_RESULT_INVALID", "The Outbox service returned an invalid result.", { category: "dependency" });
  }
  const status = value.status === "existing" ? "existing" : value.status === "queued" ? "queued" : null;
  if (!status) throw new CustomerResponseError("CUSTOMER_RESPONSE_OUTBOX_RESULT_INVALID", "The Outbox service returned an invalid status.", { category: "dependency" });
  return { outboxMessageId: value.outboxMessageId, status };
}

function policyCodes({ workflowType, directive, rendered }) {
  return [
    "CUSTOMER_RESPONSE_DIRECTIVE_APPROVED",
    "CUSTOMER_RESPONSE_TEMPLATE_FIXED",
    "CUSTOMER_RESPONSE_CONTENT_BOUNDED",
    ...(workflowType === "status" ? ["CUSTOMER_RESPONSE_STATUS_PUBLIC_PROJECTION"] : []),
    ...(workflowType === "escalation_follow_up" ? ["CUSTOMER_RESPONSE_ESCALATION_PENDING_FOLLOW_UP"] : []),
    ...(workflowType === "repair_guidance" && ["SHOW_APPROVED_GUIDANCE", "SHOW_APPROVED_SAFETY_WARNING"].includes(directive.action)
      ? ["CUSTOMER_RESPONSE_APPROVED_KNOWLEDGE_ONLY"]
      : []),
    ...(rendered.interactiveCapability === "numbered_text" ? ["CUSTOMER_RESPONSE_NUMBERED_CHOICES"] : []),
  ];
}

export function createCustomerResponseRequest({
  conversationId,
  workflowType,
  workflowId,
  workflowVersion,
  directive,
  locale,
  languagePolicyResult,
  normalizedTurnId,
  channel = "whatsapp",
  responseRequestId = randomUUID(),
  createdAt = new Date().toISOString(),
} = {}) {
  let resolvedLocale = locale;
  let languagePolicyVersion;
  if (languagePolicyResult !== undefined) {
    const policy = validateCustomerLanguagePolicyResult(languagePolicyResult);
    if (locale !== undefined && locale !== policy.locale) {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_LANGUAGE_MISMATCH", "The response locale does not match the resolved language policy.", { category: "authorization" });
    }
    resolvedLocale = policy.locale;
    languagePolicyVersion = policy.policyVersion;
  } else if (locale !== undefined) {
    languagePolicyVersion = CUSTOMER_LANGUAGE_POLICY_VERSION;
  }
  return customerResponseRequestSchema.parse({
    responseRequestId,
    conversationId,
    ...(normalizedTurnId ? { normalizedTurnId } : {}),
    workflowType,
    workflowId,
    workflowVersion,
    directive,
    locale: resolvedLocale,
    ...(languagePolicyVersion ? { languagePolicyVersion } : {}),
    channel,
    createdAt,
  });
}

export function createCustomerResponseFlow({ config = { enabled: false }, enqueue, getCurrentWorkflowVersion, approvedGuidanceResolver } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Customer response configuration is required.");
  const flowConfig = {
    flowVersion: CUSTOMER_RESPONSE_FLOW_VERSION,
    defaultLocale: "en",
    supportedLocales: ["en", "tr"],
    maxTextChars: 4_096,
    maxLines: 24,
    maxChoices: 10,
    maxGuidanceSteps: 8,
    staleCheckEnabled: true,
    ...config,
  };
  if (flowConfig.enabled && typeof enqueue !== "function") throw new CustomerResponseError("CUSTOMER_RESPONSE_OUTBOX_REQUIRED", "An authoritative Outbox enqueue boundary is required when customer responses are enabled.", { category: "dependency" });

  async function prepare(input) {
    if (!flowConfig.enabled) throw new CustomerResponseError("CUSTOMER_RESPONSE_FLOW_DISABLED", "The customer response flow is disabled.", { category: "unsupported" });
    const request = customerResponseRequestSchema.parse(input);
    if (request.languagePolicyVersion && request.languagePolicyVersion !== CUSTOMER_LANGUAGE_POLICY_VERSION) {
      throw new CustomerResponseError("CUSTOMER_RESPONSE_LANGUAGE_POLICY_UNSUPPORTED", "The customer language policy version is unsupported.", { category: "validation" });
    }
    if (!flowConfig.supportedLocales.includes(request.locale)) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_LOCALE_UNSUPPORTED", "The requested customer response locale is not enabled.", { category: "unsupported" });
    const directive = safeDirective(request);
    const templateDirective = request.workflowType === "escalation_follow_up" ? directive.responseKey : directive.action;
    const template = getCustomerResponseTemplate(request.workflowType, templateDirective, request.locale);
    if (!template) throw new CustomerResponseError("CUSTOMER_RESPONSE_TEMPLATE_NOT_FOUND", "The approved response template is not available.", { category: "validation" });
    await assertCurrentWorkflow(request, getCurrentWorkflowVersion, flowConfig);
    const variables = await projectCustomerResponseVariables({
      workflowType: request.workflowType,
      directive,
      locale: request.locale,
      template,
      approvedGuidanceResolver,
      config: flowConfig,
    });
    const rendered = renderCustomerResponseTemplate(template, variables, flowConfig);
    const digest = digestFor(request, template, flowConfig);
    const idempotencyKey = `customer-response-v1:${digest}`;
    const responseId = deterministicUuid(digest);
    const command = queueCustomerResponseCommandSchema.parse({
      responseId,
      responseRequestId: request.responseRequestId,
      conversationId: request.conversationId,
      ...(request.normalizedTurnId ? { normalizedTurnId: request.normalizedTurnId } : {}),
      idempotencyKey,
      channel: request.channel,
      content: { type: "text", text: rendered.text },
      provenance: {
        workflowType: request.workflowType,
        workflowId: request.workflowId,
        workflowVersion: request.workflowVersion,
        directive: templateDirective,
        templateKey: template.key,
        templateVersion: template.version,
        locale: request.locale,
        ...(request.languagePolicyVersion ? { languagePolicyVersion: request.languagePolicyVersion } : {}),
        responseFlowVersion: flowConfig.flowVersion,
      },
    });
    return Object.freeze({ request, directive, template, variables, rendered, command, responseId, idempotencyKey });
  }

  return Object.freeze({
    config: Object.freeze(flowConfig),
    async render(input) {
      return prepare(input);
    },
    async submit(input) {
      const prepared = await prepare(input);
      let queued;
      try {
        queued = normalizeEnqueueResult(await enqueue(prepared.command));
      } catch (error) {
        if (error instanceof CustomerResponseError) throw error;
        const safe = safeCustomerResponseError(error, "CUSTOMER_RESPONSE_OUTBOX_FAILED");
        throw new CustomerResponseError(
          safe.code === "CUSTOMER_RESPONSE_FAILED" ? "CUSTOMER_RESPONSE_OUTBOX_FAILED" : safe.code,
          "The customer response could not be queued.",
          { category: "dependency", retryable: safe.retryable, cause: error },
        );
      }
      return customerResponseResultSchema.parse({
        responseId: prepared.responseId,
        responseRequestId: prepared.request.responseRequestId,
        workflowType: prepared.request.workflowType,
        directiveType: prepared.request.workflowType === "escalation_follow_up"
          ? prepared.directive.responseKey
          : prepared.directive.action,
        templateKey: prepared.template.key,
        templateVersion: prepared.template.version,
        locale: prepared.request.locale,
        ...(prepared.request.languagePolicyVersion ? { languagePolicyVersion: prepared.request.languagePolicyVersion } : {}),
        renderedLength: prepared.rendered.renderedLength,
        outboxMessageId: queued.outboxMessageId,
        status: queued.status,
        idempotencyKey: prepared.idempotencyKey,
        policyCodes: policyCodes({ workflowType: prepared.request.workflowType, directive: prepared.directive, rendered: prepared.rendered }),
      });
    },
  });
}

export const customerResponseFlowMetadata = Object.freeze({
  name: "ifixnow_customer_response",
  version: CUSTOMER_RESPONSE_FLOW_VERSION,
  deterministic: true,
  modelProvider: "none",
  channel: "whatsapp",
  channels: Object.freeze(["whatsapp", "telegram"]),
});
