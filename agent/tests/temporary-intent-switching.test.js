import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MemorySaver } from "@langchain/langgraph";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import {
  CONVERSATION_WORKFLOW_CONTEXT_VERSION,
  conversationWorkflowContextSchema,
  temporaryIntentSwitchCommandSchema,
} from "../../shared/contracts/conversationWorkflowContext.js";
import { createTemporaryIntentSwitchCoordinator, resolveTemporaryIntentSwitch } from "../src/context/temporaryIntentSwitching.js";
import { resolveStatusFlowConfig } from "../src/status/config.js";
import { createStatusConversationFlow } from "../src/status/workflow.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const bookingWorkflowId = "22222222-2222-4222-8222-222222222222";
const draftId = "33333333-3333-4333-8333-333333333333";
const statusWorkflowId = "44444444-4444-4444-8444-444444444444";

const statusIntent = {
  intent: "status",
  confidence: 0.98,
  source: "rule",
  requiresClarification: false,
  reasonCodes: ["EXPLICIT_STATUS_REQUEST"],
  classifierVersion: "intent-classifier-v1",
  policyVersion: "intent-policy-v1",
};

const bookingIntent = {
  ...statusIntent,
  intent: "booking",
  reasonCodes: ["EXPLICIT_BOOKING_REQUEST"],
};

function normalizedTurn(id = "55555555-5555-4555-8555-555555555555", text = "track my repair") {
  return normalizeInboundMessage({
    turnId: id,
    conversationId,
    processingBatchId: "66666666-6666-4666-8666-666666666666",
    channel: "whatsapp",
    metadata: { fixture: true },
    part: {
      id: "77777777-7777-4777-8777-777777777777",
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: "2026-08-08T10:00:00.000Z",
      text,
      replyReference: null,
      metadata: { fixture: true },
    },
  });
}

function context(temporaryStatus = null) {
  return conversationWorkflowContextSchema.parse({
    version: CONVERSATION_WORKFLOW_CONTEXT_VERSION,
    conversationId,
    primaryWorkflow: { type: "booking", workflowId: bookingWorkflowId, draftId },
    temporaryWorkflow: temporaryStatus
      ? { type: "status", workflowId: statusWorkflowId, status: temporaryStatus, startedAt: "2026-08-08T10:00:00.000Z" }
      : null,
    contextVersion: 1,
    updatedAt: "2026-08-08T10:00:00.000Z",
  });
}

describe("P6-T06 temporary intent switching contract and policy", () => {
  test("accepts only the bounded booking-to-status command shape", () => {
    const command = temporaryIntentSwitchCommandSchema.parse({
      conversationId,
      sourceWorkflowType: "booking",
      sourceWorkflowId: bookingWorkflowId,
      sourceDraftId: draftId,
      targetIntent: "status",
      normalizedTurnId: "55555555-5555-4555-8555-555555555555",
      expectedContextVersion: 0,
      now: "2026-08-08T10:00:00.000Z",
    });
    assert.equal(command.targetIntent, "status");
    assert.throws(() => temporaryIntentSwitchCommandSchema.parse({ ...command, workflowId: statusWorkflowId }), /unrecognized|unknown/i);
    assert.throws(() => temporaryIntentSwitchCommandSchema.parse({ ...command, targetIntent: "guidance" }), /invalid/i);
  });

  test("switches only for high-confidence status while preserving a booking primary", () => {
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: context() }).action, "switch_to_status");
    const bootstrapped = resolveTemporaryIntentSwitch({
      intentClassification: statusIntent,
      context: null,
      primaryWorkflowHint: { type: "booking", workflowId: bookingWorkflowId, draftId },
    });
    assert.equal(bootstrapped.action, "switch_to_status");
    assert.equal(bootstrapped.primaryPreserved, true);
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: { ...statusIntent, confidence: 0.79 }, context: context() }).action, "preserve_context");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: { ...statusIntent, requiresClarification: true }, context: context() }).action, "preserve_context");
    assert.throws(() => resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: null, primaryWorkflowHint: { type: "booking", workflowId: "not-a-uuid", draftId } }), /uuid/i);
  });

  test("continues an active temporary status and returns only for booking intent", () => {
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: context("active") }).action, "continue_status");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: bookingIntent, context: context("active") }).action, "return_to_booking");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: context("completed") }).action, "switch_to_status");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: { ...statusIntent, intent: "unknown", confidence: 1, requiresClarification: true, reasonCodes: ["SAFE_FALLBACK"] }, context: context("active") }).action, "preserve_context");
  });

  test("treats a failed temporary status as terminal and safe to replace", () => {
    const failed = context("failed");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: failed }).action, "switch_to_status");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: bookingIntent, context: failed }).action, "return_to_booking");
    assert.equal(resolveTemporaryIntentSwitch({ intentClassification: statusIntent, context: failed }).temporaryActive, false);
  });

  test("passes only the trusted temporary workflow id to the isolated status flow", async () => {
    const calls = [];
    const contextService = {
      async getContext() { return null; },
      async switchToStatus(command) {
        calls.push(command);
        return { context: context("active") };
      },
      async returnToBooking() { throw new Error("not used"); },
    };
    const statusFlow = {
      async start(input) {
        calls.push({ statusWorkflowId: input.workflowId });
        return { state: { status: "completed" } };
      },
    };
    const coordinator = createTemporaryIntentSwitchCoordinator({ contextService, statusFlow });
    const result = await coordinator.switchToStatus({
      normalizedTurn: normalizedTurn(),
      intentClassification: statusIntent,
      sourceWorkflowId: bookingWorkflowId,
      sourceDraftId: draftId,
      expectedContextVersion: 0,
      now: "2026-08-08T10:00:00.000Z",
    });

    assert.equal(result.decision.action, "switch_to_status");
    assert.equal(calls[0].sourceWorkflowId, bookingWorkflowId);
    assert.equal(calls[0].sourceDraftId, draftId);
    assert.equal(calls[1].statusWorkflowId, statusWorkflowId);
  });

  test("starts a new isolated status checkpoint when a new temporary workflow id is supplied", async () => {
    const flow = createStatusConversationFlow({
      gateway: {
        enabled: true,
        async invoke() {
          return { ok: false, error: { code: "TOOL_CORE_API_TIMEOUT", retryable: true } };
        },
      },
      checkpointer: new MemorySaver(),
      config: resolveStatusFlowConfig({ env: { STATUS_FLOW_ENABLED: "true" } }),
    });
    const first = await flow.start({
      normalizedTurn: normalizedTurn("88888888-8888-4888-8888-888888888888", "track ATA-20260806-ABC123"),
      intentClassification: statusIntent,
      workflowId: statusWorkflowId,
    });
    const secondWorkflowId = "99999999-9999-4999-8999-999999999999";
    const second = await flow.start({
      normalizedTurn: normalizedTurn("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "track ATA-20260807-DEF456"),
      intentClassification: statusIntent,
      workflowId: secondWorkflowId,
    });

    assert.equal(first.state.status, "failed");
    assert.equal(first.state.workflowId, statusWorkflowId);
    assert.equal(second.state.workflowId, secondWorkflowId);
    assert.notEqual(second.state.workflowId, first.state.workflowId);
  });
});
