import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createUnknownAnswerEscalationService } from "../services/unknownAnswerEscalationService.js";
import { createTicketDeduplicationService } from "../services/ticketDeduplicationService.js";
import { createEscalationPendingFollowUpService } from "../services/escalationPendingFollowUpService.js";
import { createEscalationService } from "../services/escalationService.js";
import { createTicketQuestionFingerprint } from "../services/ticketQuestionFingerprint.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const availability = await probeTestDatabase();
const NOW = new Date("2026-08-11T11:00:00.000Z");

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t07-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t07" },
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

function request(conversationId, sourceTurnId, fingerprint) {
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
    normalizedQuestionFingerprint: fingerprint,
    createOperationId: randomUUID(),
  };
}

describe("P7-T07 PostgreSQL pending follow-up", {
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

  test("consumes real P7-T03 reuse, preserves state version, and survives service restart", async () => {
    const conversationId = await createConversation(repositories, "reuse");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId);
    const fingerprint = createTicketQuestionFingerprint({ question: "Can a person answer this?", category: "unknown", language: "en" });
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
    const unknownAnswer = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
    const deduplication = createTicketDeduplicationService({ unknownAnswerEscalation: unknownAnswer });

    const first = await deduplication.process(request(conversationId, firstTurn, fingerprint));
    const reused = await deduplication.process(request(conversationId, secondTurn, fingerprint));
    assert.equal(first.created, true);
    assert.equal(reused.created, false);
    assert.equal(reused.deduplicated, true);
    assert.equal(reused.ticket.ticketId, first.ticket.ticketId);

    const restartedFollowUp = createEscalationPendingFollowUpService({
      escalationService: createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW }),
    });
    const pending = await restartedFollowUp.process({
      conversationId,
      sourceTurnId: secondTurn,
      locale: "en",
      deduplicationResult: reused,
    });
    assert.equal(pending.directive.ticketState, "pending");
    assert.equal(pending.directive.responseKey, "ESCALATION_PENDING_PROCESSING");
    assert.equal((await escalation.getTicket({ ticketId: first.ticket.ticketId, conversationId })).stateVersion, 1);

    await escalation.transitionTicket({
      ticketId: first.ticket.ticketId,
      conversationId,
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: new Date(NOW.getTime() + 1_000).toISOString(),
    });
    const notified = await restartedFollowUp.process({
      conversationId,
      sourceTurnId: secondTurn,
      locale: "tr",
      deduplicationResult: reused,
    });
    assert.equal(notified.directive.ticketState, "notified");
    assert.equal(notified.directive.locale, "tr");
    assert.equal(notified.directive.responseKey, "ESCALATION_PENDING_ADMIN");
    assert.equal((await escalation.listTickets({ conversationId })).length, 1);
    assert.equal((await escalation.getTicket({ ticketId: first.ticket.ticketId, conversationId })).stateVersion, 2);
  });

  test("keeps ticket ownership conversation-scoped", async () => {
    const owner = await createConversation(repositories, "owner");
    const foreign = await createConversation(repositories, "foreign");
    const sourceTurn = await createTurn(database.pool, owner);
    const fingerprint = createTicketQuestionFingerprint({ question: "Please ask a person", category: "human_help", language: "en" });
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => NOW });
    const unknownAnswer = createUnknownAnswerEscalationService({ escalationService: escalation, clock: () => NOW });
    const deduplication = createTicketDeduplicationService({ unknownAnswerEscalation: unknownAnswer });
    const baseRequest = request(owner, sourceTurn, fingerprint);
    const created = await deduplication.process({
      ...baseRequest,
      intentClassification: {
        ...baseRequest.intentClassification,
        intent: "human_help",
        requiresClarification: false,
        reasonCodes: ["EXPLICIT_HUMAN_REQUEST"],
      },
    });
    const followUp = createEscalationPendingFollowUpService({ escalationService: escalation });
    const result = await followUp.process({
      conversationId: foreign,
      sourceTurnId: sourceTurn,
      locale: "en",
      deduplicationResult: { ...created, created: false, deduplicated: true, ticket: { ...created.ticket, duplicate: true } },
    });
    assert.equal(result.nextStep, "safe_failure");
    assert.equal(result.errorCode, "ESCALATION_FOLLOW_UP_OWNERSHIP_MISMATCH");
    assert.equal((await escalation.listTickets({ conversationId: owner })).length, 1);
    assert.equal((await escalation.listTickets({ conversationId: foreign })).length, 0);
  });
});
