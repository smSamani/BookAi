import {
  BOOKING_FLOW_VERSION,
  REQUIRED_FIELD_ENGINE_VERSION,
  REQUIRED_FIELD_EVALUATION_VERSION,
  REQUIRED_FIELD_REASON_CODES,
  REQUIRED_FIELD_REGISTRY_VERSION,
  REQUIRED_FIELD_RULE_VERSION,
  REQUIRED_FIELD_SOURCES,
  REQUIRED_FIELD_WORKFLOW_TYPES,
  REQUIRED_FIELD_SYSTEM_ACTIONS,
  validateRequiredFieldContext,
  validateRequiredFieldResult,
} from "../../../shared/contracts/requiredField.js";
import { RequiredFieldError } from "./errors.js";
import { REQUIRED_FIELD_REGISTRY, validateRequiredFieldRegistry } from "./registry.js";

const registryByName = new Map(REQUIRED_FIELD_REGISTRY.map((item) => [item.name, item]));
const registryOrder = new Map(REQUIRED_FIELD_REGISTRY.map((item, index) => [item.name, index]));
const unsatisfiedStates = new Set(["missing", "present_unvalidated", "invalid", "pending_authority", "blocked", "stale"]);

function evaluationFailure(code, message, cause) {
  return new RequiredFieldError(code, message, { cause });
}

function contextOrFailure(value) {
  try {
    return validateRequiredFieldContext(value);
  } catch (error) {
    const paths = Array.isArray(error?.issues) ? error.issues.flatMap((issue) => issue.path || []) : [];
    const code = paths.includes("source") ? "REQUIRED_FIELD_SOURCE_INVALID" : paths.includes("authority") ? "REQUIRED_FIELD_AUTHORITY_STATE_INVALID" : "REQUIRED_FIELD_CONTEXT_INVALID";
    throw evaluationFailure(code, "The required-field context is invalid.", error);
  }
}

function assertSupportedContext(context) {
  if (!REQUIRED_FIELD_WORKFLOW_TYPES.includes(context.workflowType)) {
    throw evaluationFailure("REQUIRED_FIELD_WORKFLOW_UNSUPPORTED", "The required-field workflow is unsupported.");
  }
  if (context.workflowVersion !== BOOKING_FLOW_VERSION) {
    throw evaluationFailure("REQUIRED_FIELD_WORKFLOW_VERSION_UNSUPPORTED", "The required-field workflow version is unsupported.");
  }
  if (context.evaluationVersion !== REQUIRED_FIELD_EVALUATION_VERSION) {
    throw evaluationFailure("REQUIRED_FIELD_EVALUATION_VERSION_UNSUPPORTED", "The required-field evaluation version is unsupported.");
  }
}

function addReason(reasons, code) {
  if (REQUIRED_FIELD_REASON_CODES.includes(code) && !reasons.includes(code)) reasons.push(code);
}

function fieldValue(context, name) {
  return context.values[name];
}

function applicabilityFor(context, name) {
  if (name === "postcode" || name === "service_area") {
    if (!context.serviceMode) return { applicability: "not_applicable", reasons: ["SERVICE_MODE_REQUIRED_FOR_APPLICABILITY"] };
    if (context.serviceMode === "post") return { applicability: "not_applicable", reasons: ["SERVICE_MODE_DOES_NOT_REQUIRE_POSTCODE"] };
    return { applicability: "required", reasons: ["SERVICE_MODE_REQUIRES_POSTCODE"] };
  }
  if (name === "confirmation") {
    return context.review.available && context.review.current
      ? { applicability: "required", reasons: ["CONFIRMATION_REQUIRED"] }
      : { applicability: "not_applicable", reasons: ["REVIEW_REQUIRED"] };
  }
  return {
    applicability: registryByName.get(name).baseApplicability,
    reasons: [registryByName.get(name).baseApplicability === "required" ? "FIELD_REQUIRED" : "FIELD_OPTIONAL"],
  };
}

function baseItem(name, applicability, source = null, valueVersion = null, blockedBy = [], reasons = []) {
  const state = applicability === "not_applicable" ? "not_applicable" : blockedBy.length > 0 ? "blocked" : "missing";
  return { field: name, applicability, state, source, blockedBy, reasonCodes: reasons, valueVersion };
}

function dependencyStates(evaluations, dependencies) {
  return dependencies
    .map((name) => evaluations.get(name))
    .filter((item) => item && (item.state !== "satisfied" && item.state !== "not_applicable"));
}

function evaluateValue(context, definition, evaluations) {
  const { name } = definition;
  const applicability = applicabilityFor(context, name);
  const value = fieldValue(context, name);
  const source = value?.source ?? null;
  const version = value?.version ?? null;
  if (applicability.applicability === "not_applicable") return baseItem(name, applicability.applicability, source, version, [], ["FIELD_NOT_APPLICABLE", ...applicability.reasons]);
  const dependencies = dependencyStates(evaluations, definition.dependencies);
  if (dependencies.length > 0) {
    return baseItem(name, applicability.applicability, source, version, dependencies.map((item) => item.field), ["FIELD_DEPENDENCY_UNRESOLVED", ...applicability.reasons]);
  }
  if (!value || !value.present) return baseItem(name, applicability.applicability, null, null, [], ["FIELD_MISSING", ...applicability.reasons]);
  if (!REQUIRED_FIELD_SOURCES.includes(value.source) || !definition.allowedSources.includes(value.source)) return baseItem(name, applicability.applicability, value.source, value.version, [], ["FIELD_INVALID", "FIELD_SOURCE_NOT_ALLOWED"]);
  if (value.ambiguous) return { ...baseItem(name, applicability.applicability, value.source, value.version, [], ["FIELD_INVALID", "DEVICE_AMBIGUOUS"]), state: "invalid" };
  if (value.valid === false) return { ...baseItem(name, applicability.applicability, value.source, value.version, [], ["FIELD_INVALID"]), state: "invalid" };
  if (value.valid === null) return { ...baseItem(name, applicability.applicability, value.source, value.version, [], ["FIELD_PRESENT_UNVALIDATED"]), state: "present_unvalidated" };
  return { ...baseItem(name, applicability.applicability, value.source, value.version, [], applicability.reasons), state: "satisfied" };
}

function authorityItem(context, name, evaluations) {
  const definition = registryByName.get(name);
  const applicability = applicabilityFor(context, name);
  if (applicability.applicability === "not_applicable") return baseItem(name, applicability.applicability, null, null, [], ["FIELD_NOT_APPLICABLE", ...applicability.reasons]);
  const dependencies = dependencyStates(evaluations, definition.dependencies);
  if (dependencies.length > 0) {
    return baseItem(name, applicability.applicability, null, null, dependencies.map((item) => item.field), ["FIELD_DEPENDENCY_UNRESOLVED", name === "estimate" ? "ESTIMATE_PREREQUISITES_INCOMPLETE" : "SERVICE_AREA_VALIDATION_REQUIRED"]);
  }
  const result = name === "estimate" ? context.authority.estimate : context.authority.serviceArea;
  if (!result) return baseItem(name, applicability.applicability, null, null, [], [name === "estimate" ? "ESTIMATE_REQUIRED" : "SERVICE_AREA_VALIDATION_REQUIRED"]);
  if (result.status === "pending") return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_AUTHORITY_RESULT_PENDING"]), state: "pending_authority" };
  if (result.status === "missing") return baseItem(name, applicability.applicability, null, null, [], [name === "estimate" ? "ESTIMATE_REQUIRED" : "SERVICE_AREA_VALIDATION_REQUIRED"]);
  if (result.status === "ineligible") return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_INVALID", "SERVICE_AREA_INELIGIBLE"]), state: "invalid" };
  if (result.status === "stale") return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_AUTHORITY_RESULT_STALE"]), state: "stale" };
  if (result.status === "invalid") return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_AUTHORITY_RESULT_INVALID"]), state: "invalid" };
  if (result.status === "current" && result.trusted && result.inputFingerprint && result.expectedFingerprint && result.inputFingerprint === result.expectedFingerprint) {
    return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_AUTHORITY_RESULT_CURRENT"]), state: "satisfied" };
  }
  return { ...baseItem(name, applicability.applicability, result.source, result.version, [], ["FIELD_AUTHORITY_RESULT_STALE"]), state: "stale" };
}

function reviewItem(context, evaluations) {
  const definition = registryByName.get("review");
  const applicability = applicabilityFor(context, "review");
  const dependencies = dependencyStates(evaluations, definition.dependencies);
  if (dependencies.length > 0) return baseItem("review", applicability.applicability, "system_default", context.review.reviewVersion, dependencies.map((item) => item.field), ["FIELD_DEPENDENCY_UNRESOLVED", "REVIEW_REQUIRED"]);
  if (!context.review.available) return baseItem("review", applicability.applicability, null, null, [], ["REVIEW_REQUIRED"]);
  if (!context.review.current || context.review.reviewVersion !== context.workflowRevision) return { ...baseItem("review", applicability.applicability, "system_default", context.review.reviewVersion, [], ["REVIEW_NOT_CURRENT"]), state: "stale" };
  return { ...baseItem("review", applicability.applicability, "system_default", context.review.reviewVersion, [], []), state: "satisfied" };
}

function confirmationItem(context, evaluations) {
  const applicability = applicabilityFor(context, "confirmation");
  if (applicability.applicability === "not_applicable") return baseItem("confirmation", applicability.applicability, null, null, [], ["FIELD_NOT_APPLICABLE", ...applicability.reasons]);
  const review = evaluations.get("review");
  if (!review || review.state !== "satisfied") return baseItem("confirmation", applicability.applicability, null, context.confirmation.reviewVersion, ["review"], ["FIELD_DEPENDENCY_UNRESOLVED", "CONFIRMATION_REQUIRED"]);
  if (!context.confirmation.present) return baseItem("confirmation", applicability.applicability, null, null, [], ["CONFIRMATION_REQUIRED"]);
  if (!context.confirmation.trusted) return { ...baseItem("confirmation", applicability.applicability, "system_default", context.confirmation.reviewVersion, [], ["FIELD_INVALID", "CONFIRMATION_UNTRUSTED"]), state: "invalid" };
  if (!context.confirmation.current || context.confirmation.reviewVersion !== context.workflowRevision) return { ...baseItem("confirmation", applicability.applicability, "system_default", context.confirmation.reviewVersion, [], ["CONFIRMATION_STALE"]), state: "stale" };
  return { ...baseItem("confirmation", applicability.applicability, "system_default", context.confirmation.reviewVersion, [], []), state: "satisfied" };
}

function evaluateFields(context) {
  const evaluations = new Map();
  for (const definition of REQUIRED_FIELD_REGISTRY) {
    let item;
    if (definition.evaluationKind === "authority") item = authorityItem(context, definition.name, evaluations);
    else if (definition.evaluationKind === "review") item = reviewItem(context, evaluations);
    else if (definition.evaluationKind === "confirmation") item = confirmationItem(context, evaluations);
    else item = evaluateValue(context, definition, evaluations);
    evaluations.set(definition.name, item);
  }
  return evaluations;
}

function firstCustomerField(evaluations) {
  for (const name of ["device", "issues", "service_mode", "postcode", "customer_name", "phone"]) {
    const item = evaluations.get(name);
    if (item?.state && item.state !== "satisfied" && item.state !== "not_applicable") return name;
  }
  return null;
}

function nextSystemAction(context, evaluations) {
  const device = evaluations.get("device");
  if (device.state === "present_unvalidated" || device.state === "invalid") return "resolve_device";
  const issues = evaluations.get("issues");
  if (issues.state === "missing" && context.catalog.issuesLoaded === false && device.state === "satisfied") return "load_issues";
  const estimate = evaluations.get("estimate");
  if (["missing", "stale", "invalid"].includes(estimate.state) && estimate.blockedBy.length === 0) return "calculate_estimate";
  const area = evaluations.get("service_area");
  if (["missing", "stale"].includes(area.state) && area.blockedBy.length === 0) return "validate_service_area";
  const review = evaluations.get("review");
  if (["missing", "stale"].includes(review.state) && review.blockedBy.length === 0) return "build_review";
  const confirmation = evaluations.get("confirmation");
  if (confirmation.state === "missing") return "await_confirmation";
  if ([...evaluations.values()].every((item) => item.state === "satisfied" || item.state === "not_applicable")) return "ready_for_booking_creation";
  return "none";
}

function expandInvalidationTargets(context) {
  if (context.workflowStatus === "completed" || context.lifecycleStatus !== "active") return [];
  const changed = [...context.changedFields].sort((left, right) => registryOrder.get(left) - registryOrder.get(right));
  const targets = new Set();
  const visit = (name) => {
    for (const target of registryByName.get(name).invalidationTargets) {
      if (targets.has(target)) continue;
      targets.add(target);
      visit(target);
    }
  };
  for (const field of changed) visit(field);
  return [...targets].sort((left, right) => registryOrder.get(left) - registryOrder.get(right));
}

function resultFrom(context, evaluations) {
  const fields = REQUIRED_FIELD_REGISTRY.map(({ name }) => evaluations.get(name));
  const requiredFields = fields.filter((item) => item.applicability === "required").map((item) => item.field);
  const optionalFields = fields.filter((item) => item.applicability === "optional").map((item) => item.field);
  const missingFields = fields.filter((item) => item.state === "missing" && item.applicability === "required").map((item) => item.field);
  const invalidFields = fields.filter((item) => item.state === "invalid").map((item) => item.field);
  const blockedFields = fields.filter((item) => item.state === "blocked" || item.state === "pending_authority").map((item) => item.field);
  const staleFields = fields.filter((item) => item.state === "stale").map((item) => item.field);
  const reasonCodes = [];
  for (const item of fields) for (const reason of item.reasonCodes) addReason(reasonCodes, reason);
  const actionable = fields.some((item) => item.applicability === "required" && unsatisfiedStates.has(item.state));
  const lifecycleBlocked = context.lifecycleStatus !== "active";
  const complete = !lifecycleBlocked && (context.workflowStatus === "completed" || (!actionable && requiredFields.every((field) => ["satisfied", "not_applicable"].includes(evaluations.get(field).state))));
  if (!complete) addReason(reasonCodes, "WORKFLOW_INCOMPLETE");
  if (context.workflowStatus === "completed") addReason(reasonCodes, "BOOKING_COMPLETED");
  if (context.workflowStatus === "cancelled") addReason(reasonCodes, "BOOKING_CANCELLED");
  if (context.lifecycleStatus === "paused") addReason(reasonCodes, "BOOKING_DRAFT_PAUSED");
  if (context.lifecycleStatus === "expired") addReason(reasonCodes, "BOOKING_DRAFT_EXPIRED");
  if (context.changedFields.length > 0 && expandInvalidationTargets(context).length > 0) addReason(reasonCodes, "INVALIDATION_REQUIRED");
  const terminal = ["completed", "cancelled", "failed"].includes(context.workflowStatus) || lifecycleBlocked;
  const nextAction = terminal ? "none" : complete ? "ready_for_booking_creation" : nextSystemAction(context, evaluations);
  const result = {
    workflowType: context.workflowType,
    workflowVersion: context.workflowVersion,
    lifecycleStatus: context.lifecycleStatus,
    engineVersion: REQUIRED_FIELD_ENGINE_VERSION,
    registryVersion: REQUIRED_FIELD_REGISTRY_VERSION,
    ruleVersion: REQUIRED_FIELD_RULE_VERSION,
    evaluationVersion: REQUIRED_FIELD_EVALUATION_VERSION,
    fields,
    requiredFields,
    optionalFields,
    missingFields,
    invalidFields,
    blockedFields,
    staleFields,
    nextCustomerField: terminal || complete ? null : firstCustomerField(evaluations),
    nextSystemAction: nextAction,
    invalidationTargets: expandInvalidationTargets(context),
    complete,
    reasonCodes,
  };
  return validateRequiredFieldResult(result);
}

export function evaluateRequiredFields(value) {
  validateRequiredFieldRegistry(REQUIRED_FIELD_REGISTRY);
  const context = contextOrFailure(value);
  assertSupportedContext(context);
  try {
    return resultFrom(context, evaluateFields(context));
  } catch (error) {
    if (error instanceof RequiredFieldError) throw error;
    throw evaluationFailure("REQUIRED_FIELD_EVALUATION_FAILED", "The required-field evaluation failed.", error);
  }
}

export const evaluateRequiredFieldContext = evaluateRequiredFields;
export const createRequiredFieldEvaluation = evaluateRequiredFields;

export function createEmptyRequiredFieldContext({ workflowVersion = BOOKING_FLOW_VERSION, workflowStatus = "collecting", workflowRevision = 1, serviceMode = null, changedFields = [] } = {}) {
  return {
    workflowType: "booking",
    workflowVersion,
    evaluationVersion: REQUIRED_FIELD_EVALUATION_VERSION,
    workflowStatus,
    lifecycleStatus: "active",
    workflowRevision,
    serviceMode,
    values: {
      device: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      issues: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      service_mode: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      postcode: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      customer_name: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      phone: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      email: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      requested_date: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
      requested_window: { present: false, valid: null, source: null, trusted: false, fingerprint: null, version: null, ambiguous: false },
    },
    authority: {
      estimate: { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null },
      serviceArea: { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null },
    },
    catalog: { issuesLoaded: false },
      review: { available: false, current: false, reviewVersion: null },
    confirmation: { required: false, present: false, current: false, trusted: false, reviewVersion: null },
    changedFields,
  };
}

export { REQUIRED_FIELD_SYSTEM_ACTIONS };
