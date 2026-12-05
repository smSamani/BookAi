import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ESCALATION_FOLLOW_UP_VERSION,
  escalationFollowUpInputSchema,
  validateEscalationFollowUpInput,
} from "../../shared/contracts/escalationFollowUp.js";
import { createEscalationPendingFollowUpService } from "../services/escalationPendingFollowUpService.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const sourceTurnId = "22222222-2222-4222-8222-222222222222";
const ticketId = "33333333-3333-4333-8333-333333333333";
const fingerprint = "a".repeat(64);
const createdAt = "2026-08-11T10:00:00.000Z";

function ticket(status, stateVersion = 1, owner = conversationId) {
  const timestamps = {
    notifiedAt: null,
    answeredAt: null,
    completedAt: null,
    cancelledAt: null,
    expiredAt: null,
    failedAt: null,
  };
  if (status === "notified") timestamps.notifiedAt = createdAt;
  if (["answered", "delivery_pending"].includes(status)) timestamps.answeredAt = createdAt;
  if (status === "completed") timestamps.completedAt = createdAt;
  if (status === "cancelled") timestamps.cancelledAt = createdAt;
  if (status === "expired") timestamps.expiredAt = createdAt;
  if (status === "failed") timestamps.failedAt = createdAt;
  return {
    ticketId,
    conversationId: owner,
    sourceTurnId,
    sourceWorkflowId: null,
    sourceRunId: null,
    category: "unknown",
    status,
    schemaVersion: "escalation-ticket-v1",
    stateMachineVersion: "escalation-state-machine-v1",
    stateVersion,
    createdAt,
    updatedAt: createdAt,
    ...timestamps,
    expiresAt: null,
    questionFingerprint: fingerprint,
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
  };
}

function deduplication({ created = false, deduplicated = true, duplicate = true, status = "pending" } = {}) {
  return {
    deduplicationVersion: "ticket-deduplication-v1",
    policy: {
      action: "escalate",
      category: "unknown",
      reasonCode: "UNSUPPORTED_QUESTION",
      policyVersion: "unknown-answer-policy-v1",
      nextStep: "complete_current_run",
    },
    created,
    deduplicated,
    ticket: {
      ticketId,
      status,
      stateVersion: status === "pending" ? 1 : 2,
      duplicate,
    },
    nextStep: "complete_current_run",
    errorCode: null,
  };
}

function input(overrides = {}) {
  return {
    conversationId,
    sourceTurnId,
    locale: "en",
    deduplicationResult: deduplication(),
    ...overrides,
  };
}

describe("P7-T07 escalation pending follow-up contract", () => {
  test("accepts only server-shaped reuse evidence and rejects caller-selected state or text", () => {
    assert.equal(validateEscalationFollowUpInput(input()).deduplicationResult.deduplicated, true);
    assert.throws(() => escalationFollowUpInputSchema.parse({ ...input(), responseText: "admin answered" }));
    assert.throws(() => escalationFollowUpInputSchema.parse({ ...input(), ticketState: "completed" }));
    const polluted = JSON.parse(JSON.stringify(input()));
    polluted.__proto__ = { status: "completed" };
    assert.throws(() => validateEscalationFollowUpInput(polluted));
  });

  test("maps every active lifecycle state without mutating the ticket", async () => {
    const calls = [];
    const escalationService = {
      async getTicket({ ticketId: id, conversationId: owner }) {
        calls.push({ ticketId: id, conversationId: owner });
        return ticket(this.status || "pending", this.version || 1);
      },
      status: "pending",
      version: 1,
    };
    const service = createEscalationPendingFollowUpService({ escalationService });
    const expectations = [
      ["pending", "pending_follow_up", "ESCALATION_PENDING_PROCESSING"],
      ["notified", "pending_follow_up", "ESCALATION_PENDING_ADMIN"],
      ["answered", "answer_delivery_in_progress", "ESCALATION_ANSWER_PROCESSING"],
      ["delivery_pending", "answer_delivery_in_progress", "ESCALATION_ANSWER_DELIVERY_PENDING"],
    ];
    for (const [status, action, responseKey] of expectations) {
      escalationService.status = status;
      escalationService.version = status === "pending" ? 1 : 2;
      const result = await service.process(input({ deduplicationResult: deduplication({ status }) }));
      assert.equal(result.followUpVersion, ESCALATION_FOLLOW_UP_VERSION);
      assert.equal(result.matchedExistingTicket, true);
      assert.equal(result.action, action);
      assert.equal(result.directive.responseKey, responseKey);
      assert.equal(result.directive.ticketState, status);
      assert.equal(result.nextStep, "complete_current_run");
      assert.equal(result.errorCode, null);
    }
    assert.equal(calls.length, 4);
  });

  test("does not trigger for a new ticket or an unrelated supported turn", async () => {
    let lookups = 0;
    const service = createEscalationPendingFollowUpService({
      escalationService: { async getTicket() { lookups += 1; return ticket("pending"); } },
    });
    const created = await service.process(input({ deduplicationResult: deduplication({ created: true, deduplicated: false, duplicate: false }) }));
    const supported = await service.process(input({ deduplicationResult: {
      ...deduplication({ created: false, deduplicated: false, duplicate: false }),
      policy: { action: "do_not_escalate", category: null, reasonCode: "SUPPORTED_STATUS", policyVersion: "unknown-answer-policy-v1", nextStep: "continue_workflow" },
      ticket: null,
      nextStep: "continue_workflow",
    } }));
    assert.equal(created.action, "no_follow_up");
    assert.equal(created.directive, null);
    assert.equal(supported.action, "no_follow_up");
    assert.equal(supported.nextStep, "continue_workflow");
    assert.equal(lookups, 0);
  });

  test("does not revive terminal or failed tickets", async () => {
    const statusValues = ["completed", "cancelled", "expired", "failed"];
    for (const status of statusValues) {
      const service = createEscalationPendingFollowUpService({
        escalationService: { async getTicket() { return ticket(status); } },
      });
      const result = await service.process(input({
        deduplicationResult: deduplication({ status }),
      }));
      assert.equal(result.action, "no_follow_up");
      assert.equal(result.directive, null);
      assert.equal(result.ticket.status, status);
    }
  });

  test("fails closed on missing or cross-conversation ticket evidence", async () => {
    const missing = createEscalationPendingFollowUpService({ escalationService: { async getTicket() { return null; } } });
    const missingResult = await missing.process(input());
    assert.equal(missingResult.errorCode, "ESCALATION_FOLLOW_UP_TICKET_NOT_FOUND");
    assert.equal(missingResult.nextStep, "safe_failure");

    const foreign = createEscalationPendingFollowUpService({ escalationService: { async getTicket() { return ticket("pending", 1, "44444444-4444-4444-8444-444444444444"); } } });
    const foreignResult = await foreign.process(input());
    assert.equal(foreignResult.errorCode, "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH");
    assert.equal(foreignResult.directive, null);

    const ownershipError = new Error("ownership details");
    ownershipError.code = "ESCALATION_TICKET_OWNERSHIP_MISMATCH";
    const rejected = createEscalationPendingFollowUpService({
      escalationService: { async getTicket() { throw ownershipError; } },
    });
    const rejectedResult = await rejected.process(input());
    assert.equal(rejectedResult.errorCode, "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH");
    assert.equal(rejectedResult.nextStep, "safe_failure");
  });

  test("uses the persisted locale and never performs a lifecycle transition", async () => {
    const transitions = [];
    const service = createEscalationPendingFollowUpService({
      escalationService: {
        async getTicket() { return ticket("notified", 7); },
        async transitionTicket(command) { transitions.push(command); },
      },
    });
    const result = await service.process(input({ locale: "tr" }));
    assert.equal(result.directive.locale, "tr");
    assert.equal(result.directive.stateVersion, 7);
    assert.deepEqual(transitions, []);
  });

  test("returns a safe failure when the lifecycle read is unavailable", async () => {
    const events = [];
    const service = createEscalationPendingFollowUpService({
      escalationService: { async getTicket() { throw new Error("database details"); } },
      logger: { warn(event) { events.push(event); } },
    });
    const result = await service.process(input());
    assert.equal(result.nextStep, "safe_failure");
    assert.equal(result.errorCode, "ESCALATION_FOLLOW_UP_PERSISTENCE_FAILED");
    assert.doesNotMatch(JSON.stringify(events), /database details|phone|email|question/);
  });
});
