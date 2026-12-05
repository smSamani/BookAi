import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { BOOKING_DRAFT_SCHEMA_VERSION } from "../../shared/contracts/bookingDraft.js";
import { createInitialBookingWorkflowState } from "../src/booking/state.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresRepositories } from "../../server/repositories/postgres/index.js";
import { createBookingDraftService } from "../../server/services/bookingDraftService.js";
import { createBookingDraftLifecycleService } from "../../server/services/bookingDraftLifecycleService.js";
import { createConversationWorkflowContextService } from "../../server/services/conversationWorkflowContextService.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const START = new Date("2026-08-08T10:00:00.000Z");
const TTL = 60 * 60 * 1_000;
const CONFIG = {
  schemaVersion: BOOKING_DRAFT_SCHEMA_VERSION,
  inactivityTtlMs: TTL,
  maxStateBytes: 262_144,
};

function at(offsetMs = 0) {
  return new Date(START.getTime() + offsetMs);
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p6-t06-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p6-t06" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
  });
  return result.conversation.id;
}

function createServices(repositories, clock = () => at()) {
  const draftService = createBookingDraftService({
    repository: repositories.bookingDraftRepository,
    clock,
    config: CONFIG,
  });
  const contextService = createConversationWorkflowContextService({
    repository: repositories.conversationWorkflowContextRepository,
    bookingDraftService: draftService,
    clock,
  });
  const lifecycle = createBookingDraftLifecycleService({ draftService });
  return { draftService, contextService, lifecycle };
}

async function createFixture(repositories, label, time = at()) {
  const conversationId = await createConversation(repositories, label);
  const { draftService, contextService, lifecycle } = createServices(repositories, () => time);
  const workflowState = createInitialBookingWorkflowState({ conversationId, clock: () => time });
  const created = await draftService.createDraft({
    conversationId,
    workflowState,
    normalizedTurnId: randomUUID(),
    now: time,
  });
  return { conversationId, draftService, contextService, lifecycle, created: created.draft };
}

function switchCommand(fixture, { turnId = randomUUID(), expectedContextVersion = 0, now = at() } = {}) {
  return {
    conversationId: fixture.conversationId,
    sourceWorkflowType: "booking",
    sourceWorkflowId: fixture.created.workflowId,
    sourceDraftId: fixture.created.draftId,
    targetIntent: "status",
    normalizedTurnId: turnId,
    expectedContextVersion,
    now: now.toISOString(),
  };
}

function updateCommand(fixture, temporaryWorkflowId, { turnId = randomUUID(), expectedContextVersion, status, now = at() } = {}) {
  return {
    conversationId: fixture.conversationId,
    temporaryWorkflowId,
    status,
    normalizedTurnId: turnId,
    expectedContextVersion,
    now: now.toISOString(),
  };
}

function returnCommand(fixture, temporaryWorkflowId, { turnId = randomUUID(), expectedContextVersion, now = at() } = {}) {
  return {
    conversationId: fixture.conversationId,
    temporaryWorkflowId,
    normalizedTurnId: turnId,
    expectedContextVersion,
    now: now.toISOString(),
  };
}

describe("P6-T06 PostgreSQL temporary intent switching", {
  skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  test("switches to status and returns without changing the persisted booking draft", async () => {
    const fixture = await createFixture(repositories, "basic");
    const before = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });
    const switched = await fixture.contextService.switchToStatus(switchCommand(fixture));
    const afterSwitch = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });

    assert.deepEqual(afterSwitch, before);
    assert.equal(switched.changed, true);
    assert.equal(switched.primaryPreserved, true);
    assert.equal(switched.primaryDraftStatus, "active");
    assert.equal(switched.context.primaryWorkflow.draftId, before.draftId);
    assert.equal(switched.context.temporaryWorkflow.type, "status");
    assert.equal(switched.nextCustomerField, "device");

    const completed = await fixture.contextService.updateTemporaryStatus(updateCommand(
      fixture,
      switched.context.temporaryWorkflow.workflowId,
      { status: "completed", expectedContextVersion: switched.contextVersion },
    ));
    const returned = await fixture.contextService.returnToBooking(returnCommand(
      fixture,
      switched.context.temporaryWorkflow.workflowId,
      { expectedContextVersion: completed.contextVersion },
    ));
    const afterReturn = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });

    assert.equal(returned.context.temporaryWorkflow, null);
    assert.equal(returned.context.primaryWorkflow.draftId, before.draftId);
    assert.deepEqual(afterReturn, before);
    assert.equal(returned.nextCustomerField, "device");
  });

  test("supports multiple historical status lookups while keeping one primary creation draft", async () => {
    const fixture = await createFixture(repositories, "multiple-status");
    const first = await fixture.contextService.switchToStatus(switchCommand(fixture, { now: at(1_000) }));
    const firstDone = await fixture.contextService.updateTemporaryStatus(updateCommand(
      fixture,
      first.context.temporaryWorkflow.workflowId,
      { status: "completed", expectedContextVersion: first.contextVersion, now: at(2_000) },
    ));
    const second = await fixture.contextService.switchToStatus(switchCommand(fixture, {
      expectedContextVersion: firstDone.contextVersion,
      now: at(3_000),
    }));
    assert.notEqual(second.context.temporaryWorkflow.workflowId, first.context.temporaryWorkflow.workflowId);
    assert.equal(second.context.primaryWorkflow.draftId, fixture.created.draftId);
    const secondDone = await fixture.contextService.updateTemporaryStatus(updateCommand(
      fixture,
      second.context.temporaryWorkflow.workflowId,
      { status: "not_verified", expectedContextVersion: second.contextVersion, now: at(4_000) },
    ));
    const returned = await fixture.contextService.returnToBooking(returnCommand(
      fixture,
      second.context.temporaryWorkflow.workflowId,
      { expectedContextVersion: secondDone.contextVersion, now: at(5_000) },
    ));
    const drafts = await database.pool.query(
      "SELECT count(*)::integer AS count FROM booking_drafts WHERE conversation_id = $1",
      [fixture.conversationId],
    );
    const events = await database.pool.query(
      "SELECT action FROM conversation_workflow_context_events WHERE conversation_id = $1 ORDER BY created_at, id",
      [fixture.conversationId],
    );

    assert.equal(returned.context.primaryWorkflow.draftId, fixture.created.draftId);
    assert.equal(drafts.rows[0].count, 1);
    assert.deepEqual(events.rows.map((row) => row.action), [
      "switch_to_status",
      "update_temporary",
      "switch_to_status",
      "update_temporary",
      "return_to_booking",
    ]);
  });

  test("keeps explicit pause separate and never implicitly resumes a paused draft", async () => {
    const fixture = await createFixture(repositories, "paused");
    const paused = await fixture.lifecycle.applyLifecycle({
      conversationId: fixture.conversationId,
      draftId: fixture.created.draftId,
      expectedDraftVersion: 1,
      normalizedTurnId: randomUUID(),
      action: "pause",
      now: at(1_000).toISOString(),
    });
    const pausedDraft = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });
    const switched = await fixture.contextService.switchToStatus(switchCommand(fixture, { now: at(2_000) }));
    const completed = await fixture.contextService.updateTemporaryStatus(updateCommand(
      fixture,
      switched.context.temporaryWorkflow.workflowId,
      { status: "completed", expectedContextVersion: switched.contextVersion, now: at(3_000) },
    ));
    const returned = await fixture.contextService.returnToBooking(returnCommand(
      fixture,
      switched.context.temporaryWorkflow.workflowId,
      { expectedContextVersion: completed.contextVersion, now: at(4_000) },
    ));
    const after = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });

    assert.equal(paused.currentStatus, "paused");
    assert.equal(returned.primaryDraftStatus, "paused");
    assert.equal(returned.requiredFieldEvaluation.lifecycleStatus, "paused");
    assert.equal(returned.nextSystemAction, "none");
    assert.deepEqual(after, pausedDraft);
  });

  test("does not extend the booking TTL while status context remains active", async () => {
    const fixture = await createFixture(repositories, "ttl");
    const switched = await fixture.contextService.switchToStatus(switchCommand(fixture, { now: at(100) }));
    const untouched = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });
    assert.equal(untouched.lastActivityAt, at().toISOString());
    assert.equal(untouched.expiresAt, at(TTL).toISOString());

    await assert.rejects(
      fixture.contextService.returnToBooking(returnCommand(
        fixture,
        switched.context.temporaryWorkflow.workflowId,
        { expectedContextVersion: switched.contextVersion, now: at(TTL + 1) },
      )),
      (error) => error.code === "WORKFLOW_CONTEXT_PRIMARY_NOT_RESUMABLE",
    );
    const expired = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });
    const context = await fixture.contextService.getContext({ conversationId: fixture.conversationId });
    assert.equal(expired.status, "expired");
    assert.equal(expired.lastActivityAt, at().toISOString());
    assert.equal(expired.expiresAt, at(TTL).toISOString());
    assert.equal(context.temporaryWorkflow.workflowId, switched.context.temporaryWorkflow.workflowId);
  });

  test("replays an identical switch without a second context version or draft change", async () => {
    const fixture = await createFixture(repositories, "replay");
    const command = switchCommand(fixture, { now: at(1_000) });
    const first = await fixture.contextService.switchToStatus(command);
    const draftAfterFirst = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });
    const replay = await fixture.contextService.switchToStatus(command);
    const draftAfterReplay = await fixture.draftService.getDraft({ draftId: fixture.created.draftId, conversationId: fixture.conversationId });

    assert.equal(first.changed, true);
    assert.equal(replay.changed, false);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.contextVersion, first.contextVersion);
    assert.deepEqual(draftAfterReplay, draftAfterFirst);
  });

  test("does not attach a replacement booking to a remaining temporary context", async () => {
    const fixture = await createFixture(repositories, "restart-during-status");
    const switched = await fixture.contextService.switchToStatus(switchCommand(fixture, { now: at(1_000) }));
    const restarted = await fixture.lifecycle.applyLifecycle({
      conversationId: fixture.conversationId,
      draftId: fixture.created.draftId,
      expectedDraftVersion: 1,
      normalizedTurnId: randomUUID(),
      action: "restart",
      now: at(2_000).toISOString(),
    });
    const replacement = await fixture.draftService.getDraft({
      conversationId: fixture.conversationId,
      draftId: restarted.currentDraftId,
    });

    await assert.rejects(
      fixture.contextService.registerPrimaryBooking({
        conversationId: fixture.conversationId,
        primaryWorkflowType: "booking",
        primaryWorkflowId: replacement.workflowId,
        draftId: replacement.draftId,
        normalizedTurnId: randomUUID(),
        expectedContextVersion: switched.contextVersion,
        now: at(3_000).toISOString(),
      }),
      (error) => error.code === "WORKFLOW_CONTEXT_TEMPORARY_PRESENT",
    );
    const context = await fixture.contextService.getContext({ conversationId: fixture.conversationId });
    assert.equal(context.primaryWorkflow.draftId, fixture.created.draftId);
    assert.equal(context.temporaryWorkflow.workflowId, switched.context.temporaryWorkflow.workflowId);
  });

  test("allows only one concurrent switch against a context version", async () => {
    const fixture = await createFixture(repositories, "concurrency");
    const results = await Promise.allSettled([
      fixture.contextService.switchToStatus(switchCommand(fixture, { turnId: randomUUID(), now: at(1_000) })),
      fixture.contextService.switchToStatus(switchCommand(fixture, { turnId: randomUUID(), now: at(2_000) })),
    ]);
    assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
    const rejected=results.filter(item=>item.status==="rejected");
    const rejectionCodes=rejected.map(item=>item.reason?.code??"unknown");
    const safeCode=value=>typeof value==="string"&&/^[a-zA-Z0-9_]{1,80}$/.test(value)?value:"unknown";
    const diagnostics=rejected.map(item=>[item.reason?.code,item.reason?.cause?.code,item.reason?.cause?.cause?.code].map(safeCode).join("/"));
    assert.equal(rejectionCodes.filter(code=>code==="WORKFLOW_CONTEXT_VERSION_CONFLICT").length, 1, `Rejected codes: ${diagnostics.join(",")}`);
    const context = await fixture.contextService.getContext({ conversationId: fixture.conversationId });
    assert.equal(context.contextVersion, 1);
    assert.equal(context.temporaryWorkflow.status, "active");
  });

  test("preserves ownership across service restart and rejects cross-customer attachment", async () => {
    const fixture = await createFixture(repositories, "restart-owner");
    const switched = await fixture.contextService.switchToStatus(switchCommand(fixture, { now: at(1_000) }));
    const restarted = createServices(repositories, () => at(2_000));
    const reloaded = await restarted.contextService.getContext({ conversationId: fixture.conversationId });
    assert.equal(reloaded.primaryWorkflow.draftId, fixture.created.draftId);
    assert.equal(reloaded.temporaryWorkflow.workflowId, switched.context.temporaryWorkflow.workflowId);

    const other = await createFixture(repositories, "other-owner");
    await assert.rejects(
      other.contextService.switchToStatus(switchCommand({ ...other, created: fixture.created }, { now: at(3_000) })),
      (error) => error.code === "WORKFLOW_CONTEXT_PRIMARY_NOT_FOUND",
    );
    assert.equal(await other.contextService.getContext({ conversationId: other.conversationId }), null);
  });
});
