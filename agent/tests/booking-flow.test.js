import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { MemorySaver } from "@langchain/langgraph";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { bookingWorkflowStateSchema } from "../../shared/contracts/bookingConversation.js";
import { resolveBookingFlowConfig } from "../src/booking/config.js";
import { projectBookingTurn, extractBookingInput } from "../src/booking/input.js";
import { createBookingConversationFlow } from "../src/booking/workflow.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const fixturePhone = "+900000000000";
const estimate = {
  currency: "TRY",
  minPrice: 1_000,
  maxPrice: 1_500,
  timeEstimate: "1 hour",
  issues: [{ id: "screen", name: "Screen repair", description: "Display damage" }],
  warnings: [],
  assumptions: ["Final pricing is confirmed after physical inspection."],
};
const bookingResult = {
  bookingId: "55555555-5555-4555-8555-555555555555",
  reference: "ATA-20260806-ABC123",
  status: "submitted",
  estimate: { currency: "TRY", minPrice: 1_000, maxPrice: 1_500, timeEstimate: "1 hour" },
  createdAt: "2026-08-06T10:00:00.000Z",
};
const intent = {
  intent: "booking",
  confidence: 1,
  source: "rule",
  requiresClarification: false,
  reasonCodes: ["EXPLICIT_BOOKING_REQUEST"],
  classifierVersion: "intent-classifier-v1",
  policyVersion: "intent-policy-v1",
};

function config(overrides = {}) {
  return resolveBookingFlowConfig({ env: { BOOKING_FLOW_ENABLED: "true", ...overrides } });
}

function turn(id, text, type = "text") {
  const base = {
    id,
    sequence: 0,
    arrivalOrder: 0,
    arrivedAt: "2026-08-06T10:00:00.000Z",
    replyReference: null,
    metadata: { fixture: true },
  };
  const part = type === "voice_transcript"
    ? { ...base, type, sourcePartId: randomUUID(), processingVersion: "voice-v1", text, language: null, confidence: null }
    : type === "image_description"
      ? { ...base, type, sourcePartId: randomUUID(), processingVersion: "image-v1", summary: text, visibleDamageCategories: [], deviceCategory: null, requiresClarification: false }
      : { ...base, type, text };
  return normalizeInboundMessage({
    turnId: id,
    conversationId,
    processingBatchId,
    channel: "whatsapp",
    metadata: { fixture: true },
    part,
  });
}

function createGateway({ deviceItems = [{ deviceId: "iphone-15", displayName: "Apple iPhone 15", brand: "Apple", deviceType: "smartphone", supported: true }], create = bookingResult, failCreate = null } = {}) {
  const calls = [];
  const gateway = {
    enabled: true,
    calls,
    async invoke(tool, input, context) {
      calls.push({ tool, input, context });
      if (tool === "search_device") return { ok: true, data: { total: deviceItems.length, items: deviceItems } };
      if (tool === "list_issues") return { ok: true, data: { items: [{ issueId: "screen", displayName: "Screen repair", description: "Display damage", customerSelectable: true }, { issueId: "battery", displayName: "Battery replacement", description: "Battery issue", customerSelectable: true }] } };
      if (tool === "calculate_estimate") return { ok: true, data: { estimate } };
      if (tool === "validate_service_area") return { ok: true, data: { eligible: true, serviceMode: input.serviceMode, reasonCode: "ELIGIBLE", coverageAreaLabel: "Istanbul" } };
      if (tool === "create_booking") {
        if (failCreate) return { ok: false, error: failCreate };
        return { ok: true, data: create };
      }
      throw new Error(`unexpected tool ${tool}`);
    },
  };
  return gateway;
}

function createFlow(gateway, saver = new MemorySaver(), overrides = {}, bookingDraftStatus = null) {
  return createBookingConversationFlow({
    gateway,
    checkpointer: saver,
    config: config(overrides),
    bookingDraftStatus,
    clock: () => new Date("2026-08-06T10:00:00.000Z"),
  });
}

const completeCollectionText = "I need an iPhone 15 screen repair for pickup in 34000. My name is Fixture Customer and my phone is +900000000000";

async function collectToReview(flow, id = "33333333-3333-4333-8333-333333333333") {
  return flow.start({ normalizedTurn: turn(id, completeCollectionText), intentClassification: intent });
}

describe("P5-T04 booking state and extraction boundary", () => {
  test("is disabled by default and validates bounded configuration", () => {
    assert.equal(resolveBookingFlowConfig({ env: {} }).enabled, false);
    assert.throws(() => resolveBookingFlowConfig({ env: { BOOKING_FLOW_ENABLED: "true", BOOKING_FLOW_MAX_CORRECTIONS: "99" } }), { code: "BOOKING_FLOW_CONFIG_INVALID" });
    assert.throws(() => bookingWorkflowStateSchema.parse({ status: "collecting" }));
  });

  test("projects only trusted customer-authored content and rejects generated confirmation", () => {
    const generated = projectBookingTurn(turn("33333333-3333-4333-8333-333333333333", "yes please", "voice_transcript"));
    const input = extractBookingInput(generated);
    assert.equal(input.generatedOnly, true);
    assert.equal(input.explicitConfirmation, false);
    assert.equal(JSON.stringify(generated).includes("fixture"), false);
  });

  test("requires booking intent unless an internal explicit invocation is supplied", async () => {
    const flow = createFlow(createGateway());
    await assert.rejects(() => flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", "hello"), intentClassification: { ...intent, intent: "status" } }), { code: "BOOKING_FLOW_INTENT_REQUIRED" });
    const result = await flow.start({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "hello"), explicitBookingInvocation: true });
    assert.equal(result.state.nextAction, "ASK_DEVICE");
  });
});

describe("P5-T04 deterministic booking lifecycle", () => {
  test("collects slots through only the approved Tool Gateway and stops at review", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    const result = await collectToReview(flow);
    assert.equal(result.ok, true);
    assert.equal(result.state.status, "awaiting_confirmation");
    assert.equal(result.state.nextAction, "SHOW_BOOKING_REVIEW");
    assert.deepEqual(gateway.calls.map((call) => call.tool), ["search_device", "list_issues", "calculate_estimate", "validate_service_area"]);
    assert.equal(gateway.calls.some((call) => call.tool === "get_public_status"), false);
    assert.equal(gateway.calls.at(-1).input.serviceMode, "pickup");
    assert.equal(result.directive.review.maskedPhone.endsWith("0000"), true);
    assert.equal("bookingId" in result.directive, false);
  });

  test("supports disambiguation and issue selection without model slot extraction", async () => {
    const gateway = createGateway({ deviceItems: [
      { deviceId: "iphone-15", displayName: "Apple iPhone 15", brand: "Apple", deviceType: "smartphone", supported: true },
      { deviceId: "iphone-15-pro", displayName: "Apple iPhone 15 Pro", brand: "Apple", deviceType: "smartphone", supported: true },
    ] });
    const flow = createFlow(gateway);
    let result = await flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", "I need an iPhone repair"), intentClassification: intent });
    assert.equal(result.state.status, "awaiting_clarification");
    assert.equal(result.state.nextAction, "ASK_DEVICE_DISAMBIGUATION");
    result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "2") });
    assert.equal(result.state.device.selectedDevice.deviceId, "iphone-15-pro");
    assert.equal(result.state.nextAction, "ASK_ISSUE");
    result = await flow.resume({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "screen repair") });
    assert.equal(result.state.issues.selectedIssueIds[0], "screen");
    assert.equal(result.state.nextAction, "ASK_SERVICE_MODE");
  });

  test("uses the configured service modes, skips area lookup for post, and never accepts address/payment slots", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    const result = await collectToReview(flow, "33333333-3333-4333-8333-333333333333");
    assert.equal(result.state.service.mode, "pickup");
    const postGateway = createGateway();
    const postFlow = createFlow(postGateway);
    const post = await postFlow.start({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "I need an iPhone 15 screen repair by post. My name is Fixture Customer and my phone is +900000000000"), intentClassification: intent });
    assert.equal(post.state.service.mode, "post");
    assert.equal(postGateway.calls.some((call) => call.tool === "validate_service_area"), false);
    assert.equal("address" in post.state, false);
    assert.equal("payment" in post.state, false);
  });

  test("requires a subsequent explicit confirmation and creates once with a stable key", async () => {
    const gateway = createGateway();
    const saver = new MemorySaver();
    const flow = createFlow(gateway, saver);
    const review = await collectToReview(flow);
    assert.equal(review.state.status, "awaiting_confirmation");
    let result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "okay") });
    assert.equal(result.state.status, "awaiting_confirmation");
    assert.equal(gateway.calls.some((call) => call.tool === "create_booking"), false);
    result = await flow.resume({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "yes please") });
    assert.equal(result.state.status, "completed");
    assert.equal(result.state.nextAction, "BOOKING_CREATED");
    const createCalls = gateway.calls.filter((call) => call.tool === "create_booking");
    assert.equal(createCalls.length, 1);
    assert.match(createCalls[0].context.idempotencyKey, /^booking-flow-[0-9a-f]{64}$/);
    assert.equal(createCalls[0].input.customer.phone, fixturePhone);
    const restarted = createFlow(gateway, saver);
    result = await restarted.resume({ normalizedTurn: turn("77777777-7777-4777-8777-777777777777", "please check") });
    assert.equal(result.state.nextAction, "BOOKING_ALREADY_CREATED");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 1);
  });

  test("does not create a booking while the persisted draft lifecycle is paused", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway, new MemorySaver(), {}, "paused");
    await collectToReview(flow);
    const result = await flow.resume({ normalizedTurn: turn("77777777-7777-4777-8777-777777777777", "yes please") });
    assert.equal(result.ok, false);
    assert.equal(result.state.safeErrorCode, "BOOKING_FLOW_DRAFT_LIFECYCLE_BLOCKED");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 0);
  });

  test("does not overwrite a completed checkpoint when start is replayed", async () => {
    const gateway = createGateway();
    const saver = new MemorySaver();
    const flow = createFlow(gateway, saver);
    await collectToReview(flow);
    await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "yes please") });
    const restarted = createFlow(gateway, saver);
    const result = await restarted.start({
      normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "please start again"),
      intentClassification: intent,
    });
    assert.equal(result.state.status, "completed");
    assert.equal(result.state.nextAction, "BOOKING_ALREADY_CREATED");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 1);
  });

  test("corrections invalidate review and cancellation wins over confirmation", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    await collectToReview(flow);
    let result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "change my service to post") });
    assert.equal(result.state.status, "awaiting_confirmation");
    assert.equal(result.state.service.mode, "post");
    assert.equal(result.state.confirmation.trusted, null);
    const createCount = gateway.calls.filter((call) => call.tool === "create_booking").length;
    assert.equal(createCount, 0);
    result = await flow.resume({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "cancel, yes please") });
    assert.equal(result.state.status, "cancelled");
    assert.equal(result.state.nextAction, "BOOKING_CANCELLED");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 0);
  });

  test("a correction cannot share a turn with trusted confirmation", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    await collectToReview(flow);
    const result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "change my service to post yes please") });
    assert.equal(result.state.status, "awaiting_confirmation");
    assert.equal(result.state.confirmation.trusted, null);
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 0);
  });

  test("keeps transient create failures safe and does not retry without a new confirmation", async () => {
    const gateway = createGateway({ failCreate: { code: "TOOL_CORE_API_TIMEOUT", retryable: true } });
    const flow = createFlow(gateway);
    await collectToReview(flow);
    let result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "confirm") });
    assert.equal(result.state.status, "failed");
    assert.equal(result.state.nextAction, "SAFE_FAILURE");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 1);
    result = await flow.resume({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "please check") });
    assert.equal(result.state.status, "awaiting_confirmation");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 1);
  });
});

describe("P5-T04 security and checkpoint boundaries", () => {
  test("rejects prototype pollution and keeps provider/internal values out of directives", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    const result = await collectToReview(flow);
    assert.equal(Object.prototype.polluted, undefined);
    assert.equal(JSON.stringify(result.directive).includes(fixturePhone), false);
    assert.equal(JSON.stringify(result.directive).includes("55555555-5555-4555-8555-555555555555"), false);
    const polluted = { ...result.state, __proto__: { polluted: true } };
    assert.throws(() => bookingWorkflowStateSchema.parse(polluted));
  });

  test("persists booking state in a distinct LangGraph namespace and resumes with a new flow object", async () => {
    const gateway = createGateway();
    const saver = new MemorySaver();
    const first = createFlow(gateway, saver);
    await collectToReview(first);
    const restarted = createFlow(gateway, saver);
    const state = await restarted.getState({ conversationId });
    assert.equal(state.state.status, "awaiting_confirmation");
    assert.equal(restarted.checkpointNamespace, "ifixnow.booking.v1");
    const duplicate = await restarted.resume({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", completeCollectionText) });
    assert.equal(duplicate.state.status, "awaiting_confirmation");
    assert.equal(gateway.calls.filter((call) => call.tool === "create_booking").length, 0);
  });
});

test("BookAi direct deterministic executor preserves review and confirmation without invoking LangGraph", async () => {
  const { advanceBookingWorkflow } = await import("../src/booking/workflow.js");
  const gateway = createGateway();
  const clock = () => new Date("2026-08-06T10:00:00.000Z");
  const settings = config();
  const review = await advanceBookingWorkflow({ normalizedTurn: turn(randomUUID(), completeCollectionText), gateway, config: settings, clock });
  assert.equal(review.directive.action, "SHOW_BOOKING_REVIEW");
  assert.equal(gateway.calls.filter(call => call.tool === "create_booking").length, 0);
  const confirmTurn = turn(randomUUID(), "CONFIRM");
  const completed = await advanceBookingWorkflow({ normalizedTurn: confirmTurn, previousState: review.state, gateway, config: settings, clock });
  assert.equal(completed.directive.action, "BOOKING_CREATED");
  assert.equal(gateway.calls.filter(call => call.tool === "create_booking").length, 1);
  const replay = await advanceBookingWorkflow({ normalizedTurn: confirmTurn, previousState: completed.state, gateway, config: settings, clock });
  assert.equal(replay.state.bookingResult.reference, bookingResult.reference);
  assert.equal(gateway.calls.filter(call => call.tool === "create_booking").length, 1);
});
