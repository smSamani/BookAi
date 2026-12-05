import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  normalizeTicketQuestionText,
  ticketDeduplicationRequestSchema,
  validateTicketDeduplicationRequest,
} from "../../shared/contracts/ticketDeduplication.js";
import { createTicketDeduplicationService } from "../services/ticketDeduplicationService.js";
import { createTicketQuestionFingerprint } from "../services/ticketQuestionFingerprint.js";

const conversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sourceTurnId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const fingerprint = createTicketQuestionFingerprint({ question: "What is the status of my repair?", category: "unknown", language: "en" });

function request(overrides = {}) {
  return {
    conversationId,
    sourceTurnId,
    intentClassification: {
      intent: "unknown",
      confidence: 0.8,
      source: "fallback",
      requiresClarification: true,
      reasonCodes: ["UNSUPPORTED_QUESTION"],
      classifierVersion: "intent-classifier-v1",
      policyVersion: "intent-policy-v1",
    },
    workflowContext: "booking",
    guidanceOutcome: null,
    language: "en",
    contentTrust: "customer_authored",
    normalizedQuestionFingerprint: fingerprint,
    ...overrides,
  };
}

describe("P7-T03 ticket deduplication", () => {
  test("normalizes only bounded question text and produces stable category/language fingerprints", () => {
    assert.equal(normalizeTicketQuestionText("  WHAT is the status of my repair?!  ", { language: "en" }), "what is the status of my repair");
    assert.equal(
      createTicketQuestionFingerprint({ question: "What is the status of my repair?", category: "unknown", language: "en" }),
      createTicketQuestionFingerprint({ question: " what is the status of my repair! ", category: "unknown", language: "en" }),
    );
    assert.notEqual(
      createTicketQuestionFingerprint({ question: "What is the status of my repair?", category: "unknown", language: "en" }),
      createTicketQuestionFingerprint({ question: "What is the status of my repair?", category: "unknown", language: "tr" }),
    );
  });

  test("accepts only an opaque fingerprint and rejects raw question or arbitrary keys", () => {
    assert.doesNotThrow(() => validateTicketDeduplicationRequest(request()));
    assert.throws(() => ticketDeduplicationRequestSchema.parse({ ...request(), question: "raw customer question" }));
    assert.throws(() => ticketDeduplicationRequestSchema.parse({ ...request(), normalizedQuestionFingerprint: "not-a-fingerprint" }));
    const polluted = request();
    Object.defineProperty(polluted, "__proto__", { value: { ticketId: "forbidden" }, enumerable: true });
    assert.throws(() => validateTicketDeduplicationRequest(polluted));
  });

  test("keeps supported and clarification outcomes out of ticket persistence", async () => {
    let calls = 0;
    const service = createTicketDeduplicationService({
      unknownAnswerEscalation: {
        async process() {
          calls += 1;
          return {
            policy: { action: "clarify", category: null, reasonCode: "INSUFFICIENT_SIGNAL", policyVersion: "unknown-answer-policy-v1", nextStep: "request_clarification" },
            created: false,
            ticket: null,
            nextStep: "request_clarification",
            errorCode: null,
          };
        },
      },
    });
    const result = await service.process(request());
    assert.equal(result.created, false);
    assert.equal(result.deduplicated, false);
    assert.equal(result.ticket, null);
    assert.equal(calls, 1);
  });

  test("maps a new ticket and a reused active ticket without accepting caller-selected state", async () => {
    let reused = false;
    const notifications = [];
    const service = createTicketDeduplicationService({
      notificationService: {
        schedule(input) {
          notifications.push(input);
          return Promise.resolve({ outcome: "scheduled" });
        },
      },
      unknownAnswerEscalation: {
        async process() {
          return {
            policy: { action: "escalate", category: "unknown", reasonCode: "UNSUPPORTED_QUESTION", policyVersion: "unknown-answer-policy-v1", nextStep: "complete_current_run" },
            created: !reused,
            ticket: { ticketId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", status: "pending", stateVersion: 1, duplicate: reused },
            nextStep: "complete_current_run",
            errorCode: null,
          };
        },
      },
    });
    const first = await service.process(request());
    reused = true;
    const second = await service.process(request({ sourceTurnId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }));
    assert.equal(first.created, true);
    assert.equal(first.deduplicated, false);
    assert.equal(second.created, false);
    assert.equal(second.deduplicated, true);
    assert.equal(second.ticket.ticketId, first.ticket.ticketId);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].ticketId, first.ticket.ticketId);
  });

  test("does not block the customer run on Telegram notification scheduling", async () => {
    let releaseSchedule;
    let scheduleStarted = false;
    const schedule = new Promise((resolve) => { releaseSchedule = resolve; });
    const service = createTicketDeduplicationService({
      notificationService: {
        schedule() {
          scheduleStarted = true;
          return schedule;
        },
      },
      unknownAnswerEscalation: {
        async process() {
          return {
            policy: { action: "escalate", category: "unknown", reasonCode: "UNSUPPORTED_QUESTION", policyVersion: "unknown-answer-policy-v1", nextStep: "complete_current_run" },
            created: true,
            ticket: { ticketId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", status: "pending", stateVersion: 1, duplicate: false },
            nextStep: "complete_current_run",
            errorCode: null,
          };
        },
      },
    });
    const result = await service.process(request());
    assert.equal(result.nextStep, "complete_current_run");
    assert.equal(scheduleStarted, true);
    releaseSchedule({ outcome: "scheduled" });
    await schedule;
  });
});
