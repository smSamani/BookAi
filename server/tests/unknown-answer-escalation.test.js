import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { createUnknownAnswerEscalationService } from "../services/unknownAnswerEscalationService.js";

const conversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sourceTurnId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const operationId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function classification(overrides = {}) {
  return {
    intent: "unknown", confidence: 0.8, source: "fallback", requiresClarification: true,
    reasonCodes: ["UNSUPPORTED_QUESTION"], classifierVersion: "intent-classifier-v1", policyVersion: "intent-policy-v1", ...overrides,
  };
}

function request(overrides = {}) {
  return {
    conversationId, sourceTurnId, intentClassification: classification(), workflowContext: "booking", guidanceOutcome: null,
    language: "en", contentTrust: "customer_authored", createOperationId: operationId, ...overrides,
  };
}

describe("P7-T02 unknown-answer escalation orchestration", () => {
  test("returns supported and clarification decisions without calling ticket persistence", async () => {
    const calls = [];
    const service = createUnknownAnswerEscalationService({ escalationService: { async createTicket(command) { calls.push(command); } } });
    const supported = await service.process(request({ intentClassification: classification({ intent: "status", confidence: 0.95, requiresClarification: false, reasonCodes: ["EXPLICIT_STATUS_REQUEST"] }) }));
    const unclear = await service.process(request({ intentClassification: classification({ reasonCodes: ["INSUFFICIENT_SIGNAL"] }) }));
    assert.equal(supported.created, false);
    assert.equal(unclear.created, false);
    assert.equal(calls.length, 0);
  });

  test("creates only a server-derived pending ticket and never transitions it", async () => {
    const calls = [];
    const service = createUnknownAnswerEscalationService({ escalationService: { async createTicket(command) {
      calls.push(command);
      return { ticketId: randomUUID(), status: "pending", stateVersion: 1, duplicate: false };
    } } });
    const result = await service.process(request());
    assert.equal(result.created, true);
    assert.equal(result.ticket.status, "pending");
    assert.equal(result.ticket.stateVersion, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].category, "unknown");
    assert.equal(calls[0].createOperationId, operationId);
    assert.equal(calls[0].safeContext.conversationWorkflowType, "booking");
    assert.equal(Object.keys(calls[0].safeContext).includes("question"), false);
  });

  test("passes exact infrastructure replays through P7-T01 and leaves semantic duplicates to P7-T03", async () => {
    let count = 0;
    const service = createUnknownAnswerEscalationService({ escalationService: { async createTicket(_command) {
      count += 1;
      return { ticketId: count === 3 ? "11111111-1111-4111-8111-111111111111" : "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", status: "pending", stateVersion: 1, duplicate: count === 2 };
    } } });
    const first = await service.process(request());
    const replay = await service.process(request());
    const separateTurn = await service.process(request({ sourceTurnId: "ffffffff-ffff-4fff-8fff-ffffffffffff", createOperationId: "11111111-1111-4111-8111-111111111111" }));
    assert.equal(first.created, true);
    assert.equal(replay.created, false);
    assert.equal(separateTurn.created, true);
    assert.equal(first.ticket.ticketId, replay.ticket.ticketId);
    assert.equal(replay.ticket.duplicate, true);
    assert.equal(separateTurn.ticket.duplicate, false);
    assert.equal(count, 3);
  });

  test("returns a safe failure without a fake ticket when PostgreSQL persistence fails", async () => {
    const events = [];
    const service = createUnknownAnswerEscalationService({
      escalationService: { async createTicket() { throw new Error("database details must not escape"); } },
      logger: { warn(event) { events.push(event); } },
    });
    const result = await service.process(request());
    assert.equal(result.created, false);
    assert.equal(result.ticket, null);
    assert.equal(result.nextStep, "safe_failure");
    assert.equal(result.errorCode, "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED");
    assert.doesNotMatch(JSON.stringify(events), /database details|question|phone|email|address/);
  });

  test("cannot accept caller-selected ticket state, category, or Telegram fields", async () => {
    const service = createUnknownAnswerEscalationService({ escalationService: { async createTicket() { throw new Error("must not run"); } } });
    await assert.rejects(service.process({ ...request(), category: "human_help" }));
    await assert.rejects(service.process({ ...request(), status: "completed" }));
    await assert.rejects(service.process({ ...request(), telegramChatId: "123" }));
  });
});
