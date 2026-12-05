import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import {
  BOOKING_DRAFT_MAX_STATE_BYTES,
  BOOKING_DRAFT_SCHEMA_VERSION,
  buildBookingDraftState,
  serializeBookingDraftState,
  validateBookingDraftRecord,
  validateBookingDraftState,
} from "../../shared/contracts/bookingDraft.js";
import { createInitialBookingWorkflowState } from "../../agent/src/booking/state.js";
import { getBookingDraftConfig } from "../config/bookingDraft.js";

const CONVERSATION_ID = "11111111-1111-4111-8111-111111111111";
const CREATED_AT = "2026-08-07T10:00:00.000Z";
const EXPIRES_AT = "2026-08-08T10:00:00.000Z";

function fixtureState() {
  const workflowState = createInitialBookingWorkflowState({ conversationId: CONVERSATION_ID, clock: () => new Date(CREATED_AT) });
  return { workflowState, state: buildBookingDraftState(workflowState) };
}

function fixtureRecord(overrides = {}) {
  const { workflowState, state } = fixtureState();
  return validateBookingDraftRecord({
    draftId: randomUUID(),
    conversationId: CONVERSATION_ID,
    workflowId: workflowState.workflowId,
    workflowType: "booking",
    status: "active",
    draftSchemaVersion: BOOKING_DRAFT_SCHEMA_VERSION,
    workflowVersion: workflowState.flowVersion,
    draftVersion: 1,
    ...state,
    lastNormalizedTurnId: randomUUID(),
    lastExtractionVersion: "structured-booking-extraction-v1",
    requiredFieldEvaluationVersion: 4,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    lastActivityAt: CREATED_AT,
    expiresAt: EXPIRES_AT,
    completedAt: null,
    cancelledAt: null,
    ...overrides,
  });
}

describe("P6-T03 booking draft contracts", () => {
  test("accepts a bounded validated draft record", () => {
    const record = fixtureRecord();
    assert.equal(record.status, "active");
    assert.equal(record.fieldState.contact.phone, null);
    assert.equal(record.authorityState.estimate, null);
    assert.equal(record.reviewState.current, null);
  });

  test("rejects unknown properties, invalid IDs, versions, and expiry while accepting paused lifecycle state", () => {
    const record = fixtureRecord();
    assert.throws(() => validateBookingDraftRecord({ ...record, unexpected: true }), /unrecognized|unknown/i);
    assert.throws(() => validateBookingDraftRecord({ ...record, draftId: "not-a-uuid" }), /uuid/i);
    assert.equal(validateBookingDraftRecord({ ...record, status: "paused" }).status, "paused");
    assert.throws(() => validateBookingDraftRecord({ ...record, draftVersion: 0 }), /Too small|draftVersion/i);
    assert.throws(() => validateBookingDraftRecord({ ...record, expiresAt: CREATED_AT }), /expire|after/i);
    assert.throws(() => validateBookingDraftRecord({ ...record, draftSchemaVersion: "booking-draft-v2" }), /booking-draft-v1|literal/i);
  });

  test("rejects unsupported workflow state versions and authority payloads", () => {
    const { state } = fixtureState();
    assert.throws(() => validateBookingDraftState({ ...state, workflowState: { ...state.workflowState, flowVersion: "booking-flow-v2" } }), /valid|flowVersion/i);
    assert.throws(() => validateBookingDraftState({ ...state, providerPayload: { token: "not-stored" } }), /unrecognized|unknown/i);
    assert.throws(() => validateBookingDraftState({ ...state, authorityState: { ...state.authorityState, customerSupplied: true } }), /unrecognized|unknown/i);
  });

  test("rejects prototype-sensitive objects and enforces serialized byte bounds", () => {
    const { state } = fixtureState();
    const polluted = { ...state };
    Object.defineProperty(polluted, "__proto__", { value: {}, enumerable: true });
    assert.throws(() => validateBookingDraftState(polluted), /reserved/i);
    assert.throws(() => serializeBookingDraftState(state, { maxBytes: 32 }), /size limit/i);
    assert.ok(BOOKING_DRAFT_MAX_STATE_BYTES > 100_000);
  });

  test("exposes bounded configurable technical expiry policy", () => {
    const config = getBookingDraftConfig({
      BOOKING_DRAFT_INACTIVITY_TTL_MS: String(60 * 60 * 1_000),
      BOOKING_DRAFT_MAX_STATE_BYTES: "131072",
    });
    assert.equal(config.inactivityTtlMs, 60 * 60 * 1_000);
    assert.equal(config.maxStateBytes, 131072);
    assert.throws(() => getBookingDraftConfig({ BOOKING_DRAFT_INACTIVITY_TTL_MS: "1" }), /between/);
    assert.throws(() => getBookingDraftConfig({ BOOKING_DRAFT_SCHEMA_VERSION: "booking-draft-v2" }), /unsupported/);
  });
});
