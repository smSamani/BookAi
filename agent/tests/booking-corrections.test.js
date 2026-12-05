import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { randomUUID } from "node:crypto";
import {
  applyBookingCorrectionCommandSchema,
  BOOKING_CORRECTION_VERSION,
  BOOKING_INVALIDATION_MATRIX_VERSION,
  BOOKING_INVALIDATION_RULES,
} from "../../shared/contracts/bookingCorrection.js";
import { buildBookingDraftState, validateBookingDraftRecord } from "../../shared/contracts/bookingDraft.js";
import { createInitialBookingWorkflowState, touchBookingState, advanceBookingVersion } from "../src/booking/state.js";
import { createBookingCorrectionService, BookingCorrectionError } from "../src/booking-corrections/service.js";

const CONVERSATION_ID = "11111111-1111-4111-8111-111111111111";
const FIXTURE_TIME = "2026-08-08T10:00:00.000Z";

function turnId() {
  return randomUUID();
}

function item(field, operation, candidate = null) {
  return {
    field,
    operation,
    candidate,
    targetEvidence: "current_workflow_field",
    sourceParts: [turnId()],
    confidence: "explicit",
    source: "customer_explicit",
  };
}

function readyWorkflow() {
  let state = createInitialBookingWorkflowState({ conversationId: CONVERSATION_ID, clock: () => new Date(FIXTURE_TIME) });
  state = advanceBookingVersion(state, () => new Date(FIXTURE_TIME), {
    device: {
      query: "iPhone 14",
      querySource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      selectedDevice: { deviceId: "iphone-14", displayName: "Apple iPhone 14", brand: "Apple", deviceType: "smartphone", supported: true },
      selectedDeviceSource: { source: "tool_result", recordedAt: FIXTURE_TIME },
      candidateDevices: [],
      confirmed: true,
    },
    issues: {
      selectedIssueIds: ["screen"],
      selectedIssueSource: { source: "tool_result", recordedAt: FIXTURE_TIME },
      availableIssues: [{ issueId: "screen", displayName: "Screen repair", description: "Display damage", customerSelectable: true }, { issueId: "battery", displayName: "Battery repair", description: "Battery issue", customerSelectable: true }],
      confirmed: true,
    },
    service: {
      mode: "pickup",
      modeSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      postcode: "34000",
      postcodeSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      serviceArea: { eligible: true, serviceMode: "pickup", reasonCode: "ELIGIBLE", coverageAreaLabel: "Fixture area" },
      serviceAreaSource: { source: "tool_result", recordedAt: FIXTURE_TIME },
    },
    contact: {
      name: "Fixture Customer",
      nameSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      phone: "+900000000000",
      phoneSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      email: "fixture@example.test",
      emailSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
    },
    schedule: {
      requestedDate: "2026-08-14",
      requestedDateSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
      requestedWindow: "afternoon",
      requestedWindowSource: { source: "customer_explicit", recordedAt: FIXTURE_TIME },
    },
    estimate: {
      authoritativeResult: { currency: "TRY", minPrice: 1000, maxPrice: 1500, timeEstimate: "1 hour", issues: [{ id: "screen", name: "Screen repair", description: "Display damage" }], warnings: [], assumptions: [] },
      retrievedAt: FIXTURE_TIME,
      inputFingerprint: "e".repeat(64),
      source: "tool_result",
    },
  });
  state = touchBookingState(state, () => new Date(FIXTURE_TIME), {
    status: "awaiting_confirmation",
    review: {
      reviewVersion: state.version,
      device: { displayName: "Apple iPhone 14" },
      issues: [{ displayName: "Screen repair", description: "Display damage" }],
      serviceMode: "pickup",
      serviceAreaEligible: true,
      coverageAreaLabel: "Fixture area",
      estimate: state.estimate.authoritativeResult,
      customerName: "Fixture Customer",
      maskedPhone: "********0000",
      requestedDate: "2026-08-14",
      requestedWindow: "afternoon",
    },
    confirmation: {
      reviewVersion: state.version,
      requestedAt: FIXTURE_TIME,
      trusted: {
        confirmationId: randomUUID(),
        workflowId: state.workflowId,
        normalizedTurnId: turnId(),
        reviewVersion: state.version,
        confirmedAt: FIXTURE_TIME,
        source: "customer_explicit",
      },
    },
  });
  return state;
}

function draftFor(workflowState) {
  const draftState = buildBookingDraftState(workflowState);
  return validateBookingDraftRecord({
    draftId: randomUUID(),
    conversationId: workflowState.conversationId,
    workflowId: workflowState.workflowId,
    workflowType: "booking",
    status: "active",
    draftSchemaVersion: "booking-draft-v1",
    workflowVersion: workflowState.flowVersion,
    draftVersion: 1,
    fieldState: draftState.fieldState,
    authorityState: draftState.authorityState,
    reviewState: draftState.reviewState,
    confirmationState: draftState.confirmationState,
    correctionState: draftState.correctionState,
    workflowState,
    lastNormalizedTurnId: randomUUID(),
    lastExtractionVersion: "structured-booking-extraction-v1",
    requiredFieldEvaluationVersion: 4,
    createdAt: FIXTURE_TIME,
    updatedAt: FIXTURE_TIME,
    lastActivityAt: FIXTURE_TIME,
    expiresAt: "2026-08-09T10:00:00.000Z",
    completedAt: null,
    cancelledAt: null,
  });
}

function fakeDraftService(initial) {
  let stored = initial;
  return {
    get stored() { return stored; },
    async getDraft() { return stored; },
    async updateDraft(input) {
      if (stored.draftVersion !== input.expectedDraftVersion) throw Object.assign(new Error("stale"), { code: "BOOKING_DRAFT_VERSION_CONFLICT" });
      const draftState = input.draftState;
      stored = validateBookingDraftRecord({
        ...stored,
        draftVersion: stored.draftVersion + 1,
        workflowVersion: input.workflowState.flowVersion,
        fieldState: draftState.fieldState,
        authorityState: draftState.authorityState,
        reviewState: draftState.reviewState,
        confirmationState: draftState.confirmationState,
        correctionState: draftState.correctionState,
        workflowState: input.workflowState,
        lastNormalizedTurnId: input.normalizedTurnId,
        updatedAt: input.now,
        lastActivityAt: input.now,
      });
      return { updated: true, duplicate: false, draft: stored };
    },
  };
}

function createFixtureService() {
  const repositoryService = fakeDraftService(draftFor(readyWorkflow()));
  return { service: createBookingCorrectionService({ draftService: repositoryService }), repositoryService };
}

function command(service, repositoryService, corrections, overrides = {}) {
  const current = repositoryService.stored;
  return service.applyCorrection({
    conversationId: current.conversationId,
    draftId: current.draftId,
    expectedDraftVersion: current.draftVersion,
    normalizedTurnId: turnId(),
    corrections,
    now: FIXTURE_TIME,
    ...overrides,
  });
}

describe("P6-T04 correction contract and invalidation matrix", () => {
  test("uses immutable versioned audited dependencies", () => {
    assert.equal(BOOKING_CORRECTION_VERSION, "booking-correction-v1");
    assert.equal(BOOKING_INVALIDATION_MATRIX_VERSION, "booking-invalidation-v1");
    assert.deepEqual(BOOKING_INVALIDATION_RULES.device, ["issues", "estimate", "review", "confirmation"]);
    assert.deepEqual(BOOKING_INVALIDATION_RULES.postcode, ["service_area", "review", "confirmation"]);
    assert.equal(Object.isFrozen(BOOKING_INVALIDATION_RULES), true);
    assert.equal(Object.isFrozen(BOOKING_INVALIDATION_RULES.device), true);
  });

  test("keeps the correction boundary strict and accepts only validated P6-T02 evidence", async () => {
    const fixture = createFixtureService();
    const sourcePartId = turnId();
    const sourceTurnId = turnId();
    const extraction = {
      extractionVersion: "structured-booking-extraction-v1",
      policyVersion: "structured-booking-policy-v1",
      sourceTurnId,
      extractionFingerprint: "a".repeat(64),
      candidates: {
        device: null,
        issues: [],
        contact: { customerName: null, phone: null, email: null },
        address: null,
        schedule: null,
      },
      corrections: [{
        field: "device",
        operation: "replace",
        newCandidate: { query: "iPhone 15" },
        targetEvidence: "current_workflow_field",
        sourceParts: [sourcePartId],
        confidence: "explicit",
        source: "customer_explicit",
      }],
      ambiguousFields: [],
      unresolvedFragments: [],
      reasonCodes: [],
      requiresClarification: false,
      provenance: [{ sourcePartId, trust: "customer_explicit", generated: false, precedence: 0, accepted: true, reasonCode: null }],
    };
    const result = await fixture.service.applyStructuredExtractionCorrections({
      extraction,
      conversationId: fixture.repositoryService.stored.conversationId,
      draftId: fixture.repositoryService.stored.draftId,
      expectedDraftVersion: 1,
      now: FIXTURE_TIME,
    });
    assert.equal(result.changed, true);
    assert.equal(result.draft.workflowState.device.query, "iPhone 15");
    assert.throws(() => applyBookingCorrectionCommandSchema.parse({
      conversationId: fixture.repositoryService.stored.conversationId,
      draftId: fixture.repositoryService.stored.draftId,
      expectedDraftVersion: 1,
      normalizedTurnId: turnId(),
      now: FIXTURE_TIME,
      correction: { ...item("phone", "replace", { text: "+900000000001" }), authorityState: { trusted: true } },
    }), /unrecognized|unknown/i);
  });

  test("device correction invalidates dependent results but preserves service area", async () => {
    const { service, repositoryService } = createFixtureService();
    const result = await command(service, repositoryService, [item("device", "replace", { query: "iPhone 15" })]);
    assert.equal(result.changed, true);
    assert.deepEqual(result.invalidatedFields, ["issues", "estimate", "review", "confirmation"]);
    assert.equal(result.draft.workflowState.device.query, "iPhone 15");
    assert.equal(result.draft.workflowState.device.selectedDevice, null);
    assert.equal(result.draft.workflowState.estimate, null);
    assert.equal(result.draft.workflowState.service.serviceArea.eligible, true);
    assert.equal(result.draft.workflowState.review, null);
    assert.equal(result.draft.workflowState.confirmation.trusted, null);
    assert.equal(result.nextSystemAction, "resolve_device");
  });

  test("issue add/remove and service-mode/postcode corrections are deterministic", async () => {
    const fixture = createFixtureService();
    const added = await command(fixture.service, fixture.repositoryService, [item("issues", "add", { label: "Battery repair" })]);
    assert.deepEqual(added.draft.workflowState.issues.selectedIssueIds, ["screen", "battery"]);
    assert.equal(added.draft.workflowState.estimate, null);
    const mode = await command(fixture.service, fixture.repositoryService, [item("service_mode", "replace", { text: "post" })]);
    assert.equal(mode.draft.workflowState.service.mode, "post");
    assert.equal(mode.draft.workflowState.service.postcode, "34000");
    assert.equal(mode.draft.workflowState.service.serviceArea, null);
    const postcode = await command(fixture.service, fixture.repositoryService, [item("postcode", "replace", { postcode: " 34001 " })]);
    assert.equal(postcode.draft.workflowState.service.postcode, "34001");
    assert.equal(postcode.nextSystemAction, "calculate_estimate");
  });

  test("contact and schedule corrections preserve estimate and service area", async () => {
    const fixture = createFixtureService();
    const contact = await command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: "+900000000001" })]);
    assert.equal(contact.draft.workflowState.estimate !== null, true);
    assert.equal(contact.draft.workflowState.service.serviceArea !== null, true);
    assert.deepEqual(contact.invalidatedFields, ["review", "confirmation"]);
    const schedule = await command(fixture.service, fixture.repositoryService, [item("requested_window", "replace", { requestedWindow: "morning" })]);
    assert.equal(schedule.draft.workflowState.estimate !== null, true);
    assert.equal(schedule.draft.workflowState.service.serviceArea !== null, true);
    assert.equal(schedule.draft.workflowState.review, null);
  });

  test("no-op correction does not invalidate or advance the draft", async () => {
    const fixture = createFixtureService();
    const before = fixture.repositoryService.stored;
    const result = await command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: " +900000000000 " })]);
    assert.equal(result.changed, false);
    assert.equal(result.duplicate, false);
    assert.equal(result.draftVersion, before.draftVersion);
    assert.deepEqual(result.invalidatedFields, []);
    assert.equal(fixture.repositoryService.stored.draftVersion, before.draftVersion);
  });

  test("duplicate turn and duplicate fingerprint are no-ops without TTL refresh", async () => {
    const fixture = createFixtureService();
    const firstTurn = turnId();
    const first = await command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: "+900000000001" })], { normalizedTurnId: firstTurn });
    const before = fixture.repositoryService.stored;
    const replay = await command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: "+900000000001" })], { expectedDraftVersion: 1, normalizedTurnId: firstTurn });
    assert.equal(first.changed, true);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.draftVersion, before.draftVersion);
    const fingerprintReplay = await command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: "+900000000001" })], { expectedDraftVersion: 1 });
    assert.equal(fingerprintReplay.duplicate, true);
  });

  test("multi-correction turns commit once and conflicting fields are rejected", async () => {
    const fixture = createFixtureService();
    const result = await command(fixture.service, fixture.repositoryService, [
      item("device", "replace", { query: "iPhone 15" }),
      item("phone", "replace", { text: "+900000000001" }),
    ]);
    assert.equal(result.draft.draftVersion, 2);
    assert.equal(result.draft.workflowState.version, 3);
    await assert.rejects(
      command(fixture.service, fixture.repositoryService, [item("postcode", "replace", { postcode: "34001" }), item("postcode", "replace", { postcode: "34002" })]),
      (error) => error instanceof BookingCorrectionError && error.code === "BOOKING_CORRECTION_CONFLICT",
    );
  });

  test("address correction remains non-authoritative and does not stale area or review", async () => {
    const fixture = createFixtureService();
    const result = await command(fixture.service, fixture.repositoryService, [item("address", "replace", { line1: "Fixture Street", city: "Istanbul" })]);
    assert.equal(result.changed, true);
    assert.deepEqual(result.invalidatedFields, []);
    assert.deepEqual(result.draft.correctionState.addressCandidate, { line1: "Fixture Street", city: "Istanbul" });
    assert.equal(result.draft.workflowState.service.serviceArea !== null, true);
    assert.equal(result.draft.workflowState.review.reviewVersion, result.draft.workflowState.version);
  });

  test("clearing an address candidate is idempotent and never makes address required", async () => {
    const fixture = createFixtureService();
    const stored = await command(fixture.service, fixture.repositoryService, [item("address", "replace", { line1: "Fixture Street" })]);
    const cleared = await command(fixture.service, fixture.repositoryService, [item("address", "clear")]);
    assert.equal(stored.draft.correctionState.addressCandidate.line1, "Fixture Street");
    assert.equal(cleared.draft.correctionState.addressCandidate, null);
    assert.deepEqual(cleared.invalidatedFields, []);
    assert.deepEqual(cleared.draft.workflowState.review, stored.draft.workflowState.review);
  });

  test("expired and terminal drafts reject corrections", async () => {
    const expiredFixture = createFixtureService();
    expiredFixture.repositoryService.stored.status = "expired";
    await assert.rejects(command(expiredFixture.service, expiredFixture.repositoryService, [item("phone", "clear")]), (error) => error.code === "BOOKING_CORRECTION_DRAFT_EXPIRED");
    const terminalFixture = createFixtureService();
    terminalFixture.repositoryService.stored.status = "completed";
    terminalFixture.repositoryService.stored.completedAt = FIXTURE_TIME;
    terminalFixture.repositoryService.stored.workflowState = { ...terminalFixture.repositoryService.stored.workflowState, status: "completed" };
    await assert.rejects(command(terminalFixture.service, terminalFixture.repositoryService, [item("phone", "clear")]), (error) => error.code === "BOOKING_CORRECTION_DRAFT_TERMINAL");
    const pausedFixture = createFixtureService();
    pausedFixture.repositoryService.stored.status = "paused";
    await assert.rejects(command(pausedFixture.service, pausedFixture.repositoryService, [item("phone", "clear")]), (error) => error.code === "BOOKING_CORRECTION_DRAFT_PAUSED");
  });

  test("rejects an active row at the exact expiry boundary without refreshing it", async () => {
    const fixture = createFixtureService();
    const before = fixture.repositoryService.stored;
    await assert.rejects(
      command(fixture.service, fixture.repositoryService, [item("phone", "replace", { text: "+900000000001" })], { now: before.expiresAt }),
      (error) => error.code === "BOOKING_CORRECTION_DRAFT_EXPIRED",
    );
    assert.equal(fixture.repositoryService.stored.draftVersion, before.draftVersion);
    assert.equal(fixture.repositoryService.stored.lastActivityAt, before.lastActivityAt);
  });
});
