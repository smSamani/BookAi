import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import {
  REQUIRED_FIELD_NAMES,
  REQUIRED_FIELD_SOURCES,
  requiredFieldResultSchema,
  validateRequiredFieldContext,
} from "../../shared/contracts/requiredField.js";
import { createInitialBookingWorkflowState } from "../src/booking/state.js";
import {
  createEmptyRequiredFieldContext,
  evaluateRequiredFields,
} from "../src/required-fields/engine.js";
import {
  REQUIRED_FIELD_REGISTRY,
  getRequiredFieldRegistry,
  validateRequiredFieldRegistry,
} from "../src/required-fields/registry.js";
import { projectBookingStateToRequiredFieldContext } from "../src/required-fields/adapter.js";

const FINGERPRINT_A = "a".repeat(64);
const FINGERPRINT_B = "b".repeat(64);
const FIXTURE_TIME = "2026-08-07T09:00:00.000Z";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function fingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function valueState({ source = "customer_explicit", valid = true, trusted = false, version = 1, value = "fixture" } = {}) {
  return {
    present: true,
    valid,
    source,
    trusted,
    fingerprint: fingerprint(value),
    version,
    ambiguous: false,
  };
}

function readyContext(serviceMode = "pickup") {
  const context = createEmptyRequiredFieldContext({ serviceMode });
  context.catalog.issuesLoaded = true;
  context.values.device = valueState({ source: "tool_result", trusted: true, value: "device-iphone-15" });
  context.values.issues = valueState({ source: "tool_result", trusted: true, value: ["screen"] });
  context.values.service_mode = valueState({ value: serviceMode });
  context.values.customer_name = valueState({ value: "Fixture Customer" });
  context.values.phone = valueState({ value: "+900000000000" });
  if (serviceMode !== "post") context.values.postcode = valueState({ value: "34000" });
  context.authority.estimate = {
    status: "current",
    source: "tool_result",
    trusted: true,
    inputFingerprint: FINGERPRINT_A,
    expectedFingerprint: FINGERPRINT_A,
    version: 1,
  };
  context.authority.serviceArea = serviceMode === "post"
    ? {
      status: "current",
      source: "system_default",
      trusted: true,
      inputFingerprint: FINGERPRINT_B,
      expectedFingerprint: FINGERPRINT_B,
      version: 1,
    }
    : {
      status: "current",
      source: "tool_result",
      trusted: true,
      inputFingerprint: FINGERPRINT_B,
      expectedFingerprint: FINGERPRINT_B,
      version: 1,
    };
  return context;
}

function withReview(context, confirmation = false) {
  const next = clone(context);
  next.review = { available: true, current: true, reviewVersion: 1 };
  next.confirmation = { required: true, present: confirmation, current: confirmation, trusted: confirmation, reviewVersion: confirmation ? 1 : null };
  return next;
}

function bookingStateFixture() {
  return createInitialBookingWorkflowState({
    conversationId: "11111111-1111-4111-8111-111111111111",
    clock: () => new Date(FIXTURE_TIME),
  });
}

describe("P6-T01 fixed registry", () => {
  test("has the immutable booking allow-list and priority order", () => {
    assert.equal(Object.isFrozen(REQUIRED_FIELD_REGISTRY), true);
    assert.equal(getRequiredFieldRegistry(), REQUIRED_FIELD_REGISTRY);
    assert.deepEqual(REQUIRED_FIELD_REGISTRY.map((item) => item.name), REQUIRED_FIELD_NAMES);
    assert.deepEqual(REQUIRED_FIELD_REGISTRY.map((item) => item.priority), [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130]);
    assert.equal(REQUIRED_FIELD_REGISTRY.some((item) => Object.values(item).some((value) => typeof value === "function")), false);
  });

  test("rejects unknown, duplicate, missing-dependency, and cyclic registries", () => {
    const unknown = clone(REQUIRED_FIELD_REGISTRY);
    unknown[0].name = "customer_defined";
    assert.throws(() => validateRequiredFieldRegistry(unknown), { code: "REQUIRED_FIELD_UNKNOWN_FIELD" });

    const duplicate = clone(REQUIRED_FIELD_REGISTRY);
    duplicate[1].name = duplicate[0].name;
    assert.throws(() => validateRequiredFieldRegistry(duplicate), { code: "REQUIRED_FIELD_DUPLICATE_FIELD" });

    const unknownDependency = clone(REQUIRED_FIELD_REGISTRY);
    unknownDependency[1].dependencies.push("not_a_field");
    assert.throws(() => validateRequiredFieldRegistry(unknownDependency), { code: "REQUIRED_FIELD_DEPENDENCY_UNKNOWN" });

    const cycle = clone(REQUIRED_FIELD_REGISTRY);
    cycle[0].dependencies.push("issues");
    assert.throws(() => validateRequiredFieldRegistry(cycle), { code: "REQUIRED_FIELD_DEPENDENCY_CYCLE" });
  });
});

describe("P6-T01 strict contracts", () => {
  test("returns a strict, versioned machine-readable result", () => {
    const result = evaluateRequiredFields(createEmptyRequiredFieldContext());
    assert.equal(result.workflowType, "booking");
    assert.equal(result.engineVersion, "required-field-engine-v1");
    assert.equal(result.fields.length, REQUIRED_FIELD_NAMES.length);
    assert.deepEqual(result.fields.map((field) => field.field), REQUIRED_FIELD_NAMES);
    assert.equal(requiredFieldResultSchema.safeParse(result).success, true);
    assert.equal(result.reasonCodes.includes("WORKFLOW_INCOMPLETE"), true);
  });

  test("rejects unknown keys, malformed fingerprints, invalid sources, and prototype pollution", () => {
    const context = createEmptyRequiredFieldContext();
    context.extra = true;
    assert.throws(() => evaluateRequiredFields(context), { code: "REQUIRED_FIELD_CONTEXT_INVALID" });

    const malformed = createEmptyRequiredFieldContext();
    malformed.values.device = { ...valueState(), fingerprint: "not-a-sha256" };
    assert.throws(() => validateRequiredFieldContext(malformed));

    const invalidSource = createEmptyRequiredFieldContext();
    invalidSource.values.device = { ...valueState(), source: "model_guess" };
    assert.throws(() => validateRequiredFieldContext(invalidSource));

    const polluted = createEmptyRequiredFieldContext();
    Object.defineProperty(polluted, "__proto__", { value: { polluted: true }, enumerable: true });
    assert.throws(() => evaluateRequiredFields(polluted), { code: "REQUIRED_FIELD_CONTEXT_INVALID" });
    assert.equal({}.polluted, undefined);
  });

  test("rejects unsupported workflows and versions without evaluating them", () => {
    const unsupported = createEmptyRequiredFieldContext();
    unsupported.workflowType = "status";
    assert.throws(() => evaluateRequiredFields(unsupported), { code: "REQUIRED_FIELD_WORKFLOW_UNSUPPORTED" });
    const wrongVersion = createEmptyRequiredFieldContext();
    wrongVersion.workflowVersion = "booking-flow-v0";
    assert.throws(() => evaluateRequiredFields(wrongVersion), { code: "REQUIRED_FIELD_WORKFLOW_VERSION_UNSUPPORTED" });
  });
});

describe("P6-T01 applicability and states", () => {
  test("separates required, optional, and not-applicable from field state", () => {
    const empty = evaluateRequiredFields(createEmptyRequiredFieldContext());
    assert.deepEqual(empty.optionalFields, ["email", "requested_date", "requested_window"]);
    assert.equal(empty.fields.find((field) => field.field === "postcode").applicability, "not_applicable");
    assert.equal(empty.fields.find((field) => field.field === "postcode").state, "not_applicable");
    assert.equal(empty.fields.find((field) => field.field === "email").applicability, "optional");
    assert.equal(empty.fields.find((field) => field.field === "email").state, "missing");

    const pickup = evaluateRequiredFields(createEmptyRequiredFieldContext({ serviceMode: "pickup" }));
    assert.equal(pickup.fields.find((field) => field.field === "postcode").applicability, "required");
    assert.equal(pickup.fields.find((field) => field.field === "service_area").applicability, "required");
    assert.equal(pickup.blockedFields.includes("postcode"), true);

    const post = evaluateRequiredFields(createEmptyRequiredFieldContext({ serviceMode: "post" }));
    assert.equal(post.fields.find((field) => field.field === "postcode").applicability, "not_applicable");
    assert.equal(post.fields.find((field) => field.field === "service_area").applicability, "not_applicable");
    assert.equal(post.missingFields.includes("postcode"), false);
  });

  test("represents present-unvalidated, invalid, pending, stale, satisfied, and blocked states", () => {
    const context = createEmptyRequiredFieldContext({ serviceMode: "pickup" });
    context.values.device = { ...valueState({ valid: null }), ambiguous: false };
    context.values.issues = valueState({ valid: false });
    context.authority.estimate = { status: "pending", source: "tool_result", trusted: true, inputFingerprint: null, expectedFingerprint: null, version: 1 };
    const result = evaluateRequiredFields(context);
    assert.equal(result.fields.find((field) => field.field === "device").state, "present_unvalidated");
    assert.equal(result.fields.find((field) => field.field === "issues").state, "blocked");
    assert.equal(result.fields.find((field) => field.field === "estimate").state, "blocked");

    const ready = readyContext();
    ready.authority.estimate.status = "stale";
    const stale = evaluateRequiredFields(ready);
    assert.equal(stale.fields.find((field) => field.field === "estimate").state, "stale");
    ready.authority.estimate.status = "invalid";
    const invalid = evaluateRequiredFields(ready);
    assert.equal(invalid.fields.find((field) => field.field === "estimate").state, "invalid");

    const satisfied = evaluateRequiredFields(withReview(readyContext(), true));
    assert.equal(satisfied.fields.find((field) => field.field === "device").state, "satisfied");
    assert.equal(satisfied.fields.find((field) => field.field === "confirmation").state, "satisfied");
  });
});

describe("P6-T01 dependencies, priority, and actions", () => {
  test("follows the P5-T04 customer-field priority independent of input object order", () => {
    const context = createEmptyRequiredFieldContext({ serviceMode: "pickup" });
    context.values.phone = valueState({ value: "+900000000000" });
    context.values.customer_name = valueState({ value: "Fixture Customer" });
    const reordered = { ...context, values: { phone: context.values.phone, customer_name: context.values.customer_name, ...context.values } };
    const result = evaluateRequiredFields(reordered);
    assert.equal(result.nextCustomerField, "device");
    assert.deepEqual(result.missingFields, ["device", "service_mode"]);
  });

  test("selects fixed system actions for resolution, catalog loading, estimation, area, review, and confirmation", () => {
    const devicePending = createEmptyRequiredFieldContext();
    devicePending.values.device = { ...valueState({ valid: null }), ambiguous: false };
    assert.equal(evaluateRequiredFields(devicePending).nextSystemAction, "resolve_device");

    const issuesLoading = createEmptyRequiredFieldContext();
    issuesLoading.values.device = valueState({ source: "tool_result", trusted: true });
    assert.equal(evaluateRequiredFields(issuesLoading).nextSystemAction, "load_issues");

    const estimate = readyContext();
    estimate.authority.estimate = { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null };
    assert.equal(evaluateRequiredFields(estimate).nextSystemAction, "calculate_estimate");

    const area = readyContext();
    area.authority.serviceArea = { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null };
    assert.equal(evaluateRequiredFields(area).nextSystemAction, "validate_service_area");

    const review = evaluateRequiredFields(readyContext());
    assert.equal(review.nextSystemAction, "build_review");
    const confirmation = evaluateRequiredFields(withReview(readyContext()));
    assert.equal(confirmation.nextSystemAction, "await_confirmation");
    const complete = evaluateRequiredFields(withReview(readyContext(), true));
    assert.equal(complete.nextSystemAction, "ready_for_booking_creation");
    assert.equal(complete.complete, true);
  });
});

describe("P6-T01 invalidation and authority boundaries", () => {
  test("expands fixed invalidation targets transitively without mutating context", () => {
    const context = readyContext();
    context.changedFields = ["device"];
    const before = JSON.stringify(context);
    const result = evaluateRequiredFields(context);
    assert.equal(JSON.stringify(context), before);
    assert.deepEqual(result.invalidationTargets, ["issues", "estimate", "review", "confirmation"]);

    const completed = readyContext();
    completed.workflowStatus = "completed";
    completed.changedFields = ["device", "service_mode", "phone"];
    assert.deepEqual(evaluateRequiredFields(completed).invalidationTargets, []);
  });

  test("does not calculate authority results, call tools, or accept model guesses", () => {
    const context = readyContext();
    const before = JSON.stringify(context);
    const result = evaluateRequiredFields(context);
    assert.equal(JSON.stringify(context), before);
    assert.equal(result.fields.find((field) => field.field === "estimate").state, "satisfied");
    assert.equal(JSON.stringify(result).includes("+900000000000"), false);
    assert.equal(JSON.stringify(result).includes("model_guess"), false);
  });

  test("honors persisted booking-draft lifecycle status without running a system action", () => {
    const paused = readyContext();
    paused.lifecycleStatus = "paused";
    const result = evaluateRequiredFields(paused);
    assert.equal(result.lifecycleStatus, "paused");
    assert.equal(result.nextCustomerField, null);
    assert.equal(result.nextSystemAction, "none");
    assert.equal(result.complete, false);
    assert.equal(result.reasonCodes.includes("BOOKING_DRAFT_PAUSED"), true);
    const expired = { ...paused, lifecycleStatus: "expired" };
    assert.equal(evaluateRequiredFields(expired).reasonCodes.includes("BOOKING_DRAFT_EXPIRED"), true);
  });
});

describe("P6-T01 P5-T04 adapter parity", () => {
  test("projects the existing P5 empty state with the same missing-field ordering", () => {
    const state = bookingStateFixture();
    const context = projectBookingStateToRequiredFieldContext(state);
    const result = evaluateRequiredFields(context);
    assert.deepEqual(state.missingFields, ["device", "issues", "service_mode"]);
    assert.deepEqual(result.missingFields.slice(0, 2), ["device", "service_mode"]);
    assert.equal(result.blockedFields.includes("issues"), true);
    assert.equal(result.nextCustomerField, "device");
    assert.equal(result.nextSystemAction, "none");
    assert.equal(JSON.stringify(context).includes("+"), false);
    assert.equal(JSON.stringify(context).includes("fixture"), false);
  });

  test("keeps a P5 post workflow's postcode and area outside the required set", () => {
    const state = bookingStateFixture();
    const postState = {
      ...state,
      service: { ...state.service, mode: "post", modeSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME } },
      missingFields: ["device", "issues"],
    };
    const result = evaluateRequiredFields(projectBookingStateToRequiredFieldContext(postState));
    assert.equal(result.fields.find((field) => field.field === "postcode").applicability, "not_applicable");
    assert.equal(result.fields.find((field) => field.field === "service_area").applicability, "not_applicable");
  });

  test("uses the P5 estimate fingerprint as authority metadata and never returns the estimate", () => {
    const state = bookingStateFixture();
    const selected = {
      ...state,
      device: {
        ...state.device,
        selectedDevice: { deviceId: "iphone-15", displayName: "Apple iPhone 15", brand: "Apple", deviceType: "smartphone", supported: true },
        selectedDeviceSource: { source: "tool_result", recordedAt: FIXTURE_TIME },
        confirmed: true,
      },
      issues: {
        ...state.issues,
        selectedIssueIds: ["screen"],
        selectedIssueSource: { source: "tool_result", recordedAt: FIXTURE_TIME },
        availableIssues: [{ issueId: "screen", displayName: "Screen", description: null, customerSelectable: true }],
        confirmed: true,
      },
      service: {
        ...state.service,
        mode: "pickup",
        modeSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
        postcode: "34000",
        postcodeSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      },
      contact: {
        ...state.contact,
        name: "Fixture Customer",
        nameSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
        phone: "+900000000000",
        phoneSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      },
    };
    const context = projectBookingStateToRequiredFieldContext(selected);
    assert.equal(context.authority.estimate.status, "missing");
    assert.equal("authoritativeResult" in context, false);
    assert.equal("phone" in JSON.parse(JSON.stringify(context)), false);
  });

  test("covers the complete 22-case P5-T04 parity matrix without changing booking behavior", () => {
    const cases = [
      ["empty booking state", createEmptyRequiredFieldContext(), { nextCustomerField: "device", nextSystemAction: "none" }],
      ["device unresolved", Object.assign(createEmptyRequiredFieldContext(), { values: { ...createEmptyRequiredFieldContext().values, device: { ...valueState({ valid: null }), ambiguous: false } } }), { nextCustomerField: "device", nextSystemAction: "resolve_device" }],
      ["device ambiguous", Object.assign(createEmptyRequiredFieldContext(), { values: { ...createEmptyRequiredFieldContext().values, device: { ...valueState({ valid: null }), ambiguous: true } } }), { nextCustomerField: "device", nextSystemAction: "resolve_device" }],
      ["device resolved, issues missing", (() => { const c = createEmptyRequiredFieldContext(); c.values.device = valueState({ source: "tool_result", trusted: true }); c.catalog.issuesLoaded = false; return c; })(), { nextCustomerField: "issues", nextSystemAction: "load_issues" }],
      ["issues resolved, service mode missing", (() => { const c = createEmptyRequiredFieldContext(); c.values.device = valueState({ source: "tool_result", trusted: true }); c.values.issues = valueState({ source: "tool_result", trusted: true }); c.catalog.issuesLoaded = true; return c; })(), { nextCustomerField: "service_mode", nextSystemAction: "none" }],
      ["pickup postcode missing", (() => { const c = readyContext("pickup"); delete c.values.postcode; return c; })(), { nextCustomerField: "postcode", nextSystemAction: "none" }],
      ["technician postcode missing", (() => { const c = readyContext("technician"); delete c.values.postcode; return c; })(), { nextCustomerField: "postcode", nextSystemAction: "none" }],
      ["dropoff postcode missing", (() => { const c = readyContext("dropoff"); delete c.values.postcode; return c; })(), { nextCustomerField: "postcode", nextSystemAction: "none" }],
      ["post without postcode", readyContext("post"), { nextCustomerField: null, nextSystemAction: "build_review" }],
      ["estimate missing", (() => { const c = readyContext(); c.authority.estimate = { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null }; return c; })(), { nextCustomerField: null, nextSystemAction: "calculate_estimate" }],
      ["estimate stale", (() => { const c = readyContext(); c.authority.estimate.status = "stale"; return c; })(), { nextCustomerField: null, nextSystemAction: "calculate_estimate" }],
      ["service area missing", (() => { const c = readyContext(); c.authority.serviceArea = { status: "missing", source: null, trusted: false, inputFingerprint: null, expectedFingerprint: null, version: null }; return c; })(), { nextCustomerField: null, nextSystemAction: "validate_service_area" }],
      ["service area ineligible", (() => { const c = readyContext(); c.authority.serviceArea.status = "ineligible"; return c; })(), { nextCustomerField: null, nextSystemAction: "none" }],
      ["customer name missing", (() => { const c = readyContext(); delete c.values.customer_name; return c; })(), { nextCustomerField: "customer_name", nextSystemAction: "none" }],
      ["phone missing", (() => { const c = readyContext(); delete c.values.phone; return c; })(), { nextCustomerField: "phone", nextSystemAction: "none" }],
      ["optional email missing", readyContext(), { nextCustomerField: null, nextSystemAction: "build_review" }],
      ["optional schedule missing", readyContext(), { nextCustomerField: null, nextSystemAction: "build_review" }],
      ["review ready", readyContext(), { nextCustomerField: null, nextSystemAction: "build_review" }],
      ["awaiting confirmation", withReview(readyContext()), { nextCustomerField: null, nextSystemAction: "await_confirmation" }],
      ["confirmation stale", (() => { const c = withReview(readyContext(), true); c.confirmation.current = false; return c; })(), { nextCustomerField: null, nextSystemAction: "none" }],
      ["booking ready", withReview(readyContext(), true), { nextCustomerField: null, nextSystemAction: "ready_for_booking_creation", complete: true }],
      ["completed or cancelled terminal state", (() => { const c = readyContext(); c.workflowStatus = "cancelled"; return c; })(), { nextCustomerField: null, nextSystemAction: "none" }],
    ];
    assert.equal(cases.length, 22);
    for (const [name, context, expected] of cases) {
      const result = evaluateRequiredFields(context);
      assert.equal(result.nextCustomerField, expected.nextCustomerField, name);
      assert.equal(result.nextSystemAction, expected.nextSystemAction, name);
      if (expected.complete !== undefined) assert.equal(result.complete, expected.complete, name);
    }
  });
});

describe("P6-T01 source and validation policy", () => {
  test("keeps source vocabulary fixed and excludes customer-provided authority", () => {
    assert.deepEqual(REQUIRED_FIELD_SOURCES, ["customer_explicit", "trusted_channel_context", "tool_result", "system_default"]);
    const context = readyContext();
    context.authority.estimate.source = "customer_explicit";
    context.authority.estimate.trusted = false;
    assert.throws(() => validateRequiredFieldContext(context));
  });
});
