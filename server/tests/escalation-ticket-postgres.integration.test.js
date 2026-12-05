import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createInitialBookingWorkflowState } from "../../agent/src/booking/state.js";
import { createConversationWorkflowContextService } from "../services/conversationWorkflowContextService.js";
import { createBookingDraftService } from "../services/bookingDraftService.js";
import { createEscalationService, EscalationTicketError } from "../services/escalationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { BOOKING_DRAFT_SCHEMA_VERSION } from "../../shared/contracts/bookingDraft.js";

const availability = await probeTestDatabase();
const START = new Date("2026-08-09T12:00:00.000Z");
const CONFIG = {
  schemaVersion: BOOKING_DRAFT_SCHEMA_VERSION,
  inactivityTtlMs: 60 * 60 * 1_000,
  maxStateBytes: 262_144,
};

function at(offsetMs = 0) {
  return new Date(START.getTime() + offsetMs).toISOString();
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t01-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t01" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return result.conversation.id;
}

async function createTurn(pool, conversationId, offsetMs = 0) {
  const id = randomUUID();
  const time = at(offsetMs);
  await pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [id, conversationId, randomUUID(), time, at(offsetMs + 1_000), at(offsetMs + 60_000)],
  );
  return id;
}

function createCommand({ conversationId, sourceTurnId, operationId = randomUUID(), category = "unknown", offsetMs = 0 } = {}) {
  return {
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category,
    normalizedQuestionFingerprint: "b".repeat(64),
    createOperationId: operationId,
    safeContext: { intent: category, conversationWorkflowType: "booking", language: "en" },
    createdAt: at(offsetMs),
  };
}

function createServices(repositories, clock = () => new Date(at())) {
  const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock });
  const drafts = createBookingDraftService({ repository: repositories.bookingDraftRepository, clock, config: CONFIG });
  const contexts = createConversationWorkflowContextService({
    repository: repositories.conversationWorkflowContextRepository,
    bookingDraftService: drafts,
    clock,
  });
  return { escalation, drafts, contexts };
}

describe("P7-T01 PostgreSQL escalation foundation", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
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

  test("creates an opaque pending ticket, persists ownership, and survives service restart", async () => {
    const conversationId = await createConversation(repositories, "restart");
    const sourceTurnId = await createTurn(database.pool, conversationId);
    const command = createCommand({ conversationId, sourceTurnId });
    const first = createServices(repositories).escalation;
    const created = await first.createTicket(command);
    assert.equal(created.status, "pending");
    assert.equal(created.stateVersion, 1);
    assert.equal(created.duplicate, false);

    const restarted = createServices(repositories, () => new Date(at(5_000))).escalation;
    const loaded = await restarted.getTicket({ ticketId: created.ticketId, conversationId });
    assert.equal(loaded.ticketId, created.ticketId);
    assert.equal(loaded.conversationId, conversationId);
    assert.equal(loaded.sourceTurnId, sourceTurnId);
    assert.equal(loaded.status, "pending");
    assert.equal(loaded.stateVersion, 1);
    assert.equal(loaded.schemaVersion, "escalation-ticket-v1");
    assert.equal(loaded.stateMachineVersion, "escalation-state-machine-v1");
    assert.equal(loaded.safeContext.language, "en");
  });

  test("enforces source-turn ownership and permits multiple historical tickets", async () => {
    const firstConversation = await createConversation(repositories, "owner-a");
    const secondConversation = await createConversation(repositories, "owner-b");
    const firstTurn = await createTurn(database.pool, firstConversation, 10);
    const secondTurn = await createTurn(database.pool, firstConversation, 20);
    const service = createServices(repositories).escalation;
    const first = await service.createTicket(createCommand({ conversationId: firstConversation, sourceTurnId: firstTurn, offsetMs: 10 }));
    const second = await service.createTicket(createCommand({ conversationId: firstConversation, sourceTurnId: secondTurn, offsetMs: 20, category: "human_help" }));
    assert.notEqual(first.ticketId, second.ticketId);
    assert.equal((await service.listTickets({ conversationId: firstConversation })).length, 2);
    await assert.rejects(
      service.getTicket({ ticketId: first.ticketId, conversationId: secondConversation }),
      (error) => error instanceof EscalationTicketError && error.code === "ESCALATION_TICKET_OWNERSHIP_MISMATCH",
    );
    await assert.rejects(
      service.transitionTicket({
        ticketId: first.ticketId,
        conversationId: secondConversation,
        expectedStateVersion: 1,
        action: "cancel",
        operationId: randomUUID(),
        requestedAt: at(30),
      }),
      (error) => error instanceof EscalationTicketError && error.code === "ESCALATION_TICKET_OWNERSHIP_MISMATCH",
    );
  });

  test("makes creation and every lifecycle transition idempotent", async () => {
    const conversationId = await createConversation(repositories, "idempotency");
    const sourceTurnId = await createTurn(database.pool, conversationId, 40);
    const command = createCommand({ conversationId, sourceTurnId, offsetMs: 40 });
    const service = createServices(repositories).escalation;
    const created = await service.createTicket(command);
    const replay = await service.createTicket(command);
    assert.equal(replay.ticketId, created.ticketId);
    assert.equal(replay.duplicate, true);

    let expectedVersion = 1;
    const actions = [
      ["mark_notified", 50],
      ["accept_answer", 60],
      ["begin_delivery", 70],
      ["complete_delivery", 80],
    ];
    for (const [action, offsetMs] of actions) {
      const operationId = randomUUID();
      const commandForTransition = {
        ticketId: created.ticketId,
        conversationId,
        expectedStateVersion: expectedVersion,
        action,
        operationId,
        requestedAt: at(offsetMs),
      };
      const applied = await service.transitionTicket(commandForTransition);
      assert.equal(applied.duplicate, false);
      const duplicate = await service.transitionTicket(commandForTransition);
      assert.equal(duplicate.duplicate, true);
      assert.equal(duplicate.currentStateVersion, applied.currentStateVersion);
      expectedVersion += 1;
    }
    const final = await service.getTicket({ ticketId: created.ticketId, conversationId });
    assert.equal(final.status, "completed");
    assert.equal(final.stateVersion, 5);
    await assert.rejects(
      service.transitionTicket({
        ticketId: created.ticketId,
        conversationId,
        expectedStateVersion: 5,
        action: "cancel",
        operationId: randomUUID(),
        requestedAt: at(90),
      }),
      (error) => error.code === "ESCALATION_TICKET_TRANSITION_INVALID",
    );
  });

  test("allows one concurrent transition and rejects the stale writer", async () => {
    const conversationId = await createConversation(repositories, "concurrency");
    const sourceTurnId = await createTurn(database.pool, conversationId, 100);
    const serviceA = createServices(repositories).escalation;
    const serviceB = createServices(repositories).escalation;
    const ticket = await serviceA.createTicket(createCommand({ conversationId, sourceTurnId, offsetMs: 100 }));
    const results = await Promise.allSettled([
      serviceA.transitionTicket({ ticketId: ticket.ticketId, conversationId, expectedStateVersion: 1, action: "mark_notified", operationId: randomUUID(), requestedAt: at(110) }),
      serviceB.transitionTicket({ ticketId: ticket.ticketId, conversationId, expectedStateVersion: 1, action: "cancel", operationId: randomUUID(), requestedAt: at(111) }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
    assert.equal(results.find((result) => result.status === "rejected").reason.code, "ESCALATION_TICKET_VERSION_CONFLICT");
    assert.equal((await serviceA.getTicket({ ticketId: ticket.ticketId, conversationId })).stateVersion, 2);
  });

  test("keeps a pending escalation asynchronous and leaves booking/status context usable", async () => {
    const conversationId = await createConversation(repositories, "nonblocking");
    const sourceTurnId = await createTurn(database.pool, conversationId, 130);
    const services = createServices(repositories, () => new Date(at(130)));
    const ticket = await services.escalation.createTicket(createCommand({ conversationId, sourceTurnId, offsetMs: 130 }));
    const workflowState = createInitialBookingWorkflowState({ conversationId, clock: () => new Date(at(130)) });
    const draft = await services.drafts.createDraft({ conversationId, workflowState, normalizedTurnId: randomUUID(), now: at(130) });
    const registered = await services.contexts.registerPrimaryBooking({
      conversationId,
      normalizedTurnId: randomUUID(),
      expectedContextVersion: 0,
      primaryWorkflowType: "booking",
      primaryWorkflowId: draft.draft.workflowId,
      draftId: draft.draft.draftId,
      now: at(131),
    });
    const status = await services.contexts.switchToStatus({
      conversationId,
      normalizedTurnId: randomUUID(),
      expectedContextVersion: registered.contextVersion,
      sourceWorkflowType: "booking",
      sourceWorkflowId: draft.draft.workflowId,
      sourceDraftId: draft.draft.draftId,
      targetIntent: "status",
      now: at(132),
    });
    assert.equal(ticket.status, "pending");
    assert.equal(status.context.temporaryWorkflow.type, "status");
    assert.equal((await services.escalation.getTicket({ ticketId: ticket.ticketId, conversationId })).status, "pending");
    const conversation = await repositories.conversationRepository.findConversationById(conversationId);
    assert.equal(conversation.status, "active");
  });
});
