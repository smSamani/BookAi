import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import {
  BOOKING_DRAFT_SCHEMA_VERSION,
  validateBookingDraftRecord,
} from "../../shared/contracts/bookingDraft.js";
import { createInitialBookingWorkflowState, advanceBookingVersion } from "../../agent/src/booking/state.js";
import { projectBookingDraftToRequiredFieldContext } from "../../agent/src/required-fields/adapter.js";
import { evaluateRequiredFields } from "../../agent/src/required-fields/engine.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createBookingDraftService, BookingDraftError } from "../services/bookingDraftService.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const FIXTURE_START = new Date("2026-08-07T10:00:00.000Z");
const TTL = 60 * 60 * 1_000;

function at(offsetMs = 0) {
  return new Date(FIXTURE_START.getTime() + offsetMs);
}

function config() {
  return { schemaVersion: BOOKING_DRAFT_SCHEMA_VERSION, inactivityTtlMs: TTL, maxStateBytes: 262_144 };
}

async function createConversation(repositories, label, channel = "whatsapp") {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel,
    externalUserId: `p6-t03-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p6-t03" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
  });
  return result.conversation.id;
}

function stateFor(conversationId, clock = () => at()) {
  return createInitialBookingWorkflowState({ conversationId, clock });
}

function changedState(state, time, turnId) {
  return advanceBookingVersion(state, () => time, {
    service: {
      ...state.service,
      mode: "post",
      modeSource: { source: "customer_explicit", turnId, recordedAt: time.toISOString() },
    },
  });
}

describe("P6-T03 PostgreSQL booking draft persistence", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  test("quarantines historical Telegram drafts and fences legacy writes without importing state", async () => {
    const conversationId = await createConversation(repositories, "telegram-legacy", "telegram");
    const legacy = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const input = { conversationId, workflowState: stateFor(conversationId), normalizedTurnId: randomUUID(), now: at() };
    await assert.rejects(legacy.createDraft(input));
    // Simulate the pre-reconciliation schema in a disposable, isolated test schema.
    await database.pool.query("DROP TRIGGER bookai_fence_legacy_telegram_draft ON booking_drafts; DROP FUNCTION bookai_fence_legacy_telegram_draft(); DROP VIEW bookai_booking_draft_summary");
    const original = await legacy.createDraft(input);
    assert.equal(original.draft.status, "active");
    const originalPayload=(await database.pool.query("SELECT state_json FROM booking_drafts WHERE id=$1",[original.draft.draftId])).rows[0].state_json;
    await database.pool.query(await readFile(new URL("../db/migrations/0030_bookai_legacy_draft_reconciliation.sql", import.meta.url), "utf8"));
    const row = (await database.pool.query("SELECT status,draft_version,state_json FROM booking_drafts WHERE id=$1", [original.draft.draftId])).rows[0];
    assert.equal(row.status, "expired");
    assert.equal(row.draft_version, original.draft.draftVersion + 1);
    assert.deepEqual(row.state_json,originalPayload);
    assert.equal((await legacy.resumeDraft({conversationId,now:at()})).status,"expired");
    assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_booking_draft_summary WHERE conversation_id=$1",[conversationId])).rows[0].count,0);
    await assert.rejects(legacy.createDraft({...input, normalizedTurnId: randomUUID(), workflowState: stateFor(conversationId)}));
    await assert.rejects(database.pool.query("UPDATE booking_drafts SET status='active' WHERE id=$1",[original.draft.draftId]), {code:"23514"});
    await assert.rejects(database.pool.query("DELETE FROM booking_drafts WHERE id=$1",[original.draft.draftId]), {code:"23514"});
  });

  test("creates idempotently, reloads after a new service instance, and projects through P6-T01", async () => {
    const conversationId = await createConversation(repositories, "resume");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const turnId = randomUUID();
    const state = stateFor(conversationId);
    const first = await service.createDraft({ conversationId, workflowState: state, normalizedTurnId: turnId, now: at(), lastExtractionVersion: "structured-booking-extraction-v1" });
    const replay = await service.createDraft({ conversationId, workflowState: state, normalizedTurnId: turnId, now: at(1_000), lastExtractionVersion: "structured-booking-extraction-v1" });
    assert.equal(first.created, true);
    assert.equal(replay.created, false);
    assert.equal(replay.draft.draftId, first.draft.draftId);

    const restartedService = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(2_000), config: config() });
    const resumed = await restartedService.resumeDraft({ conversationId, now: at(2_000) });
    assert.equal(resumed.status, "resumable");
    assert.equal(resumed.draft.workflowState.workflowId, state.workflowId);
    const context = projectBookingDraftToRequiredFieldContext(resumed.draft);
    const requiredFields = evaluateRequiredFields(context);
    assert.equal(requiredFields.workflowVersion, state.flowVersion);
    assert.equal(requiredFields.nextCustomerField, "device");
    assert.equal(resumed.draft.lastExtractionVersion, "structured-booking-extraction-v1");
    assert.equal(Object.hasOwn(resumed.draft.workflowState, "rawExtraction"), false);
  });

  test("updates with optimistic concurrency and deduplicates a normalized turn", async () => {
    const conversationId = await createConversation(repositories, "update");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const firstTurn = randomUUID();
    const initial = stateFor(conversationId);
    const created = await service.createDraft({ conversationId, workflowState: initial, normalizedTurnId: firstTurn, now: at() });
    const nextTurn = randomUUID();
    const nextState = changedState(initial, at(10 * 60 * 1_000), nextTurn);
    const updated = await service.updateDraft({
      draftId: created.draft.draftId,
      conversationId,
      expectedDraftVersion: created.draft.draftVersion,
      workflowState: nextState,
      normalizedTurnId: nextTurn,
      now: at(10 * 60 * 1_000),
    });
    assert.equal(updated.updated, true);
    assert.equal(updated.draft.draftVersion, 2);
    assert.equal(updated.draft.lastActivityAt, at(10 * 60 * 1_000).toISOString());

    const duplicate = await service.updateDraft({
      draftId: created.draft.draftId,
      conversationId,
      expectedDraftVersion: 1,
      workflowState: nextState,
      normalizedTurnId: nextTurn,
      now: at(20 * 60 * 1_000),
    });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.draft.draftVersion, 2);
    assert.equal(duplicate.draft.lastActivityAt, updated.draft.lastActivityAt);

    const conflictingTurn = randomUUID();
    await assert.rejects(
      service.updateDraft({
        draftId: created.draft.draftId,
        conversationId,
        expectedDraftVersion: 1,
        workflowState: changedState(nextState, at(11 * 60 * 1_000), conflictingTurn),
        normalizedTurnId: conflictingTurn,
        now: at(11 * 60 * 1_000),
      }),
      (error) => error instanceof BookingDraftError && error.code === "BOOKING_DRAFT_VERSION_CONFLICT",
    );
  });

  test("enforces conversation isolation and one active draft per conversation", async () => {
    const conversationA = await createConversation(repositories, "owner-a");
    const conversationB = await createConversation(repositories, "owner-b");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const stateA = stateFor(conversationA);
    const created = await service.createDraft({ conversationId: conversationA, workflowState: stateA, normalizedTurnId: randomUUID(), now: at() });
    await assert.rejects(service.getDraft({ draftId: created.draft.draftId, conversationId: conversationB }), (error) => error.code === "BOOKING_DRAFT_OWNERSHIP_MISMATCH");
    await assert.rejects(
      service.createDraft({ conversationId: conversationA, workflowState: stateFor(conversationA), normalizedTurnId: randomUUID(), now: at(1_000) }),
      (error) => error.code === "BOOKING_DRAFT_ALREADY_EXISTS",
    );
    await assert.rejects(
      service.updateDraft({
        draftId: created.draft.draftId,
        conversationId: conversationB,
        expectedDraftVersion: 1,
        workflowState: stateFor(conversationB),
        normalizedTurnId: randomUUID(),
        now: at(),
      }),
      (error) => error.code === "BOOKING_DRAFT_OWNERSHIP_MISMATCH",
    );
    assert.equal(await service.loadActiveDraftForConversation({ conversationId: conversationB, now: at() }), null);
  });

  test("expires at the deterministic boundary without booking or messaging side effects", async () => {
    const conversationId = await createConversation(repositories, "expiry");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const created = await service.createDraft({ conversationId, workflowState: stateFor(conversationId), normalizedTurnId: randomUUID(), now: at() });
    const expired = await service.markExpired({ draftId: created.draft.draftId, conversationId, now: at(TTL) });
    assert.equal(expired.changed, true);
    assert.equal(expired.draft.status, "expired");
    assert.deepEqual(await service.resumeDraft({ conversationId, now: at(TTL) }).then((result) => result.status), "expired");
    const repeated = await service.markExpired({ draftId: created.draft.draftId, conversationId, now: at(TTL + 1_000) });
    assert.equal(repeated.changed, false);
    const effects = await database.pool.query("SELECT (SELECT count(*) FROM bookings)::integer AS bookings, (SELECT count(*) FROM outbox_messages)::integer AS outbox");
    assert.deepEqual(effects.rows[0], { bookings: 0, outbox: 0 });
  });

  test("handles concurrent create and conflicting versioned updates safely", async () => {
    const conversationId = await createConversation(repositories, "concurrency");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const state = stateFor(conversationId);
    const normalizedTurnId = randomUUID();
    const creates = await Promise.all([
      service.createDraft({ conversationId, workflowState: state, normalizedTurnId, now: at() }),
      service.createDraft({ conversationId, workflowState: state, normalizedTurnId, now: at() }),
    ]);
    assert.equal(creates.filter((result) => result.created).length, 1);
    assert.equal(new Set(creates.map((result) => result.draft.draftId)).size, 1);
    const draftId = creates[0].draft.draftId;
    const turnA = randomUUID();
    const turnB = randomUUID();
    const results = await Promise.allSettled([
      service.updateDraft({ draftId, conversationId, expectedDraftVersion: 1, workflowState: changedState(state, at(5 * 60 * 1_000), turnA), normalizedTurnId: turnA, now: at(5 * 60 * 1_000) }),
      service.updateDraft({ draftId, conversationId, expectedDraftVersion: 1, workflowState: changedState(state, at(6 * 60 * 1_000), turnB), normalizedTurnId: turnB, now: at(6 * 60 * 1_000) }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected" && result.reason.code === "BOOKING_DRAFT_VERSION_CONFLICT").length, 1);
  });

  test("keeps terminal drafts immutable", async () => {
    const conversationId = await createConversation(repositories, "terminal");
    const service = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => at(), config: config() });
    const initial = stateFor(conversationId);
    const created = await service.createDraft({ conversationId, workflowState: initial, normalizedTurnId: randomUUID(), now: at() });
    const completionTurn = randomUUID();
    const completedState = advanceBookingVersion(initial, () => at(15 * 60 * 1_000), { status: "completed", nextAction: "BOOKING_CREATED" });
    const completed = await service.updateDraft({ draftId: created.draft.draftId, conversationId, expectedDraftVersion: 1, workflowState: completedState, normalizedTurnId: completionTurn, now: at(15 * 60 * 1_000) });
    assert.equal(completed.draft.status, "completed");
    assert.equal((await service.resumeDraft({ conversationId, now: at(16 * 60 * 1_000) })).status, "terminal");
    await assert.rejects(
      service.updateDraft({ draftId: created.draft.draftId, conversationId, expectedDraftVersion: 2, workflowState: initial, normalizedTurnId: randomUUID(), now: at(20 * 60 * 1_000) }),
      (error) => error.code === "BOOKING_DRAFT_TERMINAL",
    );
    const stored = validateBookingDraftRecord(await service.getDraft({ draftId: created.draft.draftId, conversationId }));
    assert.equal(stored.status, "completed");
  });
});
