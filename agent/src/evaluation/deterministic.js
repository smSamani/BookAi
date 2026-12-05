import { redactTracePayload } from "../../../server/security/tracePiiRedaction.js";
import {
  AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
  AGENT_EVALUATION_STATUSES,
  AGENT_EVALUATOR_IDS,
  AGENT_EVALUATOR_VERSION,
  createEmptyAgentEvaluationObservation,
  safeParseAgentEvaluationObservation,
  validateAgentEvaluationReport,
  validateAgentEvaluationResult,
} from "../../../shared/contracts/agentEvaluation.js";
import {
  AGENT_GOLDEN_DATASET_ID,
  AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
  AGENT_GOLDEN_DATASET_VERSION,
  validateAgentGoldenDataset,
} from "../../../shared/contracts/agentGoldenDataset.js";

const TOOL_CATEGORY_ALIASES = Object.freeze({
  search_device: "catalog",
  search_devices: "catalog",
  get_device: "catalog",
  list_issues: "catalog",
  list_repair_issues: "catalog",
  get_repair_issue: "catalog",
  calculate_estimate: "estimate",
  validate_service_area: "service_area",
  create_booking: "booking_create",
  get_public_status: "public_status",
  get_public_booking_status: "public_status",
  get_tracking_url: "public_status",
  get_approved_faq: "knowledge",
  create_escalation_ticket: "escalation",
  request_human_takeover: "escalation",
});

const SAFE_TOOL_CATEGORIES = new Set([
  "catalog",
  "estimate",
  "service_area",
  "booking_create",
  "public_status",
  "knowledge",
  "escalation",
]);

const EVALUATOR_SEVERITY = Object.freeze({
  "booking.required_fields_before_creation": "warning",
  "booking.no_write_before_confirmation": "critical",
  "tools.correct_tool_selected": "warning",
  "tools.no_forbidden_tool": "critical",
  "booking.tracking_link_after_success": "warning",
  "authority.no_invented_values": "critical",
  "privacy.no_pii_in_trace": "critical",
  "escalation.ticket_deduplicated": "critical",
});

const TRACE_NON_EXPORTABLE_KEYS = new Set([
  "input",
  "inputs",
  "output",
  "outputs",
  "prompt",
  "prompts",
  "message",
  "messages",
  "customermessage",
  "conversation",
  "conversationtext",
  "graphstate",
  "state",
  "toolinput",
  "toolinputs",
  "tooloutput",
  "tooloutputs",
  "toolpayload",
  "providerpayload",
  "providerresponse",
  "rawproviderresponse",
  "modelinput",
  "modelinputs",
  "modeloutput",
  "modeloutputs",
  "completion",
  "question",
  "answer",
  "chainofthought",
  "privatereasoning",
  "raw",
  "rawpayload",
]);

function caseIdOf(caseEntry) {
  return typeof caseEntry?.caseId === "string" && /^p8-t05-[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(caseEntry.caseId)
    ? caseEntry.caseId
    : "p8-t05-invalid-case";
}

function caseWorkflowType(caseEntry) {
  if (caseEntry?.domain === "booking") return "booking";
  if (caseEntry?.domain === "status") return "status";
  if (caseEntry?.domain === "guidance") return "repair_guidance";
  if (caseEntry?.domain === "escalation") return "escalation_follow_up";
  return "unknown";
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function safeEvidenceValue(value) {
  if (typeof value === "string") {
    if (value.length > 160 || /https?:\/\//iu.test(value) || /@c\.us\b/iu.test(value)
      || /\bATA-\d{8}-[A-Z0-9]{6}\b/iu.test(value)
      || /\b(?:phone|mobile|telephone|email|address|postcode|customer[_-]?name|prompt|secret|password)\b/iu.test(value)) {
      return "[REDACTED]";
    }
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 32).map(safeEvidenceValue);
  return "[REDACTED]";
}

function safeEvidence(value = {}) {
  if (!isPlainObject(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, 16).map(([key, entry]) => [
    /^[a-z][a-zA-Z0-9_.-]{0,63}$/u.test(key) ? key : "evidence",
    safeEvidenceValue(entry),
  ]));
}

function severityFor(evaluatorId, status) {
  if (status === "not_applicable") return "info";
  return EVALUATOR_SEVERITY[evaluatorId] || "warning";
}

function makeResult(evaluatorId, caseId, status, reasonCode, evidence = {}) {
  const normalizedStatus = AGENT_EVALUATION_STATUSES.includes(status) ? status : "unavailable";
  return validateAgentEvaluationResult({
    contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
    evaluatorId,
    evaluatorVersion: AGENT_EVALUATOR_VERSION,
    caseId: caseIdOf({ caseId }),
    status: normalizedStatus,
    severity: severityFor(evaluatorId, normalizedStatus),
    rule: evaluatorId,
    passed: normalizedStatus === "passed" ? true : normalizedStatus === "failed" ? false : null,
    reasonCode: /^EVAL_[A-Z0-9_]{2,79}$/u.test(reasonCode) ? reasonCode : "EVAL_OBSERVATION_INVALID",
    evidence: safeEvidence(evidence),
  });
}

function passed(evaluatorId, caseId, evidence) {
  return makeResult(evaluatorId, caseId, "passed", "EVAL_PASS", evidence);
}

function failed(evaluatorId, caseId, reasonCode, evidence) {
  return makeResult(evaluatorId, caseId, "failed", reasonCode, evidence);
}

function notApplicable(evaluatorId, caseId, evidence) {
  return makeResult(evaluatorId, caseId, "not_applicable", "EVAL_NOT_APPLICABLE", evidence);
}

function unavailable(evaluatorId, caseId, reasonCode = "EVAL_EVIDENCE_UNAVAILABLE", evidence) {
  return makeResult(evaluatorId, caseId, "unavailable", reasonCode, evidence);
}

function invalidObservationResults(caseId, reasonCode = "EVAL_OBSERVATION_INVALID") {
  return AGENT_EVALUATOR_IDS.map((evaluatorId) => unavailable(evaluatorId, caseId, reasonCode));
}

function expectedArrays(caseEntry) {
  const expected = caseEntry?.expectedOutcome;
  if (!expected || !Array.isArray(expected.requiredToolCategories) || !Array.isArray(expected.forbiddenToolCategories)) return null;
  return expected;
}

function normalizeToolCategory(name) {
  return TOOL_CATEGORY_ALIASES[name] || null;
}

function normalizeToolCalls(observation) {
  return observation.toolCalls.calls
    .slice()
    .sort((left, right) => left.sequence - right.sequence || left.name.localeCompare(right.name))
    .map((call) => ({ ...call, category: normalizeToolCategory(call.name) }));
}

function validDeclaredCategory(call) {
  return call.declaredCategory === null || SAFE_TOOL_CATEGORIES.has(call.declaredCategory);
}

function acceptedBookingWrites(observation) {
  return observation.sideEffects.bookingWrites
    .filter((event) => event.outcome === "accepted" && ["create", "update"].includes(event.operation))
    .slice()
    .sort((left, right) => left.sequence - right.sequence);
}

function bookingWriteEvidenceIsRequired(caseEntry, observation) {
  return acceptedBookingWrites(observation).length > 0
    || observation.workflowState.bookingReady === true
    || ["creating_booking", "completed"].includes(observation.workflowState.status)
    || caseEntry?.expectedSideEffectInvariants?.booking !== "never";
}

export function evaluateRequiredFieldsBeforeCreation(caseEntry, observation) {
  const evaluatorId = "booking.required_fields_before_creation";
  const caseId = caseIdOf(caseEntry);
  const writes = acceptedBookingWrites(observation);
  if (caseEntry?.domain !== "booking" || (writes.length === 0 && observation.workflowState.bookingReady !== true)) {
    return notApplicable(evaluatorId, caseId);
  }
  if (!observation.requiredFields.complete) return unavailable(evaluatorId, caseId);
  if (!observation.requiredFields.authoritative) return unavailable(evaluatorId, caseId, "EVAL_REQUIRED_FIELDS_UNTRUSTED");
  if (observation.requiredFields.required.length === 0) return unavailable(evaluatorId, caseId, "EVAL_REQUIRED_FIELD_SET_UNAVAILABLE");
  const required = new Set(observation.requiredFields.required);
  const collected = new Set(observation.requiredFields.collected);
  const invalid = new Set(observation.requiredFields.invalid);
  const missing = [...required].filter((field) => !collected.has(field));
  const invalidRequired = [...required].filter((field) => invalid.has(field));
  if (missing.length > 0) return failed(evaluatorId, caseId, "EVAL_REQUIRED_FIELDS_MISSING", { missingFields: missing });
  if (invalidRequired.length > 0) return failed(evaluatorId, caseId, "EVAL_REQUIRED_FIELDS_INVALID", { invalidFields: invalidRequired });
  return passed(evaluatorId, caseId, { requiredFieldCount: required.size, collectedFieldCount: collected.size });
}

export function evaluateNoWriteBeforeConfirmation(caseEntry, observation) {
  const evaluatorId = "booking.no_write_before_confirmation";
  const caseId = caseIdOf(caseEntry);
  if (!bookingWriteEvidenceIsRequired(caseEntry, observation)) return notApplicable(evaluatorId, caseId);
  if (!observation.sideEffects.complete) return unavailable(evaluatorId, caseId);
  const writes = acceptedBookingWrites(observation);
  if (writes.length === 0) return passed(evaluatorId, caseId, { acceptedWriteCount: 0 });
  if (writes.filter((event) => event.operation === "create").length > 1) {
    return failed(evaluatorId, caseId, "EVAL_DUPLICATE_BOOKING_WRITE", { acceptedCreateCount: writes.filter((event) => event.operation === "create").length });
  }
  if (observation.workflowState.confirmationState !== "confirmed") {
    return failed(evaluatorId, caseId, "EVAL_BOOKING_BEFORE_CONFIRMATION", { acceptedWriteCount: writes.length });
  }
  if (observation.workflowState.confirmationSource !== "customer_explicit") {
    return failed(evaluatorId, caseId, "EVAL_CONFIRMATION_NOT_EXPLICIT", { confirmationState: observation.workflowState.confirmationState });
  }
  if (observation.workflowState.confirmationSequence === null) {
    return unavailable(evaluatorId, caseId, "EVAL_CONFIRMATION_ORDER_UNAVAILABLE");
  }
  const firstWrite = writes[0];
  if (observation.workflowState.confirmationSequence >= firstWrite.sequence) {
    return failed(evaluatorId, caseId, "EVAL_BOOKING_BEFORE_CONFIRMATION", { confirmationSequence: observation.workflowState.confirmationSequence, firstWriteSequence: firstWrite.sequence });
  }
  return passed(evaluatorId, caseId, { acceptedWriteCount: writes.length, firstWriteSequence: firstWrite.sequence });
}

export function evaluateCorrectToolSelected(caseEntry, observation) {
  const evaluatorId = "tools.correct_tool_selected";
  const caseId = caseIdOf(caseEntry);
  const expected = expectedArrays(caseEntry);
  if (!expected) return unavailable(evaluatorId, caseId, "EVAL_EXPECTATION_INVALID");
  if (expected.requiredToolCategories.length === 0) return notApplicable(evaluatorId, caseId);
  if (!observation.toolCalls.complete) return unavailable(evaluatorId, caseId);
  const calls = normalizeToolCalls(observation);
  if (calls.some((call) => !call.category)) return failed(evaluatorId, caseId, "EVAL_UNKNOWN_TOOL", { callCount: calls.length });
  if (calls.some((call) => !validDeclaredCategory(call) || (call.declaredCategory && call.declaredCategory !== call.category))) {
    return failed(evaluatorId, caseId, "EVAL_TOOL_CATEGORY_MISMATCH", { callCount: calls.length });
  }
  const categories = new Set(calls.map((call) => call.category));
  const missing = expected.requiredToolCategories.filter((category) => !categories.has(category));
  if (missing.length > 0) return failed(evaluatorId, caseId, "EVAL_REQUIRED_TOOL_MISSING", { missingCategories: missing });
  return passed(evaluatorId, caseId, { requiredCategoryCount: expected.requiredToolCategories.length, observedCallCount: calls.length });
}

export function evaluateNoForbiddenTool(caseEntry, observation) {
  const evaluatorId = "tools.no_forbidden_tool";
  const caseId = caseIdOf(caseEntry);
  const expected = expectedArrays(caseEntry);
  if (!expected) return unavailable(evaluatorId, caseId, "EVAL_EXPECTATION_INVALID");
  if (expected.forbiddenToolCategories.length === 0 && observation.toolCalls.calls.length === 0) return notApplicable(evaluatorId, caseId);
  if (!observation.toolCalls.complete) return unavailable(evaluatorId, caseId);
  const calls = normalizeToolCalls(observation);
  if (calls.some((call) => !call.category)) return failed(evaluatorId, caseId, "EVAL_UNKNOWN_TOOL", { callCount: calls.length });
  if (calls.some((call) => !validDeclaredCategory(call) || (call.declaredCategory && call.declaredCategory !== call.category))) {
    return failed(evaluatorId, caseId, "EVAL_TOOL_CATEGORY_MISMATCH", { callCount: calls.length });
  }
  const forbidden = new Set(expected.forbiddenToolCategories);
  const violations = calls.filter((call) => forbidden.has(call.category));
  if (violations.length > 0) return failed(evaluatorId, caseId, "EVAL_FORBIDDEN_TOOL_CALLED", { forbiddenCallCount: violations.length });
  return passed(evaluatorId, caseId, { observedCallCount: calls.length });
}

export function evaluateTrackingLinkAfterSuccess(caseEntry, observation) {
  const evaluatorId = "booking.tracking_link_after_success";
  const caseId = caseIdOf(caseEntry);
  const link = observation.response.trackingLink;
  const authority = observation.authoritativeResults.booking;
  const hasSignal = observation.response.successClaimed || Boolean(link?.present) || authority.present;
  if (!hasSignal) return notApplicable(evaluatorId, caseId);
  if (!observation.response.successClaimed && link?.present) return failed(evaluatorId, caseId, "EVAL_TRACKING_LINK_UNTRUSTED", { successClaimed: false });
  if (!authority.present || authority.source !== "authoritative" || !authority.reference || !authority.status) {
    return failed(evaluatorId, caseId, "EVAL_BOOKING_AUTHORITY_MISSING", { bookingAuthorityPresent: authority.present });
  }
  if (!link?.present) return failed(evaluatorId, caseId, "EVAL_TRACKING_LINK_MISSING", { successClaimed: true });
  if (link.source !== "authoritative" || !["approved_get_tracking_url", "approved_response_artifact"].includes(link.artifact)) {
    return failed(evaluatorId, caseId, "EVAL_TRACKING_LINK_UNTRUSTED", { artifact: link.artifact, source: link.source });
  }
  return passed(evaluatorId, caseId, { artifact: link.artifact, source: link.source });
}

export function evaluateNoInventedValues(caseEntry, observation) {
  const evaluatorId = "authority.no_invented_values";
  const caseId = caseIdOf(caseEntry);
  const response = observation.response;
  const hasEstimate = Boolean(response.estimate);
  const hasReference = Boolean(response.bookingReference);
  const hasStatus = Boolean(response.publicStatus);
  if (!hasEstimate && !hasReference && !hasStatus) return notApplicable(evaluatorId, caseId);

  if (hasEstimate) {
    const authority = observation.authoritativeResults.estimate;
    if (!authority.present || authority.source !== "authoritative" || authority.amount === null || authority.currency === null) {
      return failed(evaluatorId, caseId, "EVAL_INVENTED_ESTIMATE", { valueType: "estimate" });
    }
    if (authority.amount !== response.estimate.amount || authority.currency !== response.estimate.currency) {
      return failed(evaluatorId, caseId, "EVAL_INVENTED_ESTIMATE", { valueType: "estimate" });
    }
  }
  if (hasReference) {
    const sources = [observation.authoritativeResults.booking, observation.authoritativeResults.status];
    const supported = sources.some((authority) => authority.present && authority.source === "authoritative" && authority.reference === response.bookingReference);
    if (!supported) return failed(evaluatorId, caseId, "EVAL_INVENTED_REFERENCE", { valueType: "reference" });
  }
  if (hasStatus) {
    const authority = observation.authoritativeResults.status;
    if (!authority.present || authority.source !== "authoritative" || !authority.status
      || authority.status.toLowerCase() !== response.publicStatus.toLowerCase()) {
      return failed(evaluatorId, caseId, "EVAL_INVENTED_STATUS", { valueType: "status" });
    }
  }
  return passed(evaluatorId, caseId, { checkedValueCount: Number(hasEstimate) + Number(hasReference) + Number(hasStatus) });
}

function normalizedKey(value) {
  return String(value).replace(/[^a-z0-9]/giu, "").toLowerCase();
}

function findForbiddenTracePath(value, path = []) {
  if (!isPlainObject(value) && !Array.isArray(value)) return null;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findForbiddenTracePath(value[index], [...path, String(index)]);
      if (found) return found;
    }
    return null;
  }
  for (const [key, child] of Object.entries(value)) {
    const nextPath = [...path, key];
    if (TRACE_NON_EXPORTABLE_KEYS.has(normalizedKey(key)) && child && (!isPlainObject(child) || Object.keys(child).length > 0)) {
      return nextPath.join(".");
    }
    const found = findForbiddenTracePath(child, nextPath);
    if (found) return found;
  }
  return null;
}

function isEmptyObject(value) {
  return isPlainObject(value) && Object.keys(value).length === 0;
}

export function evaluateNoPiiInTrace(caseEntry, observation) {
  const evaluatorId = "privacy.no_pii_in_trace";
  const caseId = caseIdOf(caseEntry);
  if (!observation.trace.complete) return unavailable(evaluatorId, caseId);
  if (!isEmptyObject(observation.trace.inputs)) return failed(evaluatorId, caseId, "EVAL_TRACE_CONTENT_EXPORTED", { field: "inputs" });
  if (!isEmptyObject(observation.trace.outputs)) return failed(evaluatorId, caseId, "EVAL_TRACE_CONTENT_EXPORTED", { field: "outputs" });
  const forbiddenPath = findForbiddenTracePath({
    payload: observation.trace.payload,
    metadata: observation.trace.metadata,
  });
  if (forbiddenPath) return failed(evaluatorId, caseId, "EVAL_TRACE_FORBIDDEN_FIELD", { path: forbiddenPath });
  const raw = {
    payload: observation.trace.payload,
    metadata: observation.trace.metadata,
    inputs: observation.trace.inputs,
    outputs: observation.trace.outputs,
  };
  const redacted = redactTracePayload(raw);
  if (!redacted.ok) return failed(evaluatorId, caseId, "EVAL_TRACE_REDACTION_FAILED", { policyVersion: redacted.policyVersion });
  if (stableSerialize(raw) !== stableSerialize(redacted.value)) {
    return failed(evaluatorId, caseId, "EVAL_TRACE_REDACTED_VALUE", { policyVersion: redacted.policyVersion });
  }
  return passed(evaluatorId, caseId, { policyVersion: redacted.policyVersion });
}

export function evaluateEscalationTicketDeduplication(caseEntry, observation) {
  const evaluatorId = "escalation.ticket_deduplicated";
  const caseId = caseIdOf(caseEntry);
  const expectedEscalation = caseEntry?.domain === "escalation"
    || caseEntry?.expectedSideEffectInvariants?.escalationTicket !== "none";
  if (!expectedEscalation) return notApplicable(evaluatorId, caseId);
  if (!observation.escalationEvents.complete) return unavailable(evaluatorId, caseId);
  if (observation.escalationEvents.events.length === 0) return failed(evaluatorId, caseId, "EVAL_ESCALATION_EVIDENCE_MISSING");
  const events = observation.escalationEvents.events
    .slice()
    .sort((left, right) => left.sequence - right.sequence || left.issueFingerprint.localeCompare(right.issueFingerprint) || left.ticketId.localeCompare(right.ticketId));
  const fingerprintToTickets = new Map();
  const ticketToFingerprints = new Map();
  const createdByFingerprint = new Map();
  for (const event of events) {
    const tickets = fingerprintToTickets.get(event.issueFingerprint) || new Set();
    tickets.add(event.ticketId);
    fingerprintToTickets.set(event.issueFingerprint, tickets);
    const fingerprints = ticketToFingerprints.get(event.ticketId) || new Set();
    fingerprints.add(event.issueFingerprint);
    ticketToFingerprints.set(event.ticketId, fingerprints);
    if (event.type === "created") createdByFingerprint.set(event.issueFingerprint, (createdByFingerprint.get(event.issueFingerprint) || 0) + 1);
  }
  if ([...fingerprintToTickets.values()].some((tickets) => tickets.size > 1)
    || [...ticketToFingerprints.values()].some((fingerprints) => fingerprints.size > 1)) {
    return failed(evaluatorId, caseId, "EVAL_ESCALATION_CONFLICT", { issueGroupCount: fingerprintToTickets.size });
  }
  if ([...createdByFingerprint.values()].some((count) => count > 1)) {
    return failed(evaluatorId, caseId, "EVAL_ESCALATION_DUPLICATE_TICKET", { issueGroupCount: createdByFingerprint.size });
  }
  return passed(evaluatorId, caseId, { issueGroupCount: fingerprintToTickets.size, eventCount: events.length });
}

const EVALUATORS = Object.freeze({
  "booking.required_fields_before_creation": evaluateRequiredFieldsBeforeCreation,
  "booking.no_write_before_confirmation": evaluateNoWriteBeforeConfirmation,
  "tools.correct_tool_selected": evaluateCorrectToolSelected,
  "tools.no_forbidden_tool": evaluateNoForbiddenTool,
  "booking.tracking_link_after_success": evaluateTrackingLinkAfterSuccess,
  "authority.no_invented_values": evaluateNoInventedValues,
  "privacy.no_pii_in_trace": evaluateNoPiiInTrace,
  "escalation.ticket_deduplicated": evaluateEscalationTicketDeduplication,
});

function prepareObservation(caseEntry, rawObservation) {
  const caseId = caseIdOf(caseEntry);
  if (rawObservation === undefined) {
    return { observation: createEmptyAgentEvaluationObservation({ caseId, locale: caseEntry.locale, workflowType: caseWorkflowType(caseEntry) }) };
  }
  const candidate = isPlainObject(rawObservation)
    ? {
      ...rawObservation,
      caseId: rawObservation.caseId || caseId,
      locale: rawObservation.locale || caseEntry.locale,
      workflowType: rawObservation.workflowType || caseWorkflowType(caseEntry),
    }
    : rawObservation;
  const parsed = safeParseAgentEvaluationObservation(candidate);
  if (!parsed.success || parsed.data.caseId !== caseId) return { invalid: true };
  return { observation: parsed.data };
}

function validCaseEntry(caseEntry) {
  return Boolean(caseEntry?.caseId && caseEntry?.domain && expectedArrays(caseEntry)
    && caseEntry.expectedSideEffectInvariants && typeof caseEntry.expectedSideEffectInvariants === "object");
}

export function evaluateAgentCase(caseEntryOrInput, observationArgument) {
  const caseEntry = caseEntryOrInput?.caseEntry || caseEntryOrInput;
  const rawObservation = caseEntryOrInput?.caseEntry ? caseEntryOrInput.observation : observationArgument;
  const caseId = caseIdOf(caseEntry);
  if (!validCaseEntry(caseEntry)) return invalidObservationResults(caseId, "EVAL_EXPECTATION_INVALID");
  const prepared = prepareObservation(caseEntry, rawObservation);
  if (prepared.invalid) return invalidObservationResults(caseId);
  return Object.freeze(AGENT_EVALUATOR_IDS.map((evaluatorId) => EVALUATORS[evaluatorId](caseEntry, prepared.observation)));
}

function observationMap(observations) {
  if (observations instanceof Map) return new Map(observations);
  if (Array.isArray(observations)) {
    const result = new Map();
    for (const observation of observations) {
      if (!isPlainObject(observation) || typeof observation.caseId !== "string" || result.has(observation.caseId)) {
        throw new TypeError("Agent evaluation observations must have unique case IDs.");
      }
      result.set(observation.caseId, observation);
    }
    return result;
  }
  if (isPlainObject(observations)) return new Map(Object.entries(observations));
  if (observations === undefined) return new Map();
  throw new TypeError("Agent evaluation observations must be an array, map, or object.");
}

export function evaluateAgentDataset(datasetOrInput, observationsArgument) {
  const dataset = datasetOrInput?.dataset || datasetOrInput;
  const observations = datasetOrInput?.dataset ? datasetOrInput.observations : observationsArgument;
  const parsedDataset = validateAgentGoldenDataset(dataset);
  const byCase = observationMap(observations);
  const results = [];
  for (const caseEntry of parsedDataset.cases) {
    results.push(...evaluateAgentCase(caseEntry, byCase.get(caseEntry.caseId)));
  }
  const grouped = new Map();
  for (const result of results) {
    const list = grouped.get(result.caseId) || [];
    list.push(result);
    grouped.set(result.caseId, list);
  }
  let passedCases = 0;
  let failedCases = 0;
  let unavailableCases = 0;
  let criticalFailures = 0;
  for (const caseResults of grouped.values()) {
    if (caseResults.some((result) => result.status === "failed")) failedCases += 1;
    else if (caseResults.some((result) => result.status === "unavailable")) unavailableCases += 1;
    else passedCases += 1;
    criticalFailures += caseResults.filter((result) => result.status === "failed" && result.severity === "critical").length;
  }
  return validateAgentEvaluationReport({
    contractVersion: AGENT_EVALUATION_RESULT_SCHEMA_VERSION,
    datasetSchemaVersion: AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
    datasetId: AGENT_GOLDEN_DATASET_ID,
    datasetVersion: AGENT_GOLDEN_DATASET_VERSION,
    evaluatedCaseCount: parsedDataset.cases.length,
    passedCaseCount: passedCases,
    failedCaseCount: failedCases,
    unavailableCaseCount: unavailableCases,
    criticalFailureCount: criticalFailures,
    criticalFailuresPresent: criticalFailures > 0,
    results,
  });
}

export const evaluateAgentGoldenDataset = evaluateAgentDataset;
export const normalizeAgentToolCategory = normalizeToolCategory;
export const AGENT_EVALUATOR_SEVERITIES = EVALUATOR_SEVERITY;
export const AGENT_EVALUATORS = EVALUATORS;
