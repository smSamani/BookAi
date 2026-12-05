import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createEscalationService } from "../services/escalationService.js";
import { createUnknownAnswerEscalationService } from "../services/unknownAnswerEscalationService.js";

const availability = await probeTestDatabase();
const NOW = new Date("2026-08-10T10:00:00.000Z");

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t02-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t02" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  });
  return result.conversation.id;
}

async function createTurn(pool, conversationId) {
  const id = randomUUID();
  const timestamp = NOW.toISOString();
  await pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [id, conversationId, randomUUID(), timestamp, new Date(NOW.getTime() + 1_000).toISOString(), new Date(NOW.getTime() + 60_000).toISOString()],
  );
  return id;
}

function classification() {
  return {
    intent: "unknown",
    confidence: 0.8,
    source: "fallback",
    requiresClarification: true,
    reasonCodes: ["UNSUPPORTED_QUESTION"],
    classifierVersion: "intent-classifier-v1",
    policyVersion: "intent-policy-v1",
  };
}

function request(conversationId, sourceTurnId, createOperationId) {
  return {
    conversationId,
    sourceTurnId,
    sourceWorkflowId: null,
    sourceRunId: null,
    intentClassification: classification(),
    workflowContext: "booking",
    guidanceOutcome: null,
    language: "en",
    contentTrust: "customer_authored",
    createOperationId,
  };
}

describe("P7-T02 PostgreSQL unknown-answer escalation integration", {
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

  test("creates one pending ticket for one infrastructure operation and survives service recreation", async () => {
    const conversationId = await createConversation(repositories, "replay");
    const sourceTurnId = await createTurn(database.pool, conversationId);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
    const coordinator = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
    const operationId = randomUUID();
    const first = await coordinator.process(request(conversationId, sourceTurnId, operationId));
    const replay = await createUnknownAnswerEscalationService({
      escalationService: createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW }),
      clock: () => NOW,
    }).process(request(conversationId, sourceTurnId, operationId));
    assert.equal(first.created, true);
    assert.equal(first.ticket.status, "pending");
    assert.equal(first.ticket.stateVersion, 1);
    assert.equal(replay.created, false);
    assert.equal(replay.ticket.ticketId, first.ticket.ticketId);
    assert.equal(replay.ticket.duplicate, true);
    const loaded = await escalation.getTicket({ ticketId: first.ticket.ticketId, conversationId });
    assert.equal(loaded.status, "pending");
    assert.equal(loaded.stateVersion, 1);
    assert.equal((await escalation.listTickets({ conversationId })).length, 1);
    assert.equal((await repositories.conversationRepository.findConversationById(conversationId)).status, "active");
  });

  test("does not perform semantic deduplication across separate source turns", async () => {
    const conversationId = await createConversation(repositories, "separate-turns");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
    const coordinator = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
    const first = await coordinator.process(request(conversationId, firstTurn, randomUUID()));
    const second = await coordinator.process(request(conversationId, secondTurn, randomUUID()));
    assert.equal(first.created, true);
    assert.equal(second.created, true);
    assert.notEqual(first.ticket.ticketId, second.ticket.ticketId);
    assert.equal((await escalation.listTickets({ conversationId })).length, 2);
  });

  test("preserves source-turn ownership and returns no fake ticket across customers", async () => {
    const firstConversation = await createConversation(repositories, "owner-a");
    const secondConversation = await createConversation(repositories, "owner-b");
    const firstTurn = await createTurn(database.pool, firstConversation);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
    const coordinator = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
    const result = await coordinator.process(request(secondConversation, firstTurn, randomUUID()));
    assert.equal(result.created, false);
    assert.equal(result.ticket, null);
    assert.equal(result.nextStep, "safe_failure");
    assert.equal((await escalation.listTickets({ conversationId: secondConversation })).length, 0);
  });
});
