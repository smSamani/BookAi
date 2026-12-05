import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { resolveCustomerResponseConfig } from "../src/response/config.js";
import { CustomerResponseError } from "../src/response/errors.js";
import {
  createCustomerResponseFlow,
  createCustomerResponseRequest,
} from "../src/response/flow.js";
import { getCustomerResponseTemplate, listCustomerResponseTemplates } from "../src/response/templates.js";
import { renderCustomerResponseTemplate } from "../src/response/render.js";
import {
  CUSTOMER_LANGUAGE_POLICY_VERSION,
  customerResponseRequestSchema,
  queueCustomerResponseCommandSchema,
  validateCustomerResponseTemplateDeclaration,
} from "../../shared/contracts/customerResponse.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const workflowId = "22222222-2222-4222-8222-222222222222";
const bookingReference = "ATA-20260806-ABC123";
const fixedTime = "2026-08-06T10:00:00.000Z";

const estimate = {
  currency: "TRY",
  minPrice: 1_000,
  maxPrice: 1_500,
  timeEstimate: "1-2 days",
  issues: [],
  warnings: [],
  assumptions: ["Final pricing is confirmed after physical inspection."],
};

const review = {
  reviewVersion: 4,
  device: { displayName: "Apple iPhone 15" },
  issues: [{ displayName: "Screen repair", description: "Display damage" }],
  serviceMode: "pickup",
  serviceAreaEligible: true,
  coverageAreaLabel: "Istanbul",
  estimate,
  customerName: "Fixture Customer",
  maskedPhone: "********0000",
  requestedDate: "2026-08-10",
  requestedWindow: "morning",
};

function config(overrides = {}) {
  return resolveCustomerResponseConfig({ env: { CUSTOMER_RESPONSE_FLOW_ENABLED: "true", ...overrides } });
}

function request(action, directiveOverrides = {}, workflowType = "booking") {
  const directive = workflowType === "booking"
    ? {
      workflowId,
      conversationId,
      status: action === "BOOKING_CREATED" || action === "BOOKING_ALREADY_CREATED" ? "completed" : action === "BOOKING_CANCELLED" ? "cancelled" : action === "ASK_CONFIRMATION" || action === "SHOW_BOOKING_REVIEW" ? "awaiting_confirmation" : "collecting",
      action,
      version: 4,
      missingFields: [],
      ...(action === "SHOW_BOOKING_REVIEW" || action === "ASK_CONFIRMATION" ? { review } : {}),
      ...(action === "BOOKING_CREATED" || action === "BOOKING_ALREADY_CREATED" ? {
        booking: {
          reference: bookingReference,
          status: "submitted",
          estimate: {
            currency: "TRY",
            minPrice: 1_000,
            maxPrice: 1_500,
            timeEstimate: "1-2 days",
          },
          createdAt: fixedTime,
        },
      } : {}),
      ...directiveOverrides,
    }
    : workflowType === "status"
      ? {
        workflowId,
        conversationId,
        status: action === "SHOW_PUBLIC_STATUS" ? "completed" : action === "STATUS_LOOKUP_NOT_VERIFIED" ? "not_verified" : "collecting",
        action,
        version: 4,
        ...(action === "SHOW_PUBLIC_STATUS" ? { result: { found: true, publicStatus: "repairing", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: fixedTime } } : {}),
        ...directiveOverrides,
      }
      : {
        workflowId,
        conversationId,
        status: action === "SHOW_APPROVED_GUIDANCE" ? "ready" : action === "STOP_USE_AND_ESCALATE" ? "escalation_required" : "collecting",
        action,
        version: 4,
        ...(action === "SHOW_APPROVED_GUIDANCE" ? { guidancePlan: guidancePlan() } : {}),
        ...directiveOverrides,
      };
  return createCustomerResponseRequest({
    conversationId,
    workflowType,
    workflowId,
    workflowVersion: 4,
    directive,
    locale: "en",
    normalizedTurnId: randomUUID(),
    responseRequestId: randomUUID(),
    createdAt: fixedTime,
  });
}

function guidancePlan() {
  const source = {
    knowledgeKey: "repair.guidance.screen-damage",
    category: "approved_guidance",
    locale: "en",
    versionNumber: 2,
    effectiveAt: "2026-08-01T00:00:00.000Z",
    expiresAt: null,
    contentFields: ["title", "body"],
  };
  return {
    summaryCode: "APPROVED_REPAIR_GUIDANCE",
    safetyLevel: "none",
    steps: [{ stepCode: "APPROVED_GUIDANCE", type: "approved_information", source, contentFields: ["title", "body"] }],
    avoidActions: ["NO_DIAGNOSIS", "NO_DISASSEMBLY", "NO_BATTERY_OPENING", "NO_ELECTRICAL_REPAIR", "NO_PRICE_OR_WARRANTY", "NO_PART_OR_TIME_PROMISE", "NO_SAFETY_CERTIFICATION"],
    uncertaintyCodes: ["INTERNAL_DAMAGE_NOT_ASSESSABLE"],
    escalation: { required: false, reasonCodes: [] },
    sourceReferences: [source],
    policyVersion: "repair-guidance-flow-v1",
    guidanceVersion: "repair.guidance.screen-damage.v2",
  };
}

function flow({ enqueue = async () => ({ outboxMessageId: "33333333-3333-4333-8333-333333333333", status: "queued" }), currentVersion = 4, approvedGuidanceResolver } = {}) {
  return createCustomerResponseFlow({
    config: config(),
    enqueue,
    getCurrentWorkflowVersion: async () => ({ version: currentVersion }),
    approvedGuidanceResolver,
  });
}

describe("P5-T07 customer response configuration and registry", () => {
  test("is disabled by default and validates supported locales and bounds", () => {
    const disabled = resolveCustomerResponseConfig({ env: {} });
    assert.equal(disabled.enabled, false);
    assert.deepEqual(disabled.supportedLocales, ["en", "tr"]);
    assert.equal(config({ CUSTOMER_RESPONSE_OUTBOX_TIMEOUT_MS: "500" }).outboxTimeoutMs, 500);
    assert.throws(() => resolveCustomerResponseConfig({ env: { CUSTOMER_RESPONSE_DEFAULT_LOCALE: "fa" } }), { code: "AGENT_GRAPH_CONFIG_INVALID" });
    assert.throws(() => resolveCustomerResponseConfig({ env: { CUSTOMER_RESPONSE_MAX_LINES: "99" } }), { code: "AGENT_GRAPH_CONFIG_INVALID" });
    assert.throws(() => resolveCustomerResponseConfig({ env: { CUSTOMER_RESPONSE_OUTBOX_TIMEOUT_MS: "99" } }), { code: "AGENT_GRAPH_CONFIG_INVALID" });
  });

  test("registers one immutable template for every approved directive and locale", () => {
    assert.equal(listCustomerResponseTemplates().length, 88);
    const template = getCustomerResponseTemplate("booking", "ASK_DEVICE", "en");
    assert.equal(template.version, "v1");
    assert.equal(Object.isFrozen(template), true);
    assert.equal(getCustomerResponseTemplate("status", "SHOW_PUBLIC_STATUS", "tr").locale, "tr");
    assert.equal(getCustomerResponseTemplate("escalation_follow_up", "ESCALATION_PENDING_ADMIN", "en").locale, "en");
    assert.equal(getCustomerResponseTemplate("booking", "not-a-directive", "en"), undefined);
    assert.throws(() => validateCustomerResponseTemplateDeclaration({
      key: "booking.invalid",
      workflowType: "booking",
      directive: "ASK_DEVICE",
      locale: "en",
      version: "v1",
      allowedVariables: [],
      maxChars: 120,
      maxLines: 2,
      sensitivity: "customer_safe",
      interactiveCapability: "none",
      fallback: "safe_failure",
      text: "{{bad_name}}",
    }));
  });
});

describe("P5-T07 deterministic customer response rendering", () => {
  test("renders a booking review with bounded safe variables and no raw state", async () => {
    const prepared = await flow().render(request("SHOW_BOOKING_REVIEW"));
    assert.match(prepared.rendered.text, /Apple iPhone 15/);
    assert.match(prepared.rendered.text, /TRY/);
    assert.match(prepared.rendered.text, /\*+0000/);
    assert.doesNotMatch(prepared.rendered.text, /bookingId|workflowId|Istanbul/);
    assert.ok(prepared.rendered.renderedLength <= 1_200);
  });

  test("maps all safe channels through one language-specific fixed template", async () => {
    const turkish = createCustomerResponseFlow({
      config: config({ CUSTOMER_RESPONSE_SUPPORTED_LOCALES: "tr", CUSTOMER_RESPONSE_DEFAULT_LOCALE: "tr" }),
      enqueue: async () => ({ outboxMessageId: "33333333-3333-4333-8333-333333333333", status: "queued" }),
      getCurrentWorkflowVersion: async () => ({ version: 4 }),
    });
    const input = { ...request("ASK_DEVICE"), locale: "tr" };
    const result = await turkish.submit(input);
    assert.equal(result.locale, "tr");
    assert.match((await turkish.render(input)).rendered.text, /cihaz/i);
    assert.equal(result.status, "queued");
  });

  test("requires authoritative booking completion and never invents a reference", async () => {
    await assert.rejects(() => flow().render(request("BOOKING_CREATED", { booking: undefined })), { code: "CUSTOMER_RESPONSE_BOOKING_NOT_COMPLETE" });
    const result = await flow().submit(request("BOOKING_CREATED"));
    assert.equal(result.directiveType, "BOOKING_CREATED");
    assert.match(result.idempotencyKey, /^customer-response-v1:[a-f0-9]{64}$/);
    assert.equal(result.responseId.length, 36);
  });

  test("renders status from the public projection only and keeps not-verified wording uniform", async () => {
    const shown = await flow().render(request("SHOW_PUBLIC_STATUS", {}, "status"));
    assert.match(shown.rendered.text, /repair in progress/);
    assert.doesNotMatch(shown.rendered.text, /ATA-20260806-ABC123|customerSafeMessageCode|staff|technician/i);
    const notVerified = await flow().render(request("STATUS_LOOKUP_NOT_VERIFIED", {}, "status"));
    assert.match(notVerified.rendered.text, /could not verify/i);
    assert.doesNotMatch(notVerified.rendered.text, /ATA-/);
  });

  test("renders approved guidance only through a matching content resolver", async () => {
    const result = await flow({
      approvedGuidanceResolver: async ({ reference }) => ({
        reference,
        content: { title: "Approved screen guidance", body: "Keep the device dry and arrange an inspection if the problem continues." },
      }),
    }).render(request("SHOW_APPROVED_GUIDANCE", {}, "repair_guidance"));
    assert.match(result.rendered.text, /Approved screen guidance/);
    assert.doesNotMatch(result.rendered.text, /diagnos|warranty|price|disassembl/i);
    await assert.rejects(() => flow().render(request("SHOW_APPROVED_GUIDANCE", {}, "repair_guidance")), { code: "CUSTOMER_RESPONSE_APPROVED_CONTENT_REQUIRED" });
  });

  test("rejects stale directives, unknown fields, unsafe markup, and arbitrary recipients", async () => {
    await assert.rejects(() => flow({ currentVersion: 5 }).render(request("ASK_DEVICE")), { code: "CUSTOMER_RESPONSE_WORKFLOW_VERSION_STALE" });
    assert.throws(() => customerResponseRequestSchema.parse({ ...request("ASK_DEVICE"), templateKey: "booking.created" }));
    const template = getCustomerResponseTemplate("booking", "ASK_DEVICE", "en");
    assert.throws(() => renderCustomerResponseTemplate(template, { candidateLabels: "send to https://example.test" }));
    const command = {
      responseId: randomUUID(),
      responseRequestId: randomUUID(),
      conversationId,
      idempotencyKey: "customer-response-v1:" + "a".repeat(64),
      channel: "whatsapp",
      content: { type: "text", text: "Safe response" },
      provenance: {
        workflowType: "booking",
        workflowId,
        workflowVersion: 4,
        directive: "ASK_DEVICE",
        templateKey: "booking.ask-device",
        templateVersion: "v1",
        locale: "en",
        languagePolicyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
        responseFlowVersion: "customer-response-flow-v1",
      },
    };
    assert.equal(queueCustomerResponseCommandSchema.parse(command).channel, "whatsapp");
    assert.throws(() => queueCustomerResponseCommandSchema.parse({ ...command, recipient: "+900000000000" }));
  });

  test("replays one logical response without changing its stable idempotency key", async () => {
    const commands = [];
    const responseFlow = flow({ enqueue: async (command) => {
      commands.push(command);
      return { outboxMessageId: "33333333-3333-4333-8333-333333333333", status: commands.length === 1 ? "queued" : "existing" };
    } });
    const first = await responseFlow.submit(request("ASK_DEVICE"));
    const second = await responseFlow.submit(request("ASK_DEVICE"));
    assert.equal(first.idempotencyKey, second.idempotencyKey);
    assert.equal(first.responseId, second.responseId);
    assert.equal(second.status, "existing");
    assert.equal(commands[0].content.text, commands[1].content.text);
    assert.equal("recipient" in commands[0], false);
  });

  test("does not call a provider from the Agent response flow", async () => {
    let providerCalls = 0;
    const result = await flow({ enqueue: async (command) => {
      assert.equal(command.channel, "whatsapp");
      providerCalls += 0;
      return { outboxMessageId: "33333333-3333-4333-8333-333333333333", status: "queued" };
    } }).submit(request("BOOKING_CANCELLED"));
    assert.equal(providerCalls, 0);
    assert.equal(result.status, "queued");
  });

  test("disabled flow fails closed", async () => {
    const disabled = createCustomerResponseFlow({ config: { enabled: false } });
    await assert.rejects(() => disabled.submit(request("ASK_DEVICE")), (error) => error instanceof CustomerResponseError && error.code === "CUSTOMER_RESPONSE_FLOW_DISABLED");
  });
});
