import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { BOOKING_DRAFT_SCHEMA_VERSION } from "../../shared/contracts/bookingDraft.js";
import { advanceBookingVersion, createInitialBookingWorkflowState } from "../../agent/src/booking/state.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createBookingDraftService, BookingDraftError } from "../services/bookingDraftService.js";
import { createBookingDraftLifecycleService, BookingDraftLifecycleError } from "../services/bookingDraftLifecycleService.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const START = new Date("2026-08-08T10:00:00.000Z");
const TTL = 60 * 60 * 1_000;

function at(offset = 0) {
  return new Date(START.getTime() + offset);
}

function config() {
  return { schemaVersion: BOOKING_DRAFT_SCHEMA_VERSION, inactivityTtlMs: TTL, maxStateBytes: 262_144 };
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p6-t05-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p6-t05" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({ channelIdentityId: identity.identity.id, customerId: null });
  return result.conversation.id;
}

function command({ conversationId, draftId, expectedDraftVersion, action, now, normalizedTurnId = randomUUID() }) {
  return { conversationId, draftId, expectedDraftVersion, normalizedTurnId, action, now: at(now).toISOString() };
}

describe("P6-T05 PostgreSQL booking draft lifecycle", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  async function fixture(label, offset = 0) {
    const conversationId = await createConversation(repositories, label);
    const draftService = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(offset), config: config() });
    const lifecycle = createBookingDraftLifecycleService({ draftService, clock: () => at(offset) });
    const initialTurnId = randomUUID();
    const created = await draftService.createDraft({
      conversationId,
      workflowState: createInitialBookingWorkflowState({ conversationId, clock: () => at(offset) }),
      normalizedTurnId: initialTurnId,
      now: at(offset),
    });
    return { conversationId, draftService, lifecycle, created: created.draft, initialTurnId };
  }

  test("pauses and resumes without changing workflow authority, and duplicate commands are no-ops", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("pause-resume");
    const pause = command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "pause", now: 1_000 });
    const paused = await lifecycle.applyLifecycle(pause);
    assert.equal(paused.changed, true);
    assert.equal(paused.previousStatus, "active");
    assert.equal(paused.currentStatus, "paused");
    assert.equal(paused.previousDraftId, created.draftId);
    assert.equal(paused.currentDraftId, created.draftId);
    assert.equal(paused.currentDraftVersion, 2);
    assert.equal(paused.createdNewDraft, false);
    const pausedDraft = await draftService.getDraft({ draftId: paused.currentDraftId, conversationId });
    assert.equal(pausedDraft.status, "paused");
    assert.equal(pausedDraft.workflowId, created.workflowId);
    assert.equal(paused.requiredFieldEvaluation.lifecycleStatus, "paused");
    assert.equal(paused.nextSystemAction, "none");
    assert.equal(paused.requiredFieldEvaluation.reasonCodes.includes("BOOKING_DRAFT_PAUSED"), true);

    const replay = await lifecycle.applyLifecycle(pause);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.currentDraftId, created.draftId);
    assert.equal(replay.currentDraftVersion, 2);

    const resumedLookup = await draftService.resumeDraft({ conversationId, now: at(2_000) });
    assert.equal(resumedLookup.status, "paused");
    const resumed = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 2, action: "resume", now: 3_000 }));
    assert.equal(resumed.changed, true);
    const resumedDraft = await draftService.getDraft({ draftId: resumed.currentDraftId, conversationId });
    assert.equal(resumedDraft.status, "active");
    assert.equal(resumedDraft.workflowId, created.workflowId);
    assert.equal(resumed.nextCustomerField, "device");
    assert.equal(resumed.requiredFieldEvaluation.lifecycleStatus, "active");
  });

  test("cancels atomically, blocks ordinary draft updates, and remains terminal", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("cancel");
    const cancelled = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "cancel", now: 1_000 }));
    const cancelledDraft = await draftService.getDraft({ draftId: cancelled.currentDraftId, conversationId });
    assert.equal(cancelledDraft.status, "cancelled");
    assert.equal(cancelledDraft.workflowState.status, "cancelled");
    assert.equal(cancelledDraft.cancelledAt, at(1_000).toISOString());
    assert.equal(cancelled.nextSystemAction, "none");
    await assert.rejects(
      draftService.updateDraft({
        draftId: created.draftId,
        conversationId,
        expectedDraftVersion: 2,
        workflowState: created.workflowState,
        normalizedTurnId: randomUUID(),
        now: at(2_000),
      }),
      (error) => error instanceof BookingDraftError && error.code === "BOOKING_DRAFT_TERMINAL",
    );
    await assert.rejects(
      lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 2, action: "resume", now: 2_000 })),
      (error) => error instanceof BookingDraftLifecycleError && error.code === "BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID",
    );
  });

  test("keeps lifecycle ownership conversation-scoped and rejects completed restart", async () => {
    const { lifecycle, created } = await fixture("ownership");
    const otherConversationId = await createConversation(repositories, "ownership-other");
    await assert.rejects(
      lifecycle.applyLifecycle(command({ conversationId: otherConversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "pause", now: 1_000 })),
      (error) => error instanceof BookingDraftLifecycleError && error.code === "BOOKING_DRAFT_LIFECYCLE_NOT_FOUND",
    );

    const completedConversationId = await createConversation(repositories, "completed");
    const completedService = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const initial = createInitialBookingWorkflowState({ conversationId: completedConversationId, clock: () => at() });
    const completed = await completedService.createDraft({
      conversationId: completedConversationId,
      workflowState: advanceBookingVersion(initial, () => at(1_000), { status: "completed", nextAction: "BOOKING_CREATED" }),
      normalizedTurnId: randomUUID(),
      now: at(1_000),
    });
    const completedLifecycle = createBookingDraftLifecycleService({ draftService: completedService });
    await assert.rejects(
      completedLifecycle.applyLifecycle(command({ conversationId: completedConversationId, draftId: completed.draft.draftId, expectedDraftVersion: 1, action: "restart", now: 2_000 })),
      (error) => error instanceof BookingDraftLifecycleError && error.code === "BOOKING_DRAFT_LIFECYCLE_TERMINAL",
    );
  });

  test("restarts from active into a clean child draft and preserves one resumable draft", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("restart-active");
    const restarted = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "restart", now: 1_000 }));
    assert.equal(restarted.changed, true);
    assert.equal(restarted.previousStatus, "active");
    assert.equal(restarted.currentStatus, "active");
    assert.equal(restarted.createdNewDraft, true);
    const sourceDraft = await draftService.getDraft({ draftId: created.draftId, conversationId });
    const childDraft = await draftService.getDraft({ draftId: restarted.currentDraftId, conversationId });
    assert.equal(sourceDraft.status, "cancelled");
    assert.equal(sourceDraft.workflowState.status, "cancelled");
    assert.equal(childDraft.status, "active");
    assert.notEqual(childDraft.draftId, created.draftId);
    assert.notEqual(childDraft.workflowId, created.workflowId);
    assert.equal(childDraft.restartedFromDraftId, created.draftId);
    assert.equal(childDraft.workflowState.device.selectedDevice, null);
    assert.equal(childDraft.workflowState.issues.selectedIssueIds.length, 0);
    assert.equal(restarted.nextCustomerField, "device");

    await assert.rejects(
      lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 2, action: "restart", now: 2_000 })),
      (error) => error instanceof BookingDraftLifecycleError && error.code === "BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID",
    );
  });

  test("replays the exact restart command without creating a second child", async () => {
    const { conversationId, lifecycle, created, initialTurnId } = await fixture("restart-replay");
    const restart = command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "restart", now: 1_000, normalizedTurnId: initialTurnId });
    const first = await lifecycle.applyLifecycle(restart);
    const replay = await lifecycle.applyLifecycle(restart);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.currentDraftId, first.currentDraftId);
    const rows = await database.pool.query("SELECT count(*)::integer AS count FROM booking_drafts WHERE conversation_id = $1", [conversationId]);
    assert.equal(rows.rows[0].count, 2);
  });

  test("restarts an expired draft without reactivating the old row", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("restart-expired");
    const restarted = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "restart", now: TTL + 1_000 }));
    const childDraft = await draftService.getDraft({ draftId: restarted.currentDraftId, conversationId });
    assert.equal(restarted.previousStatus, "active");
    assert.equal(childDraft.status, "active");
    assert.equal(childDraft.restartedFromDraftId, created.draftId);
    const old = await draftService.getDraft({ draftId: created.draftId, conversationId });
    assert.equal(old.status, "expired");
    assert.equal((await draftService.resumeDraft({ conversationId, now: at(TTL + 2_000) })).draft.draftId, restarted.currentDraftId);
  });

  test("restarts a cancelled historical draft into a fresh child", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("restart-cancelled");
    const cancelled = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "cancel", now: 1_000 }));
    const cancelledBeforeRestart = await draftService.getDraft({ draftId: created.draftId, conversationId });
    const restarted = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: cancelled.currentDraftVersion, action: "restart", now: 2_000 }));
    const child = await draftService.getDraft({ draftId: restarted.currentDraftId, conversationId });
    const cancelledAfterRestart = await draftService.getDraft({ draftId: created.draftId, conversationId });
    assert.equal(restarted.previousStatus, "cancelled");
    assert.equal(restarted.createdNewDraft, true);
    assert.equal(child.status, "active");
    assert.equal(child.restartedFromDraftId, created.draftId);
    assert.equal(cancelledAfterRestart.cancelledAt, cancelledBeforeRestart.cancelledAt);
    assert.equal(cancelledAfterRestart.lastActivityAt, cancelledBeforeRestart.lastActivityAt);
  });

  test("expires paused drafts under the same bounded inactivity policy", async () => {
    const { conversationId, draftService, lifecycle, created } = await fixture("paused-expiry");
    const paused = await lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "pause", now: 1_000 }));
    const expired = await draftService.markExpired({ draftId: created.draftId, conversationId, now: at(1_000 + TTL) });
    assert.equal(paused.currentStatus, "paused");
    assert.equal(expired.draft.status, "expired");
    assert.equal(expired.changed, true);
  });

  test("serializes competing lifecycle commands without lost updates", async () => {
    const { conversationId, lifecycle, created } = await fixture("concurrency");
    const results = await Promise.allSettled([
      lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "pause", now: 1_000 })),
      lifecycle.applyLifecycle(command({ conversationId, draftId: created.draftId, expectedDraftVersion: 1, action: "pause", now: 2_000 })),
    ]);
    assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(results.filter((item) => item.status === "rejected" && ["BOOKING_DRAFT_LIFECYCLE_VERSION_CONFLICT", "BOOKING_DRAFT_LIFECYCLE_TRANSITION_INVALID"].includes(item.reason.code)).length, 1);
  });
});
