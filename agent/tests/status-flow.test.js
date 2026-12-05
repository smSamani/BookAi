import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { MemorySaver } from "@langchain/langgraph";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { statusWorkflowStateSchema } from "../../shared/contracts/statusConversation.js";
import { resolveStatusFlowConfig } from "../src/status/config.js";
import { extractStatusInput, projectStatusTurn } from "../src/status/input.js";
import { createStatusConversationFlow } from "../src/status/workflow.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const reference = "ATA-20260806-ABC123";
const secondReference = "ATA-20260807-DEF456";
const statusIntent = {
  intent: "status",
  confidence: 1,
  source: "rule",
  requiresClarification: false,
  reasonCodes: ["EXPLICIT_STATUS_REQUEST"],
  classifierVersion: "intent-classifier-v1",
  policyVersion: "intent-policy-v1",
};

function config(overrides = {}) {
  return resolveStatusFlowConfig({ env: { STATUS_FLOW_ENABLED: "true", ...overrides } });
}

function turn(id, text, type = "text", currentConversationId = conversationId) {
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
    : type === "image"
      ? { ...base, type, mediaReference: randomUUID(), mimeType: "image/jpeg", size: 10, width: 100, height: 100, caption: text }
      : type === "voice"
        ? { ...base, type, mediaReference: randomUUID(), mimeType: "audio/ogg", size: 10, duration: 2 }
        : { ...base, type, text };
  return normalizeInboundMessage({
    turnId: id,
    conversationId: currentConversationId,
    processingBatchId,
    channel: "whatsapp",
    metadata: { fixture: true },
    part,
  });
}

function createGateway({ responses = [], defaultResponse = { found: true, publicStatus: "submitted", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: "2026-08-06T10:00:00.000Z" } } = {}) {
  const calls = [];
  let responseIndex = 0;
  return {
    enabled: true,
    calls,
    async invoke(tool, input, context) {
      calls.push({ tool, input, context });
      const response = responses[responseIndex] || defaultResponse;
      responseIndex += 1;
      if (response?.error) return { ok: false, error: response.error };
      return { ok: true, data: response };
    },
  };
}

function createFlow(gateway, saver = new MemorySaver(), overrides = {}, clock = () => new Date("2026-08-06T10:00:00.000Z")) {
  return createStatusConversationFlow({
    gateway,
    checkpointer: saver,
    config: config(overrides),
    clock,
  });
}

describe("P5-T05 status contract and input boundary", () => {
  test("is disabled by default and rejects unbounded configuration/state", () => {
    assert.equal(resolveStatusFlowConfig({ env: {} }).enabled, false);
    assert.throws(() => resolveStatusFlowConfig({ env: { STATUS_FLOW_ENABLED: "true", STATUS_FLOW_MAX_LOOKUP_ATTEMPTS: "99" } }), { code: "STATUS_FLOW_CONFIG_INVALID" });
    assert.throws(() => statusWorkflowStateSchema.parse({ status: "collecting" }));
  });

  test("accepts only exact references from authored text and never generated transcripts", () => {
    const valid = extractStatusInput(projectStatusTurn(turn("33333333-3333-4333-8333-333333333333", `please check ${reference}`)));
    assert.equal(valid.reference, reference);
    assert.equal(valid.referenceIssue, "valid");

    const partial = extractStatusInput(projectStatusTurn(turn("44444444-4444-4444-8444-444444444444", "check ATA-20260806-ABC1234")));
    assert.equal(partial.reference, null);
    assert.equal(partial.referenceIssue, "invalid");

    const ambiguous = extractStatusInput(projectStatusTurn(turn("66666666-6666-4666-8666-666666666666", `${reference} or ${secondReference}`)));
    assert.equal(ambiguous.referenceIssue, "ambiguous");

    const generated = extractStatusInput(projectStatusTurn(turn("77777777-7777-4777-8777-777777777777", reference, "voice_transcript")));
    assert.equal(generated.reference, null);
    assert.equal(generated.generatedOnly, true);
    assert.equal(generated.referenceIssue, "missing");

    const voice = extractStatusInput(projectStatusTurn(turn("88888888-8888-4888-8888-888888888888", "", "voice")));
    assert.equal(voice.reference, null);
    assert.equal(voice.referenceIssue, "missing");
  });

  test("keeps correction, cancellation, and strict reference behavior deterministic", () => {
    const correction = extractStatusInput(projectStatusTurn(turn("99999999-9999-4999-8999-999999999999", `wrong reference, use ${reference}`)));
    assert.equal(correction.correction, true);
    assert.equal(correction.reference, reference);
    const cancelled = extractStatusInput(projectStatusTurn(turn("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "never mind")));
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.reference, null);
  });
});

describe("P5-T05 deterministic status lifecycle", () => {
  test("requires trusted status intent or explicit internal invocation", async () => {
    const flow = createFlow(createGateway());
    await assert.rejects(() => flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", "status") , intentClassification: { ...statusIntent, intent: "booking" } }), { code: "STATUS_FLOW_INTENT_REQUIRED" });
    const result = await flow.start({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "status") , explicitStatusInvocation: true });
    assert.equal(result.state.status, "awaiting_reference");
    assert.equal(result.state.nextAction, "ASK_STATUS_REFERENCE");
  });

  test("asks for a reference without invoking any tool", async () => {
    const gateway = createGateway();
    const result = await createFlow(gateway).start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", "please tell me my repair status"), intentClassification: statusIntent });
    assert.equal(result.state.status, "awaiting_reference");
    assert.equal(result.state.nextAction, "ASK_STATUS_REFERENCE");
    assert.equal(gateway.calls.length, 0);
    assert.equal(JSON.stringify(result.directive).includes(reference), false);
  });

  test("uses only get_public_status and returns the exact safe public projection", async () => {
    const gateway = createGateway();
    const result = await createFlow(gateway).start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `what is the status of ${reference}`), intentClassification: statusIntent });
    assert.equal(result.state.status, "completed");
    assert.equal(result.state.nextAction, "SHOW_PUBLIC_STATUS");
    assert.deepEqual(gateway.calls.map((call) => call.tool), ["get_public_status"]);
    assert.deepEqual(gateway.calls[0].input, { reference });
    assert.equal(gateway.calls[0].context.confirmedOperation, false);
    assert.equal(result.directive.result.found, true);
    assert.equal(result.directive.result.publicStatus, "submitted");
    assert.equal(JSON.stringify(result.directive).includes(reference), false);
    assert.equal("phone" in result.state, false);

    const duplicate = await createFlow(gateway, gateway.saver).getState({ conversationId });
    assert.equal(duplicate, null);
    const resumed = await createFlow(gateway).start({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", `what is the status of ${reference}`), intentClassification: statusIntent });
    assert.equal(resumed.state.status, "completed");
  });

  test("maps a missing public result to a uniform not-verified directive", async () => {
    const gateway = createGateway({ defaultResponse: { found: false, publicStatus: null, customerSafeMessageCode: "PUBLIC_STATUS_NOT_FOUND", lastUpdatedAt: null } });
    const result = await createFlow(gateway).start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`), intentClassification: statusIntent });
    assert.equal(result.state.status, "not_verified");
    assert.equal(result.state.nextAction, "STATUS_LOOKUP_NOT_VERIFIED");
    assert.equal(result.state.result.found, false);
    assert.equal("result" in result.directive, false);
    assert.equal(JSON.stringify(result.directive).includes(reference), false);
  });

  test("bounds transient retries and resumes only after an explicit retry", async () => {
    const gateway = createGateway({ responses: [
      { error: { code: "TOOL_CORE_API_TIMEOUT", retryable: true } },
      { found: true, publicStatus: "repairing", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: "2026-08-06T10:01:00.000Z" },
    ] });
    const flow = createFlow(gateway, new MemorySaver(), { STATUS_FLOW_MAX_LOOKUP_ATTEMPTS: "2" });
    let result = await flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`), intentClassification: statusIntent });
    assert.equal(result.state.status, "failed");
    assert.equal(result.state.nextAction, "STATUS_LOOKUP_UNAVAILABLE");
    assert.equal(gateway.calls.length, 1);
    result = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "try again") });
    assert.equal(result.state.status, "completed");
    assert.equal(gateway.calls.length, 2);
    assert.equal(result.state.attempts.lookupAttempts, 2);

    const noRetryGateway = createGateway({ responses: [{ error: { code: "TOOL_CORE_API_TIMEOUT", retryable: true } }, { found: true, publicStatus: "submitted", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: null }] });
    const bounded = createFlow(noRetryGateway, new MemorySaver(), { STATUS_FLOW_MAX_LOOKUP_ATTEMPTS: "1" });
    await bounded.start({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", `track ${reference}`), intentClassification: statusIntent });
    const exhausted = await bounded.resume({ normalizedTurn: turn("77777777-7777-4777-8777-777777777777", "try again") });
    assert.equal(exhausted.state.status, "failed");
    assert.equal(noRetryGateway.calls.length, 1);
  });

  test("maps a hung status lookup to one bounded unavailable result", async () => {
    let release;
    const calls = [];
    const gateway = {
      enabled: true,
      invoke(tool, input, context) {
        calls.push({ tool, input, context });
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    };
    const flow = createFlow(gateway, new MemorySaver(), { STATUS_FLOW_TIMEOUT_MS: "1000" });
    const result = await flow.start({
      normalizedTurn: turn("88888888-8888-4888-8888-888888888888", `track ${reference}`),
      intentClassification: statusIntent,
    });
    assert.equal(result.state.status, "failed");
    assert.equal(result.state.nextAction, "STATUS_LOOKUP_UNAVAILABLE");
    assert.equal(calls.length, 1);
    release({ ok: true, data: { found: false, publicStatus: null, customerSafeMessageCode: "PUBLIC_STATUS_NOT_FOUND", lastUpdatedAt: null } });
  });

  test("supports correction to a new exact reference and does not resend a completed lookup", async () => {
    const gateway = createGateway({ responses: [
      { error: { code: "TOOL_CORE_API_TIMEOUT", retryable: true } },
      { found: true, publicStatus: "ready", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: null },
    ] });
    const flow = createFlow(gateway);
    await flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`), intentClassification: statusIntent });
    const corrected = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", `wrong reference, use ${secondReference}`) });
    assert.equal(corrected.state.status, "completed");
    assert.deepEqual(gateway.calls.map((call) => call.input.reference), [reference, secondReference]);
    const replay = await flow.resume({ normalizedTurn: turn("55555555-5555-4555-8555-555555555555", "try again") });
    assert.equal(replay.state.status, "completed");
    assert.equal(gateway.calls.length, 2);
  });

  test("cancels before lookup and expires without invoking the gateway", async () => {
    const gateway = createGateway();
    const flow = createFlow(gateway);
    await flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", "status please"), intentClassification: statusIntent });
    const cancelled = await flow.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "cancel") });
    assert.equal(cancelled.state.status, "cancelled");
    assert.equal(gateway.calls.length, 0);

    let now = new Date("2026-08-06T10:00:00.000Z");
    const expiring = createFlow(gateway, new MemorySaver(), { STATUS_FLOW_INACTIVITY_TTL_MS: "60000" }, () => now);
    await expiring.start({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "status please"), intentClassification: statusIntent });
    now = new Date("2026-08-06T10:01:01.000Z");
    const expired = await expiring.resume({ normalizedTurn: turn("77777777-7777-4777-8777-777777777777", `track ${reference}`) });
    assert.equal(expired.state.status, "expired");
    assert.equal(expired.state.nextAction, "STATUS_FLOW_EXPIRED");
    assert.equal(gateway.calls.length, 0);
  });
});

describe("P5-T05 checkpoint and authorization boundaries", () => {
  test("resumes in a separate namespace and keeps completed state immutable", async () => {
    const gateway = createGateway();
    const saver = new MemorySaver();
    const first = createFlow(gateway, saver);
    await first.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`), intentClassification: statusIntent });
    const restarted = createFlow(gateway, saver);
    const state = await restarted.getState({ conversationId });
    assert.equal(state.state.status, "completed");
    assert.equal(restarted.checkpointNamespace, "ifixnow.status.v1");
    const duplicate = await restarted.resume({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`) });
    assert.equal(duplicate.state.status, "completed");
    assert.equal(gateway.calls.length, 1);
  });

  test("allows a new explicit status start after a completed workflow without changing the old result in place", async () => {
    const gateway = createGateway({ responses: [
      { found: true, publicStatus: "submitted", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: null },
      { found: true, publicStatus: "completed", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: null },
    ] });
    const flow = createFlow(gateway);
    const first = await flow.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`), intentClassification: statusIntent });
    const second = await flow.start({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", `track ${secondReference}`), intentClassification: statusIntent });
    assert.equal(first.state.status, "completed");
    assert.equal(second.state.status, "completed");
    assert.equal(second.state.lookup.reference, secondReference);
    assert.equal(gateway.calls.length, 2);
  });
});
