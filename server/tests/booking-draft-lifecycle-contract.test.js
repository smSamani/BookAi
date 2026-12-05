import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import {
  BOOKING_DRAFT_LIFECYCLE_TRANSITIONS,
  appendBookingDraftLifecycleEvent,
  bookingDraftLifecycleCommandSchema,
  bookingDraftLifecycleResultSchema,
  createEmptyBookingDraftLifecycleState,
  lifecycleTargetFor,
} from "../../shared/contracts/bookingDraftLifecycle.js";
import { bookingDraftLifecycleCommandFingerprint } from "../services/bookingDraftLifecycleFingerprint.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const draftId = "22222222-2222-4222-8222-222222222222";

function command(overrides = {}) {
  return {
    conversationId,
    draftId,
    expectedDraftVersion: 1,
    normalizedTurnId: randomUUID(),
    action: "pause",
    now: "2026-08-08T10:00:00.000Z",
    ...overrides,
  };
}

describe("P6-T05 lifecycle contracts", () => {
  test("uses a fixed transition registry and strict commands", () => {
    assert.equal(lifecycleTargetFor("active", "pause"), "paused");
    assert.equal(lifecycleTargetFor("paused", "resume"), "active");
    assert.equal(lifecycleTargetFor("active", "restart"), null);
    assert.equal(lifecycleTargetFor("completed", "restart"), null);
    assert.throws(() => bookingDraftLifecycleCommandSchema.parse({ ...command(), arbitrary: true }), /unrecognized|unknown/i);
    assert.throws(() => bookingDraftLifecycleCommandSchema.parse({ ...command(), action: "set_status" }), /invalid (?:option|enum|value)/i);
    assert.throws(() => bookingDraftLifecycleCommandSchema.parse({ ...command(), draftId: "not-a-uuid" }), /uuid/i);
    assert.equal(Object.isFrozen(BOOKING_DRAFT_LIFECYCLE_TRANSITIONS), true);
  });

  test("records bounded opaque idempotency evidence without customer data", () => {
    const value = command();
    const fingerprint = bookingDraftLifecycleCommandFingerprint(value);
    assert.match(fingerprint, /^[a-f0-9]{64}$/);
    const next = appendBookingDraftLifecycleEvent(createEmptyBookingDraftLifecycleState(), {
      commandFingerprint: fingerprint,
      normalizedTurnId: value.normalizedTurnId,
      action: "pause",
      statusBefore: "active",
      statusAfter: "paused",
      appliedAt: value.now,
      replacementDraftId: null,
    });
    assert.equal(next.applied.length, 1);
    assert.equal(JSON.stringify(next).includes("phone"), false);
    assert.equal(JSON.stringify(next).includes("token"), false);
  });

  test("exposes only strict lifecycle metadata", () => {
    const result = bookingDraftLifecycleResultSchema.parse({
      action: "pause",
      previousStatus: "active",
      currentStatus: "paused",
      previousDraftId: draftId,
      currentDraftId: draftId,
      previousDraftVersion: 1,
      currentDraftVersion: 2,
      changed: true,
      duplicate: false,
      createdNewDraft: false,
      lifecycleStatus: "paused",
      nextCustomerField: null,
      nextSystemAction: "none",
    });
    assert.equal(result.currentDraftId, draftId);
    assert.throws(() => bookingDraftLifecycleResultSchema.parse({ ...result, draft: { phone: "private" } }), /unrecognized|unknown/i);
  });
});
