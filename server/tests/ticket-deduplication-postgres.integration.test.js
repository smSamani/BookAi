import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createUnknownAnswerEscalationService } from "../services/unknownAnswerEscalationService.js";
import { createTicketDeduplicationService } from "../services/ticketDeduplicationService.js";
import { createTicketQuestionFingerprint } from "../services/ticketQuestionFingerprint.js";
import { createEscalationService } from "../services/escalationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const availability = await probeTestDatabase();
const NOW = new Date("2026-08-10T12:00:00.000Z");

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t03-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t03" },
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

function request(conversationId, sourceTurnId, normalizedQuestionFingerprint, createOperationId = randomUUID()) {
  return {
    conversationId,
    sourceTurnId,
    intentClassification: {
      intent: "unknown",
      confidence: 0.8,
      source: "fallback",
      requiresClarification: true,
      reasonCodes: ["UNSUPPORTED_QUESTION"],
      classifierVersion: "intent-classifier-v1",
      policyVersion: "intent-policy-v1",
    },
    workflowContext: "booking",
    guidanceOutcome: null,
    language: "en",
    contentTrust: "customer_authored",
    normalizedQuestionFingerprint,
    createOperationId,
  };
}

function createServices(repositories) {
  const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
  const unknownAnswerEscalation = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
  return {
    escalation,
    deduplication: createTicketDeduplicationService({ unknownAnswerEscalation }),
  };
}

describe("P7-T03 PostgreSQL ticket deduplication", {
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

  test("reuses one unresolved ticket across repeated source turns", async () => {
    const conversationId = await createConversation(repositories, "repeat");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId);
    const fingerprint = createTicketQuestionFingerprint({ question: "What is the status of my repair?", category: "unknown", language: "en" });
    const services = createServices(repositories);

    const first = await services.deduplication.process(request(conversationId, firstTurn, fingerprint));
    const repeated = await services.deduplication.process(request(conversationId, secondTurn, fingerprint));

    assert.equal(first.created, true);
    assert.equal(first.deduplicated, false);
    assert.equal(repeated.created, false);
    assert.equal(repeated.deduplicated, true);
    assert.equal(repeated.ticket.ticketId, first.ticket.ticketId);
    assert.equal(repeated.ticket.status, "pending");
    assert.equal((await services.escalation.listTickets({ conversationId })).length, 1);
  });

  test("serializes concurrent repeated questions and creates exactly one active ticket", async () => {
    const conversationId = await createConversation(repositories, "concurrent");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId);
    const fingerprint = createTicketQuestionFingerprint({ question: "Can someone answer this repair question?", category: "unknown", language: "en" });
    const services = createServices(repositories);
    const results = await Promise.all([
      services.deduplication.process(request(conversationId, firstTurn, fingerprint)),
      services.deduplication.process(request(conversationId, secondTurn, fingerprint)),
    ]);

    assert.equal(results.filter((result) => result.created).length, 1);
    assert.equal(results.filter((result) => result.deduplicated).length, 1);
    assert.equal(new Set(results.map((result) => result.ticket.ticketId)).size, 1);
    assert.equal((await services.escalation.listTickets({ conversationId })).length, 1);
  });

  test("reuses notified tickets but permits a new ticket after terminal cancellation", async () => {
    const conversationId = await createConversation(repositories, "lifecycle");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId);
    const thirdTurn = await createTurn(database.pool, conversationId);
    const fingerprint = createTicketQuestionFingerprint({ question: "I still need help with this repair question", category: "unknown", language: "en" });
    const services = createServices(repositories);
    const operationId = "11111111-1111-4111-8111-111111111111";

    const first = await services.deduplication.process(request(conversationId, firstTurn, fingerprint, operationId));
    await services.escalation.transitionTicket({
      ticketId: first.ticket.ticketId,
      conversationId,
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: new Date(NOW.getTime() + 1_000).toISOString(),
    });
    const notified = await services.deduplication.process(request(conversationId, secondTurn, fingerprint));
    assert.equal(notified.deduplicated, true);
    assert.equal(notified.ticket.status, "notified");

    const activeReplay = await services.deduplication.process(request(conversationId, firstTurn, fingerprint, operationId));
    assert.equal(activeReplay.created, false);
    assert.equal(activeReplay.deduplicated, true);
    assert.equal(activeReplay.ticket.status, "notified");

    await services.escalation.transitionTicket({
      ticketId: first.ticket.ticketId,
      conversationId,
      expectedStateVersion: 2,
      action: "cancel",
      operationId: randomUUID(),
      requestedAt: new Date(NOW.getTime() + 2_000).toISOString(),
    });
    const terminalReplay = await services.deduplication.process(request(conversationId, firstTurn, fingerprint, operationId));
    assert.equal(terminalReplay.created, false);
    assert.equal(terminalReplay.deduplicated, true);
    assert.equal(terminalReplay.ticket.status, "cancelled");

    const newTicket = await services.deduplication.process(request(conversationId, thirdTurn, fingerprint));
    assert.equal(newTicket.created, true);
    assert.equal(newTicket.deduplicated, false);
    assert.notEqual(newTicket.ticket.ticketId, first.ticket.ticketId);
    assert.equal((await services.escalation.listTickets({ conversationId })).length, 2);
  });

  test("keeps deduplication conversation-owned", async () => {
    const firstConversation = await createConversation(repositories, "owner-a");
    const secondConversation = await createConversation(repositories, "owner-b");
    const firstTurn = await createTurn(database.pool, firstConversation);
    const secondTurn = await createTurn(database.pool, secondConversation);
    const fingerprint = createTicketQuestionFingerprint({ question: "Please help with this unsupported question", category: "unknown", language: "en" });
    const services = createServices(repositories);

    const first = await services.deduplication.process(request(firstConversation, firstTurn, fingerprint));
    const second = await services.deduplication.process(request(secondConversation, secondTurn, fingerprint));
    assert.equal(first.created, true);
    assert.equal(second.created, true);
    assert.notEqual(first.ticket.ticketId, second.ticket.ticketId);
  });
});
