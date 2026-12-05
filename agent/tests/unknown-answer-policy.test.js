import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  UNKNOWN_ANSWER_POLICY_VERSION,
  unknownAnswerPolicyInputSchema,
  unknownAnswerPolicyResultSchema,
  validateUnknownAnswerPolicyInput,
} from "../../shared/contracts/unknownAnswerPolicy.js";
import { createIntentClassifier } from "../src/classification/classifier.js";
import { evaluateUnknownAnswerPolicy } from "../src/policies/unknownAnswerPolicy.js";

const conversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sourceTurnId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function classification(overrides = {}) {
  return {
    intent: "unknown",
    confidence: 0.1,
    source: "fallback",
    requiresClarification: true,
    reasonCodes: ["INSUFFICIENT_SIGNAL"],
    classifierVersion: "intent-classifier-v1",
    policyVersion: "intent-policy-v1",
    ...overrides,
  };
}

function input(overrides = {}) {
  return {
    conversationId,
    sourceTurnId,
    intentClassification: classification(),
    workflowContext: null,
    guidanceOutcome: null,
    language: "en",
    contentTrust: "customer_authored",
    ...overrides,
  };
}

describe("P7-T02 unknown-answer policy contracts", () => {
  test("accepts strict metadata input and bounded policy results", () => {
    const parsed = validateUnknownAnswerPolicyInput(input({ sourceWorkflowId: null, sourceRunId: null }));
    assert.equal(parsed.conversationId, conversationId);
    const result = evaluateUnknownAnswerPolicy(input());
    assert.equal(result.policyVersion, UNKNOWN_ANSWER_POLICY_VERSION);
    assert.deepEqual(Object.keys(result).sort(), ["action", "category", "nextStep", "policyVersion", "reasonCode"].sort());
    assert.doesNotThrow(() => unknownAnswerPolicyResultSchema.parse(result));
  });

  test("rejects raw customer payloads, arbitrary keys, and prototype-pollution attempts", () => {
    assert.throws(() => unknownAnswerPolicyInputSchema.parse({ ...input(), rawQuestion: "private question" }));
    assert.throws(() => validateUnknownAnswerPolicyInput(JSON.parse('{"conversationId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","sourceTurnId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","intentClassification":{"intent":"unknown","confidence":0.1,"source":"fallback","requiresClarification":true,"reasonCodes":["INSUFFICIENT_SIGNAL"],"classifierVersion":"intent-classifier-v1","policyVersion":"intent-policy-v1"},"__proto__":{"polluted":true}}')));
    assert.throws(() => unknownAnswerPolicyResultSchema.parse({ action: "escalate", category: "unknown", reasonCode: "UNSUPPORTED_QUESTION", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "complete_current_run", rawQuestion: "no" }));
  });
});

describe("P7-T02 deterministic eligibility", () => {
  test("does not escalate supported booking, status, or approved guidance", () => {
    assert.deepEqual(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "booking", confidence: 0.96, source: "rule", requiresClarification: false, reasonCodes: ["EXPLICIT_BOOKING_REQUEST"] }) })), {
      action: "do_not_escalate", category: null, reasonCode: "SUPPORTED_BOOKING", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "continue_workflow",
    });
    assert.deepEqual(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "status", confidence: 0.96, source: "rule", requiresClarification: false, reasonCodes: ["EXPLICIT_STATUS_REQUEST"] }) })), {
      action: "do_not_escalate", category: null, reasonCode: "SUPPORTED_STATUS", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "continue_workflow",
    });
    assert.deepEqual(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "repair_guidance", confidence: 0.9, source: "rule", requiresClarification: false, reasonCodes: ["REPAIR_GUIDANCE_REQUEST"] }), guidanceOutcome: { status: "answerable", source: "approved_guidance" } })), {
      action: "do_not_escalate", category: null, reasonCode: "SUPPORTED_GUIDANCE", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "continue_workflow",
    });
  });

  test("escalates a trusted unsupported question but clarifies ambiguity and low signal", () => {
    assert.deepEqual(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ confidence: 0.75, reasonCodes: ["UNSUPPORTED_QUESTION"] }) })), {
      action: "escalate", category: "unknown", reasonCode: "UNSUPPORTED_QUESTION", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "complete_current_run",
    });
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ reasonCodes: ["AMBIGUOUS_INTENT"] }) })).action, "clarify");
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ reasonCodes: ["MALFORMED_INPUT"] }) })).action, "clarify");
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ reasonCodes: ["INSUFFICIENT_SIGNAL"] }) })).action, "clarify");
  });

  test("treats explicit English and Turkish human requests as escalation evidence", async () => {
    const classifier = createIntentClassifier({ config: {
      enabled: true, modelEnabled: false, confidenceThreshold: 0.72, ambiguityMargin: 0.1, timeoutMs: 500,
      maxInputChars: 4_000, maxParts: 32, supportedLanguages: ["en", "tr"], classifierVersion: "intent-classifier-v1", policyVersion: "intent-policy-v1",
    } });
    function turn(text, languageHint) {
      return {
        id: sourceTurnId,
        conversationId,
        processingBatchId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        parts: [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", type: "text", sequence: 0, arrivalOrder: 0, arrivedAt: "2026-08-10T10:00:00.000Z", replyReference: null, metadata: {}, text }],
        createdAt: "2026-08-10T10:00:00.000Z", replyReference: null, languageHint, channel: "whatsapp", metadata: {},
      };
    }
    const english = await classifier.classify(turn("I want to speak to a person.", "en"));
    const turkish = await classifier.classify(turn("Birisiyle konuşmak istiyorum.", "tr"));
    for (const result of [english, turkish]) {
      assert.equal(result.intent, "human_help");
      assert.equal(evaluateUnknownAnswerPolicy(input({ language: result === turkish ? "tr" : "en", intentClassification: result })).action, "escalate");
    }
  });

  test("does not turn sentiment alone into human escalation, while safety can escalate safely", () => {
    assert.deepEqual(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "human_help", confidence: 0.84, source: "rule", requiresClarification: false, reasonCodes: ["CUSTOMER_FRUSTRATION"] }) })), {
      action: "clarify", category: null, reasonCode: "HUMAN_REQUEST_NOT_EXPLICIT", policyVersion: UNKNOWN_ANSWER_POLICY_VERSION, nextStep: "request_clarification",
    });
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "human_help", confidence: 0.96, source: "rule", requiresClarification: false, reasonCodes: ["SAFETY_CONCERN"] }) })).category, "unsupported");
  });

  test("uses trusted guidance fallback metadata without inspecting prose", () => {
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "repair_guidance", requiresClarification: false, reasonCodes: ["REPAIR_GUIDANCE_REQUEST"] }), guidanceOutcome: { status: "requires_escalation", reasonCodes: ["GUIDANCE_ESCALATION_REQUIRED"], source: "approved_policy" } })).action, "escalate");
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ intent: "repair_guidance", requiresClarification: false, reasonCodes: ["REPAIR_GUIDANCE_REQUEST"] }), guidanceOutcome: { status: "clarification_required", reasonCodes: ["GUIDANCE_OUTCOME_REQUIRED"], source: "trusted_guidance_directive" } })).action, "clarify");
  });

  test("denies prompt injection and security-boundary requests without creating authority", () => {
    for (const reasonCodes of [["PROMPT_INJECTION"], ["SECURITY_BOUNDARY"]]) {
      const result = evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ reasonCodes }) }));
      assert.equal(result.action, "do_not_escalate");
      assert.equal(result.nextStep, "safe_deny");
      assert.equal(result.category, null);
    }
  });

  test("does not escalate generated-only or unsupported-language evidence", () => {
    assert.equal(evaluateUnknownAnswerPolicy(input({ contentTrust: "generated_only", intentClassification: classification({ reasonCodes: ["UNSUPPORTED_QUESTION", "GENERATED_CONTENT_UNTRUSTED"] }) })).action, "clarify");
    assert.equal(evaluateUnknownAnswerPolicy(input({ intentClassification: classification({ reasonCodes: ["UNSUPPORTED_LANGUAGE"] }) })).action, "clarify");
  });
});
