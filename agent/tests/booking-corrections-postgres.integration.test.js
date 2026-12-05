import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { randomUUID } from "node:crypto";
import {
  BOOKING_DRAFT_SCHEMA_VERSION,
} from "../../shared/contracts/bookingDraft.js";
import { createInitialBookingWorkflowState, advanceBookingVersion, touchBookingState } from "../src/booking/state.js";
import { createBookingCorrectionService } from "../src/booking-corrections/service.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresRepositories } from "../../server/repositories/postgres/index.js";
import { createBookingDraftService } from "../../server/services/bookingDraftService.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const START = new Date("2026-08-08T10:00:00.000Z");
const CONFIG = {
  schemaVersion: BOOKING_DRAFT_SCHEMA_VERSION,
  inactivityTtlMs: 60 * 60 * 1_000,
  maxStateBytes: 262_144,
};

function at(offsetMs = 0) {
  return new Date(START.getTime() + offsetMs);
}

function correctionItem(field, operation, candidate, sourcePartId = randomUUID()) {
  return {
    field,
    operation,
    candidate,
    targetEvidence: "current_workflow_field",
    sourceParts: [sourcePartId],
    confidence: "explicit",
    source: "customer_explicit",
  };
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p6-t04-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p6-t04" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
  });
  return result.conversation.id;
}

function readyWorkflow(conversationId, time = at()) {
  const recordedAt = time.toISOString();
  let state = createInitialBookingWorkflowState({ conversationId, clock: () => time });
  state = advanceBookingVersion(state, () => time, {
    device: {
      query: "iPhone 14",
      querySource: { source: "customer_explicit", recordedAt },
      selectedDevice: { deviceId: "iphone-14", displayName: "Apple iPhone 14", brand: "Apple", deviceType: "smartphone", supported: true },
      selectedDeviceSource: { source: "tool_result", recordedAt },
      candidateDevices: [],
      confirmed: true,
    },
    issues: {
      selectedIssueIds: ["screen"],
      selectedIssueSource: { source: "tool_result", recordedAt },
      availableIssues: [{ issueId: "screen", displayName: "Screen repair", description: "Display damage", customerSelectable: true }],
      confirmed: true,
    },
    service: {
      mode: "pickup",
      modeSource: { source: "customer_explicit", recordedAt },
      postcode: "34000",
      postcodeSource: { source: "customer_explicit", recordedAt },
      serviceArea: { eligible: true, serviceMode: "pickup", reasonCode: "ELIGIBLE", coverageAreaLabel: "Fixture area" },
      serviceAreaSource: { source: "tool_result", recordedAt },
    },
    contact: {
      name: "Fixture Customer",
      nameSource: { source: "customer_explicit", recordedAt },
      phone: "+900000000000",
      phoneSource: { source: "customer_explicit", recordedAt },
      email: "fixture@example.test",
      emailSource: { source: "customer_explicit", recordedAt },
    },
    schedule: {
      requestedDate: "2026-08-14",
      requestedDateSource: { source: "customer_explicit", recordedAt },
      requestedWindow: "afternoon",
      requestedWindowSource: { source: "customer_explicit", recordedAt },
    },
    estimate: {
      authoritativeResult: { currency: "TRY", minPrice: 1000, maxPrice: 1500, timeEstimate: "1 hour", issues: [{ id: "screen", name: "Screen repair", description: "Display damage" }], warnings: [], assumptions: [] },
      retrievedAt: recordedAt,
      inputFingerprint: "e".repeat(64),
      source: "tool_result",
    },
  });
  return touchBookingState(state, () => time, {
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
      requestedAt: recordedAt,
      trusted: {
        confirmationId: randomUUID(),
        workflowId: state.workflowId,
        normalizedTurnId: randomUUID(),
        reviewVersion: state.version,
        confirmedAt: recordedAt,
        source: "customer_explicit",
      },
    },
  });
}

function createService(repositories, time = at()) {
  return createBookingDraftService({ repository: repositories.bookingDraftRepository, clock: () => time, config: CONFIG });
}

describe("P6-T04 PostgreSQL correction persistence", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  test("persists stale state, reloads it after service restart, and deduplicates a replay", async () => {
    const conversationId = await createConversation(repositories, "restart");
    const draftService = createService(repositories);
    const correctionService = createBookingCorrectionService({ draftService });
    const initial = readyWorkflow(conversationId);
    const created = await draftService.createDraft({ conversationId, workflowState: initial, normalizedTurnId: randomUUID(), now: at() });
    const normalizedTurnId = randomUUID();
    const command = {
      conversationId,
      draftId: created.draft.draftId,
      expectedDraftVersion: created.draft.draftVersion,
      normalizedTurnId,
      correction: correctionItem("device", "replace", { query: "iPhone 15" }),
      now: at(1_000).toISOString(),
    };

    const applied = await correctionService.applyCorrection(command);
    assert.equal(applied.changed, true);
    assert.equal(applied.draftVersion, 2);
    assert.equal(applied.draft.workflowState.estimate, null);
    assert.equal(applied.draft.workflowState.service.serviceArea.eligible, true);
    assert.equal(applied.draft.workflowState.review, null);
    assert.equal(applied.draft.workflowState.confirmation.trusted, null);
    assert.equal(applied.draft.correctionState.applied.length, 1);

    const restartedDraftService = createService(repositories, at(2_000));
    const reloaded = await restartedDraftService.getDraft({ draftId: created.draft.draftId, conversationId });
    assert.equal(reloaded.draftVersion, 2);
    assert.equal(reloaded.workflowState.device.query, "iPhone 15");
    assert.equal(reloaded.correctionState.staleFields.includes("estimate"), true);
    assert.equal(reloaded.correctionState.staleFields.includes("review"), true);

    const replay = await createBookingCorrectionService({ draftService: restartedDraftService }).applyCorrection(command);
    assert.equal(replay.changed, false);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.draftVersion, 2);
    const afterReplay = await restartedDraftService.getDraft({ draftId: created.draft.draftId, conversationId });
    assert.equal(afterReplay.draftVersion, 2);
    assert.equal(afterReplay.correctionState.applied.length, 1);
    assert.equal(afterReplay.lastActivityAt, at(1_000).toISOString());
  });

  test("persists a non-authoritative address candidate without changing required-field applicability", async () => {
    const conversationId = await createConversation(repositories, "address");
    const draftService = createService(repositories);
    const created = await draftService.createDraft({ conversationId, workflowState: readyWorkflow(conversationId), normalizedTurnId: randomUUID(), now: at(3_000) });
    const result = await createBookingCorrectionService({ draftService }).applyCorrection({
      conversationId,
      draftId: created.draft.draftId,
      expectedDraftVersion: 1,
      normalizedTurnId: randomUUID(),
      correction: correctionItem("address", "replace", { line1: "Fixture Street", city: "Istanbul" }),
      now: at(4_000).toISOString(),
    });
    assert.deepEqual(result.draft.correctionState.addressCandidate, { line1: "Fixture Street", city: "Istanbul" });
    assert.deepEqual(result.invalidatedFields, []);
    assert.equal(result.draft.workflowState.service.serviceArea.eligible, true);
    const restarted = createService(repositories, at(5_000));
    const reloaded = await restarted.getDraft({ draftId: created.draft.draftId, conversationId });
    assert.deepEqual(reloaded.correctionState.addressCandidate, { line1: "Fixture Street", city: "Istanbul" });
  });

  test("serializes concurrent corrections with one version winner and no partial update", async () => {
    const conversationId = await createConversation(repositories, "concurrency");
    const draftService = createService(repositories);
    const created = await draftService.createDraft({
      conversationId,
      workflowState: readyWorkflow(conversationId),
      normalizedTurnId: randomUUID(),
      now: at(5_000),
    });
    let reads = 0;
    let release;
    const barrier = new Promise((resolve) => { release = resolve; });
    const gatedDraftService = {
      async getDraft(input) {
        const draft = await draftService.getDraft(input);
        reads += 1;
        if (reads === 2) release();
        if (reads <= 2) await barrier;
        return draft;
      },
      updateDraft: (...args) => draftService.updateDraft(...args),
    };
    const correctionService = createBookingCorrectionService({ draftService: gatedDraftService });
    const base = {
      conversationId,
      draftId: created.draft.draftId,
      expectedDraftVersion: 1,
      now: at(6_000).toISOString(),
    };
    const results = await Promise.allSettled([
      correctionService.applyCorrection({ ...base, normalizedTurnId: randomUUID(), correction: correctionItem("phone", "replace", { text: "+900000000001" }) }),
      correctionService.applyCorrection({ ...base, normalizedTurnId: randomUUID(), correction: correctionItem("email", "replace", { text: "new@example.test" }) }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected" && result.reason.code === "BOOKING_CORRECTION_VERSION_CONFLICT").length, 1);
    const winner = await draftService.getDraft({ draftId: created.draft.draftId, conversationId });
    assert.equal(winner.draftVersion, 2);
    assert.equal(winner.correctionState.applied.length, 1);
    assert.equal(winner.workflowState.review, null);
    assert.equal(winner.workflowState.estimate !== null, true);
  });

  test("same normalized turn is idempotent even when both callers race before the first commit", async () => {
    const conversationId = await createConversation(repositories, "duplicate-race");
    const draftService = createService(repositories);
    const created = await draftService.createDraft({
      conversationId,
      workflowState: readyWorkflow(conversationId),
      normalizedTurnId: randomUUID(),
      now: at(10_000),
    });
    let reads = 0;
    let release;
    const barrier = new Promise((resolve) => { release = resolve; });
    const gatedDraftService = {
      async getDraft(input) {
        const draft = await draftService.getDraft(input);
        reads += 1;
        if (reads === 2) release();
        if (reads <= 2) await barrier;
        return draft;
      },
      updateDraft: (...args) => draftService.updateDraft(...args),
    };
    const correctionService = createBookingCorrectionService({ draftService: gatedDraftService });
    const normalizedTurnId = randomUUID();
    const base = {
      conversationId,
      draftId: created.draft.draftId,
      expectedDraftVersion: 1,
      normalizedTurnId,
      now: at(11_000).toISOString(),
      correction: correctionItem("phone", "replace", { text: "+900000000001" }),
    };
    const results = await Promise.all([correctionService.applyCorrection(base), correctionService.applyCorrection(base)]);
    assert.equal(results.filter((result) => result.changed).length, 1);
    assert.equal(results.filter((result) => result.duplicate).length, 1);
    const stored = await draftService.getDraft({ draftId: created.draft.draftId, conversationId });
    assert.equal(stored.draftVersion, 2);
    assert.equal(stored.correctionState.applied.length, 1);
  });

  test("keeps two conversations isolated while corrections run in parallel", async () => {
    const conversationA = await createConversation(repositories, "isolation-a");
    const conversationB = await createConversation(repositories, "isolation-b");
    const draftService = createService(repositories);
    const [draftA, draftB] = await Promise.all([
      draftService.createDraft({ conversationId: conversationA, workflowState: readyWorkflow(conversationA), normalizedTurnId: randomUUID(), now: at(15_000) }),
      draftService.createDraft({ conversationId: conversationB, workflowState: readyWorkflow(conversationB), normalizedTurnId: randomUUID(), now: at(15_000) }),
    ]);
    const correctionService = createBookingCorrectionService({ draftService });
    await Promise.all([
      correctionService.applyCorrection({ conversationId: conversationA, draftId: draftA.draft.draftId, expectedDraftVersion: 1, normalizedTurnId: randomUUID(), correction: correctionItem("phone", "replace", { text: "+900000000001" }), now: at(16_000).toISOString() }),
      correctionService.applyCorrection({ conversationId: conversationB, draftId: draftB.draft.draftId, expectedDraftVersion: 1, normalizedTurnId: randomUUID(), correction: correctionItem("email", "replace", { text: "other@example.test" }), now: at(16_000).toISOString() }),
    ]);
    const [storedA, storedB] = await Promise.all([
      draftService.getDraft({ draftId: draftA.draft.draftId, conversationId: conversationA }),
      draftService.getDraft({ draftId: draftB.draft.draftId, conversationId: conversationB }),
    ]);
    assert.equal(storedA.workflowState.contact.phone, "+900000000001");
    assert.equal(storedA.workflowState.contact.email, "fixture@example.test");
    assert.equal(storedB.workflowState.contact.email, "other@example.test");
    assert.equal(storedB.workflowState.contact.phone, "+900000000000");
  });
});
