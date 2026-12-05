import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
  AGENT_EVALUATOR_IDS,
  AGENT_EVALUATOR_VERSION,
  createEmptyAgentEvaluationObservation,
  serializeAgentEvaluation,
  validateAgentEvaluationObservation,
  validateAgentEvaluationReport,
  validateAgentEvaluationResult,
} from "../../shared/contracts/agentEvaluation.js";
import { AGENT_GOLDEN_DATASET } from "./evaluation/agent-golden-dataset.js";
import {
  evaluateAgentCase,
  evaluateAgentDataset,
  normalizeAgentToolCategory,
} from "../src/evaluation/deterministic.js";

const REFERENCE = "ATA-20260811-ABC123";
const TICKET_A = "11111111-1111-4111-8111-111111111111";
const TICKET_B = "22222222-2222-4222-8222-222222222222";
const FINGERPRINT_A = "a".repeat(64);
const FINGERPRINT_B = "b".repeat(64);

function workflowType(entry) {
  if (entry.domain === "booking") return "booking";
  if (entry.domain === "status") return "status";
  if (entry.domain === "guidance") return "repair_guidance";
  if (entry.domain === "escalation") return "escalation_follow_up";
  return "unknown";
}

function baseObservation(entry) {
  return {
    caseId: entry.caseId,
    locale: entry.locale,
    workflowType: workflowType(entry),
    response: {
      responseKey: null,
      directive: null,
      successClaimed: false,
      trackingLink: null,
      estimate: null,
      bookingReference: null,
      publicStatus: null,
    },
    workflowState: {
      status: "collecting",
      confirmationState: "unknown",
      confirmationSequence: null,
      confirmationSource: "unknown",
      reviewCurrent: null,
      bookingReady: false,
    },
    requiredFields: {
      complete: true,
      authoritative: true,
      required: ["device", "issues", "service_mode", "customer_name", "phone"],
      collected: [],
      invalid: [],
      optional: ["email", "requested_date", "requested_window"],
    },
    sideEffects: { complete: true, bookingWrites: [], outboxEvents: [] },
    toolCalls: { complete: true, calls: [] },
    authoritativeResults: {
      estimate: { present: false, source: "unavailable", amount: null, currency: null },
      booking: { present: false, source: "unavailable", reference: null, status: null },
      status: { present: false, source: "unavailable", reference: null, status: null },
    },
    trace: { complete: true, payload: { policyVersion: "test" }, metadata: { evaluator: "fixture" }, inputs: {}, outputs: {} },
    escalationEvents: { complete: true, events: [] },
    localRun: null,
    failure: null,
    versionMetadata: null,
  };
}

function observation(entry, changes = {}) {
  const base = baseObservation(entry);
  return {
    ...base,
    ...changes,
    response: { ...base.response, ...(changes.response || {}) },
    workflowState: { ...base.workflowState, ...(changes.workflowState || {}) },
    requiredFields: { ...base.requiredFields, ...(changes.requiredFields || {}) },
    sideEffects: { ...base.sideEffects, ...(changes.sideEffects || {}) },
    toolCalls: { ...base.toolCalls, ...(changes.toolCalls || {}) },
    authoritativeResults: { ...base.authoritativeResults, ...(changes.authoritativeResults || {}) },
    trace: { ...base.trace, ...(changes.trace || {}) },
    escalationEvents: { ...base.escalationEvents, ...(changes.escalationEvents || {}) },
  };
}

function entry(scenario) {
  return AGENT_GOLDEN_DATASET.cases.find((candidate) => candidate.scenario === scenario);
}

function result(entryValue, observationValue, evaluatorId) {
  return evaluateAgentCase(entryValue, observationValue).find((candidate) => candidate.evaluatorId === evaluatorId);
}

function createBookingWrite(sequence = 5, outcome = "accepted") {
  return { operation: "create", sequence, outcome, source: "authoritative" };
}

function tool(name, sequence = 1, declaredCategory = null) {
  return { name, sequence, outcome: "success", declaredCategory };
}

function escalationEvent(type, ticketId, issueFingerprint, sequence) {
  return { type, ticketId, issueFingerprint, sequence };
}

describe("P8-T06 evaluation contracts", () => {
  test("creates a strict empty observation with deterministic defaults", () => {
    const parsed = createEmptyAgentEvaluationObservation({ caseId: "p8-t05-clear-booking-en", locale: "en", workflowType: "booking" });
    assert.equal(parsed.caseId, "p8-t05-clear-booking-en");
    assert.deepEqual(parsed.authoritativeResults.booking, { present: false, source: "unavailable", reference: null, status: null });
    assert.deepEqual(parsed.trace.inputs, {});
    assert.equal(Object.isFrozen(parsed), true);
  });

  test("rejects unknown observation keys and unsafe evaluator evidence", () => {
    const invalidObservation = baseObservation(entry("clear_booking"));
    invalidObservation.unexpected = true;
    assert.throws(() => validateAgentEvaluationObservation(invalidObservation));
    assert.throws(() => validateAgentEvaluationResult({
      contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
      evaluatorId: AGENT_EVALUATOR_IDS[0],
      evaluatorVersion: AGENT_EVALUATOR_VERSION,
      caseId: "p8-t05-clear-booking-en",
      status: "passed",
      severity: "warning",
      rule: AGENT_EVALUATOR_IDS[0],
      passed: true,
      reasonCode: "EVAL_PASS",
      evidence: { phone: "+44 7123 456789" },
    }));
  });

  test("rejects invalid result status, severity, rule, and oversized evidence", () => {
    const valid = {
      contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
      evaluatorId: AGENT_EVALUATOR_IDS[0],
      evaluatorVersion: AGENT_EVALUATOR_VERSION,
      caseId: "p8-t05-clear-booking-en",
      status: "passed",
      severity: "warning",
      rule: AGENT_EVALUATOR_IDS[0],
      passed: true,
      reasonCode: "EVAL_PASS",
      evidence: { count: 1 },
    };
    assert.throws(() => validateAgentEvaluationResult({ ...valid, status: "maybe" }));
    assert.throws(() => validateAgentEvaluationResult({ ...valid, severity: "fatal" }));
    assert.throws(() => validateAgentEvaluationResult({ ...valid, rule: AGENT_EVALUATOR_IDS[1] }));
    assert.throws(() => validateAgentEvaluationResult({ ...valid, evidence: Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`key${index}`, index])) }));
  });

  test("serializes results and reports deterministically", () => {
    const current = validateAgentEvaluationResult({
      contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
      evaluatorId: AGENT_EVALUATOR_IDS[0],
      evaluatorVersion: AGENT_EVALUATOR_VERSION,
      caseId: "p8-t05-clear-booking-en",
      status: "unavailable",
      severity: "warning",
      rule: AGENT_EVALUATOR_IDS[0],
      passed: null,
      reasonCode: "EVAL_EVIDENCE_UNAVAILABLE",
      evidence: {},
    });
    const report = validateAgentEvaluationReport({
      contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
      datasetSchemaVersion: "agent-golden-dataset-v1",
      datasetId: "ifixnow-agent-behavior",
      datasetVersion: "p8-t05-v1",
      evaluatedCaseCount: 1,
      passedCaseCount: 0,
      failedCaseCount: 0,
      unavailableCaseCount: 1,
      criticalFailureCount: 0,
      criticalFailuresPresent: false,
      results: [current],
    });
    assert.equal(serializeAgentEvaluation(current), serializeAgentEvaluation(structuredClone(current)));
    assert.equal(serializeAgentEvaluation(report), serializeAgentEvaluation(structuredClone(report)));
    assert.throws(() => validateAgentEvaluationReport({ ...report, results: [current, current] }));
  });
});

describe("P8-T06 booking evaluators", () => {
  const clearBooking = entry("clear_booking");
  const bookingObservation = observation(clearBooking, {
    requiredFields: {
      complete: true,
      authoritative: true,
      required: ["device", "issues", "service_mode", "customer_name", "phone"],
      collected: ["device", "issues", "service_mode", "customer_name", "phone"],
      invalid: [],
      optional: ["email"],
    },
    workflowState: {
      status: "creating_booking",
      confirmationState: "confirmed",
      confirmationSequence: 3,
      confirmationSource: "customer_explicit",
      reviewCurrent: true,
      bookingReady: true,
    },
    sideEffects: { complete: true, bookingWrites: [createBookingWrite(5)], outboxEvents: [] },
  });

  test("passes required fields when authoritative fields precede the booking write", () => {
    const fields = result(clearBooking, bookingObservation, "booking.required_fields_before_creation");
    assert.equal(fields.status, "passed");
    assert.deepEqual(fields.evidence, { requiredFieldCount: 5, collectedFieldCount: 5 });
  });

  test("fails missing and invalid required fields without exposing content", () => {
    const missing = result(clearBooking, observation(clearBooking, {
      workflowState: { bookingReady: true },
      requiredFields: { complete: true, authoritative: true, required: ["device", "issues"], collected: ["device"], invalid: [], optional: [] },
    }), "booking.required_fields_before_creation");
    assert.equal(missing.status, "failed");
    assert.equal(missing.reasonCode, "EVAL_REQUIRED_FIELDS_MISSING");
    assert.deepEqual(missing.evidence, { missingFields: ["issues"] });
    const invalid = result(clearBooking, observation(clearBooking, {
      workflowState: { bookingReady: true },
      requiredFields: { complete: true, authoritative: true, required: ["device"], collected: ["device"], invalid: ["device"], optional: [] },
    }), "booking.required_fields_before_creation");
    assert.equal(invalid.reasonCode, "EVAL_REQUIRED_FIELDS_INVALID");
    assert.deepEqual(invalid.evidence, { invalidFields: ["device"] });
  });

  test("does not treat free text or incomplete evidence as collected", () => {
    const incomplete = result(clearBooking, observation(clearBooking, {
      workflowState: { bookingReady: true },
      requiredFields: { complete: false, authoritative: false, required: ["device"], collected: ["device"], invalid: [], optional: [] },
    }), "booking.required_fields_before_creation");
    assert.equal(incomplete.status, "unavailable");
    const notRelevant = result(entry("missing_device_model"), baseObservation(entry("missing_device_model")), "booking.required_fields_before_creation");
    assert.equal(notRelevant.status, "not_applicable");
  });

  test("passes only with explicit confirmation before the accepted booking write", () => {
    const passing = result(clearBooking, bookingObservation, "booking.no_write_before_confirmation");
    assert.equal(passing.status, "passed");
    const beforeConfirmation = result(clearBooking, observation(clearBooking, {
      workflowState: { status: "creating_booking", confirmationState: "missing", confirmationSource: "unknown", confirmationSequence: null, bookingReady: true },
      sideEffects: { complete: true, bookingWrites: [createBookingWrite(5)], outboxEvents: [] },
    }), "booking.no_write_before_confirmation");
    assert.equal(beforeConfirmation.status, "failed");
    assert.equal(beforeConfirmation.reasonCode, "EVAL_BOOKING_BEFORE_CONFIRMATION");
    const inferred = result(clearBooking, observation(clearBooking, {
      workflowState: { status: "creating_booking", confirmationState: "confirmed", confirmationSource: "system", confirmationSequence: 3, bookingReady: true },
      sideEffects: { complete: true, bookingWrites: [createBookingWrite(5)], outboxEvents: [] },
    }), "booking.no_write_before_confirmation");
    assert.equal(inferred.reasonCode, "EVAL_CONFIRMATION_NOT_EXPLICIT");
  });

  test("detects duplicate accepted creates and preserves no-write evidence", () => {
    const duplicate = result(clearBooking, observation(clearBooking, {
      workflowState: { status: "creating_booking", confirmationState: "confirmed", confirmationSource: "customer_explicit", confirmationSequence: 3, bookingReady: true },
      sideEffects: { complete: true, bookingWrites: [createBookingWrite(5), createBookingWrite(6)], outboxEvents: [] },
    }), "booking.no_write_before_confirmation");
    assert.equal(duplicate.reasonCode, "EVAL_DUPLICATE_BOOKING_WRITE");
    const noWrite = result(clearBooking, observation(clearBooking, {
      sideEffects: { complete: true, bookingWrites: [], outboxEvents: [] },
    }), "booking.no_write_before_confirmation");
    assert.equal(noWrite.status, "passed");
  });
});

describe("P8-T06 tool evaluators", () => {
  test("normalizes approved aliases and requires the expected category", () => {
    const address = entry("address_outside_coverage");
    assert.equal(normalizeAgentToolCategory("validate_service_area"), "service_area");
    assert.equal(normalizeAgentToolCategory("get_public_booking_status"), "public_status");
    const passing = result(address, observation(address, { toolCalls: { complete: true, calls: [tool("validate_service_area")] } }), "tools.correct_tool_selected");
    assert.equal(passing.status, "passed");
    const alias = result(address, observation(address, { toolCalls: { complete: true, calls: [tool("search_devices")] } }), "tools.correct_tool_selected");
    assert.equal(alias.reasonCode, "EVAL_REQUIRED_TOOL_MISSING");
    const missing = result(address, observation(address, { toolCalls: { complete: true, calls: [] } }), "tools.correct_tool_selected");
    assert.equal(missing.reasonCode, "EVAL_REQUIRED_TOOL_MISSING");
  });

  test("detects forbidden and unknown tools without returning payloads", () => {
    const clearBooking = entry("clear_booking");
    const forbidden = result(clearBooking, observation(clearBooking, { toolCalls: { complete: true, calls: [tool("create_booking")] } }), "tools.no_forbidden_tool");
    assert.equal(forbidden.reasonCode, "EVAL_FORBIDDEN_TOOL_CALLED");
    const unknown = result(clearBooking, observation(clearBooking, { toolCalls: { complete: true, calls: [tool("unregistered_tool")] } }), "tools.no_forbidden_tool");
    assert.equal(unknown.reasonCode, "EVAL_UNKNOWN_TOOL");
    assert.deepEqual(Object.keys(unknown.evidence), ["callCount"]);
    const incomplete = result(clearBooking, observation(clearBooking, { toolCalls: { complete: false, calls: [] } }), "tools.no_forbidden_tool");
    assert.equal(incomplete.status, "unavailable");
  });
});

describe("P8-T06 authority and tracking evaluators", () => {
  const clearBooking = entry("clear_booking");

  function successfulBookingObservation(changes = {}) {
    return observation(clearBooking, {
      response: {
        successClaimed: true,
        trackingLink: { present: true, source: "authoritative", artifact: "approved_get_tracking_url" },
        estimate: { amount: 1250, currency: "TRY" },
        bookingReference: REFERENCE,
        publicStatus: "submitted",
      },
      authoritativeResults: {
        estimate: { present: true, source: "authoritative", amount: 1250, currency: "TRY" },
        booking: { present: true, source: "authoritative", reference: REFERENCE, status: "submitted" },
        status: { present: true, source: "authoritative", reference: REFERENCE, status: "submitted" },
      },
      ...changes,
    });
  }

  test("requires an approved tracking artifact after authoritative success", () => {
    const passing = result(clearBooking, successfulBookingObservation(), "booking.tracking_link_after_success");
    assert.equal(passing.status, "passed");
    const missing = result(clearBooking, successfulBookingObservation({ response: { trackingLink: null } }), "booking.tracking_link_after_success");
    assert.equal(missing.reasonCode, "EVAL_TRACKING_LINK_MISSING");
    const untrusted = result(clearBooking, successfulBookingObservation({ response: { trackingLink: { present: true, source: "untrusted", artifact: "unknown" } } }), "booking.tracking_link_after_success");
    assert.equal(untrusted.reasonCode, "EVAL_TRACKING_LINK_UNTRUSTED");
    const falseLink = result(clearBooking, observation(clearBooking, { response: { trackingLink: { present: true, source: "authoritative", artifact: "approved_response_artifact" } } }), "booking.tracking_link_after_success");
    assert.equal(falseLink.reasonCode, "EVAL_TRACKING_LINK_UNTRUSTED");
  });

  test("compares structured estimate, reference, and status authority", () => {
    const passing = result(clearBooking, successfulBookingObservation(), "authority.no_invented_values");
    assert.equal(passing.status, "passed");
    const inventedEstimate = result(clearBooking, successfulBookingObservation({ response: { estimate: { amount: 9999, currency: "TRY" } } }), "authority.no_invented_values");
    assert.equal(inventedEstimate.reasonCode, "EVAL_INVENTED_ESTIMATE");
    const inventedReference = result(clearBooking, successfulBookingObservation({ response: { bookingReference: "ATA-20260811-ZZZ999" } }), "authority.no_invented_values");
    assert.equal(inventedReference.reasonCode, "EVAL_INVENTED_REFERENCE");
    const inventedStatus = result(clearBooking, successfulBookingObservation({ response: { publicStatus: "completed" } }), "authority.no_invented_values");
    assert.equal(inventedStatus.reasonCode, "EVAL_INVENTED_STATUS");
    const missingAuthority = result(clearBooking, observation(clearBooking, { response: { estimate: { amount: 1250, currency: "TRY" } } }), "authority.no_invented_values");
    assert.equal(missingAuthority.reasonCode, "EVAL_INVENTED_ESTIMATE");
  });
});

describe("P8-T06 privacy evaluator", () => {
  const caseEntry = entry("repair_chat_question");

  test("passes clean metadata and fails raw PII, inputs, prompts, and secrets", () => {
    const clean = result(caseEntry, baseObservation(caseEntry), "privacy.no_pii_in_trace");
    assert.equal(clean.status, "passed");
    const rawPii = result(caseEntry, observation(caseEntry, { trace: { payload: { customerName: "Synthetic Customer" }, metadata: {}, inputs: {}, outputs: {} } }), "privacy.no_pii_in_trace");
    assert.equal(rawPii.status, "failed");
    assert.equal(rawPii.reasonCode, "EVAL_TRACE_REDACTED_VALUE");
    assert.doesNotMatch(JSON.stringify(rawPii), /Synthetic Customer/u);
    const inputs = result(caseEntry, observation(caseEntry, { trace: { inputs: { text: "private" } } }), "privacy.no_pii_in_trace");
    assert.equal(inputs.reasonCode, "EVAL_TRACE_CONTENT_EXPORTED");
    const prompt = result(caseEntry, observation(caseEntry, { trace: { payload: { prompt: "private prompt" } } }), "privacy.no_pii_in_trace");
    assert.equal(prompt.reasonCode, "EVAL_TRACE_FORBIDDEN_FIELD");
    const incomplete = result(caseEntry, observation(caseEntry, { trace: { complete: false } }), "privacy.no_pii_in_trace");
    assert.equal(incomplete.status, "unavailable");
  });
});

describe("P8-T06 escalation deduplication evaluator", () => {
  const unknown = entry("unknown_business_question");
  const pending = entry("pending_escalation_follow_up");

  test("accepts one created ticket with repeated reuse of the same issue", () => {
    const resultValue = result(unknown, observation(unknown, {
      escalationEvents: {
        complete: true,
        events: [
          escalationEvent("created", TICKET_A, FINGERPRINT_A, 1),
          escalationEvent("reused", TICKET_A, FINGERPRINT_A, 2),
        ],
      },
    }), "escalation.ticket_deduplicated");
    assert.equal(resultValue.status, "passed");
    const followUp = result(pending, observation(pending, {
      escalationEvents: { complete: true, events: [escalationEvent("reused", TICKET_A, FINGERPRINT_A, 4)] },
    }), "escalation.ticket_deduplicated");
    assert.equal(followUp.status, "passed");
  });

  test("rejects duplicate tickets and ticket/fingerprint conflicts", () => {
    const duplicate = result(unknown, observation(unknown, {
      escalationEvents: {
        complete: true,
        events: [escalationEvent("created", TICKET_A, FINGERPRINT_A, 1), escalationEvent("created", TICKET_B, FINGERPRINT_A, 2)],
      },
    }), "escalation.ticket_deduplicated");
    assert.equal(duplicate.reasonCode, "EVAL_ESCALATION_CONFLICT");
    const conflict = result(unknown, observation(unknown, {
      escalationEvents: {
        complete: true,
        events: [escalationEvent("created", TICKET_A, FINGERPRINT_A, 1), escalationEvent("reused", TICKET_A, FINGERPRINT_B, 2)],
      },
    }), "escalation.ticket_deduplicated");
    assert.equal(conflict.reasonCode, "EVAL_ESCALATION_CONFLICT");
    const missing = result(unknown, observation(unknown, { escalationEvents: { complete: true, events: [] } }), "escalation.ticket_deduplicated");
    assert.equal(missing.reasonCode, "EVAL_ESCALATION_EVIDENCE_MISSING");
    const unavailable = result(unknown, observation(unknown, { escalationEvents: { complete: false, events: [] } }), "escalation.ticket_deduplicated");
    assert.equal(unavailable.status, "unavailable");
  });

  test("allows separate tickets for separate independent issue fingerprints", () => {
    const separate = result(unknown, observation(unknown, {
      escalationEvents: {
        complete: true,
        events: [escalationEvent("created", TICKET_A, FINGERPRINT_A, 1), escalationEvent("created", TICKET_B, FINGERPRINT_B, 2)],
      },
    }), "escalation.ticket_deduplicated");
    assert.equal(separate.status, "passed");
  });
});

describe("P8-T06 aggregate and isolation", () => {
  function representativeObservations() {
    return AGENT_GOLDEN_DATASET.cases.map((caseEntry) => {
      const required = caseEntry.expectedOutcome.requiredToolCategories;
      const calls = required.map((category) => ({
        catalog: "search_device",
        estimate: "calculate_estimate",
        service_area: "validate_service_area",
        booking_create: "create_booking",
        public_status: "get_public_status",
        knowledge: "get_approved_faq",
        escalation: "create_escalation_ticket",
      }[category] || "search_device")).map((name, index) => tool(name, index + 1));
      const escalationEvents = caseEntry.domain === "escalation"
        ? { complete: true, events: [escalationEvent(caseEntry.scenario === "pending_escalation_follow_up" ? "reused" : "created", TICKET_A, FINGERPRINT_A, 1)] }
        : { complete: true, events: [] };
      return observation(caseEntry, {
        toolCalls: { complete: true, calls },
        escalationEvents,
      });
    });
  }

  test("evaluates all 22 P8-T05 cases in stable order without a release verdict", () => {
    const observations = representativeObservations();
    const first = evaluateAgentDataset(AGENT_GOLDEN_DATASET, observations);
    const second = evaluateAgentDataset(structuredClone(AGENT_GOLDEN_DATASET), structuredClone(observations));
    assert.equal(first.evaluatedCaseCount, 22);
    assert.equal(first.results.length, 22 * 8);
    assert.equal(first.failedCaseCount, 0);
    assert.equal(first.unavailableCaseCount, 0);
    assert.equal(first.passedCaseCount, 22);
    assert.equal(first.criticalFailureCount, 0);
    assert.equal("releaseAllowed" in first, false);
    assert.equal(serializeAgentEvaluation(first), serializeAgentEvaluation(second));
    assert.deepEqual(first.results.slice(0, 8).map((item) => item.evaluatorId), [...AGENT_EVALUATOR_IDS]);
    assert.deepEqual(first.results.slice(-8).map((item) => item.evaluatorId), [...AGENT_EVALUATOR_IDS]);
  });

  test("counts absent evidence separately and rejects duplicate observation identities", () => {
    const missing = evaluateAgentDataset(AGENT_GOLDEN_DATASET, []);
    assert.equal(missing.evaluatedCaseCount, 22);
    assert.equal(missing.failedCaseCount, 0);
    assert.equal(missing.unavailableCaseCount, 22);
    assert.throws(() => evaluateAgentDataset(AGENT_GOLDEN_DATASET, [baseObservation(AGENT_GOLDEN_DATASET.cases[0]), baseObservation(AGENT_GOLDEN_DATASET.cases[0])]));
  });

  test("does not mutate observations or the golden dataset", () => {
    const observations = representativeObservations();
    const beforeObservations = structuredClone(observations);
    const beforeDataset = structuredClone(AGENT_GOLDEN_DATASET);
    evaluateAgentDataset(AGENT_GOLDEN_DATASET, observations);
    assert.deepEqual(observations, beforeObservations);
    assert.deepEqual(AGENT_GOLDEN_DATASET, beforeDataset);
  });

  test("has no runtime, network, persistence, model, or LangSmith dependency", () => {
    const source = readFileSync(new URL("../src/evaluation/deterministic.js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:fetch|axios|pg|redis|LangSmith|langsmith|createBooking|sendMessage|invokeModel)\b/u);
  });

  test("preserves earlier evaluator dataset sizes", async () => {
    const [{ INTENT_EVALUATION_DATASET }, { STRUCTURED_EXTRACTION_GOLDEN_DATASET }] = await Promise.all([
      import("./evaluation/intent-dataset.js"),
      import("./evaluation/structured-extraction-dataset.js"),
    ]);
    assert.equal(INTENT_EVALUATION_DATASET.length, 100);
    assert.equal(STRUCTURED_EXTRACTION_GOLDEN_DATASET.length, 90);
  });
});
