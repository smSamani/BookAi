import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, test } from "node:test";
import { adapterError } from "../integrations/whatsapp/errors.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createOutboundDeliveryService } from "../services/outboundDeliveryService.js";
import { createEscalationService } from "../services/escalationService.js";
import { createEscalationAnswerDeliveryService } from "../services/escalationAnswerDeliveryService.js";

const availability = await probeTestDatabase();
const TARGET_KEY = Buffer.alloc(32, 41).toString("base64");
const protector = createRecipientTargetProtector({ key: TARGET_KEY, keyVersion: "v1" });
const FIXED_TIME = "2026-08-11T12:00:00.000Z";
let notificationMessageId = 20_000;

function at(offsetMs = 0) {
  return new Date(new Date(FIXED_TIME).getTime() + offsetMs).toISOString();
}

function outboxConfig(overrides = {}) {
  return {
    enabled: true,
    scanIntervalMs: 5_000,
    scanBatchSize: 20,
    workerConcurrency: 1,
    leaseDurationMs: 30_000,
    maxAttempts: 3,
    retryBaseDelayMs: 100,
    retryMaxDelayMs: 1_000,
    shutdownGraceMs: 1_000,
    ...overrides,
  };
}

async function createAcceptedAnswer(database, repositories, label, { locale = "en", target = "15551234567@c.us" } = {}) {
  const identityId = randomUUID();
  const conversationId = randomUUID();
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    id: identityId,
    customerId: null,
    channel: "whatsapp",
    externalUserId: `p7-t06-${label}-${randomUUID()}`,
    channelMetadata: { connector: "waha_webjs", sessionName: "default", fixture: true },
    createdAt: FIXED_TIME,
    lastSeenAt: FIXED_TIME,
  });
  await repositories.conversationRepository.createConversation({
    id: conversationId,
    customerId: null,
    channelIdentityId: identity.identity.id,
    language: locale,
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
  });
  await repositories.channelIdentityRepository.updateProtectedRecipientTarget(
    identity.identity.id,
    protector.protect({ channel: "whatsapp", normalizedTarget: target, identityId: identity.identity.id }),
    FIXED_TIME,
  );

  const sourceMessage = await repositories.messageRepository.createMessage({
    id: randomUUID(),
    conversationId,
    channel: "whatsapp",
    direction: "inbound",
    contentType: "text",
    senderType: "customer",
    body: `P7-T06 source ${label}`,
    status: "received",
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
  });
  const sourceTurnId = randomUUID();
  await database.pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [sourceTurnId, conversationId, randomUUID(), FIXED_TIME, at(1_000), at(60_000)],
  );
  await database.pool.query(
    `INSERT INTO normalized_turn_memberships (normalized_turn_id, conversation_id, message_id, message_position, received_at)
     VALUES ($1, $2, $3, 0, $4)`,
    [sourceTurnId, conversationId, sourceMessage.id, FIXED_TIME],
  );

  const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
  const createdTicket = await escalation.createTicket({
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: "unknown",
    normalizedQuestionFingerprint: "b".repeat(64),
    createOperationId: randomUUID(),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: locale },
    createdAt: FIXED_TIME,
  });
  const notification = await repositories.escalationTicketNotificationRepository.createOrGetNotification({
    ticketId: createdTicket.ticketId,
    conversationId,
    destinationChatId: "-1001234567890",
    createdAt: FIXED_TIME,
  });
  const claimed = await repositories.escalationTicketNotificationRepository.claimNotification({
    notificationId: notification.notification.notificationId,
    workerOwner: `p7-t06-${label}`,
    now: FIXED_TIME,
    leaseDurationMs: 30_000,
    maxAttempts: 3,
  });
  const sentNotification = await repositories.escalationTicketNotificationRepository.markSent({
    notificationId: claimed.notification.notificationId,
    leaseToken: claimed.notification.leaseToken,
    externalChatId: "-1001234567890",
    externalMessageId: String(notificationMessageId++),
    sentAt: at(1_000),
  });
  await escalation.transitionTicket({
    ticketId: createdTicket.ticketId,
    conversationId,
    expectedStateVersion: 1,
    action: "mark_notified",
    operationId: randomUUID(),
    requestedAt: at(1_000),
  });
  const accepted = await repositories.escalationTicketRepository.acceptAdminAnswer({
    replyToMessageId: sentNotification.notification.externalMessageId,
    externalUpdateId: String(30_000 + notificationMessageId),
    externalChatId: "-1001234567890",
    externalMessageId: String(40_000 + notificationMessageId),
    externalUserId: "123456789",
    answerText: "The responsible technician confirms the next step.",
    answerFingerprint: "c".repeat(64),
    createdAt: at(2_000),
  });
  assert.equal(accepted.outcome, "accepted");
  return {
    answer: accepted.answer,
    ticketId: createdTicket.ticketId,
    conversationId,
    identityId: identity.identity.id,
    escalation,
  };
}

function answerDeliveryConfig() {
  return { enabled: true, recoveryBatchSize: 100, version: "escalation-answer-delivery-v1" };
}

describe("P7-T06 PostgreSQL background customer answer delivery", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let repositories;

  beforeEach(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  afterEach(async () => {
    await database?.cleanup();
    database = undefined;
    repositories = undefined;
  });

  test("schedules one server-resolved Outbox row and atomically moves answered to delivery_pending", async () => {
    const fixture = await createAcceptedAnswer(database, repositories, "schedule");
    const service = createEscalationAnswerDeliveryService({
      config: answerDeliveryConfig(),
      pool: database.pool,
      repositories,
      escalationService: fixture.escalation,
      clock: () => new Date(at(3_000)),
    });
    const command = {
      ticketId: fixture.ticketId,
      answerId: fixture.answer.answerId,
      conversationId: fixture.conversationId,
      deliveryOperationId: randomUUID(),
      requestedAt: at(3_000),
    };
    const first = await service.schedule(command);
    const replay = await service.schedule({ ...command, deliveryOperationId: randomUUID() });
    assert.equal(first.status, "scheduled");
    assert.equal(replay.status, "existing");
    assert.equal(first.outboxMessageId, replay.outboxMessageId);
    const ticket = await repositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId);
    assert.equal(ticket.status, "delivery_pending");
    const counts = await database.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM messages WHERE conversation_id = $1 AND direction = 'outbound') AS messages,
         (SELECT COUNT(*)::int FROM outbox_messages WHERE conversation_id = $1) AS outbox_rows`,
      [fixture.conversationId],
    );
    assert.deepEqual(counts.rows[0], { messages: 1, outbox_rows: 1 });
    const context = await repositories.outboxRepository.findOutboxDeliveryContext(first.outboxMessageId);
    assert.equal(context.message.metadata.answerId, fixture.answer.answerId);
    assert.equal(context.message.metadata.ticketId, fixture.ticketId);
    assert.equal(JSON.stringify(context.outbox.content).includes("15551234567@c.us"), false);
  });

  test("uses one provider submission across competing workers and completes only after Outbox acceptance", async () => {
    const fixture = await createAcceptedAnswer(database, repositories, "workers");
    const delivery = createEscalationAnswerDeliveryService({
      config: answerDeliveryConfig(),
      pool: database.pool,
      repositories,
      escalationService: fixture.escalation,
      clock: () => new Date(at(3_000)),
    });
    const scheduled = await delivery.schedule({
      ticketId: fixture.ticketId,
      answerId: fixture.answer.answerId,
      conversationId: fixture.conversationId,
      deliveryOperationId: randomUUID(),
      requestedAt: at(3_000),
    });
    let sends = 0;
    const adapter = {
      config: { sessionName: "default" },
      async sendText(input) {
        sends += 1;
        assert.match(input.text, /^Here's the update from our support team:/u);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return {
          provider: "waha",
          sessionName: "default",
          externalMessageId: "15551234567@c.us",
          externalChatId: "15551234567@c.us",
          acceptedAt: at(4_000),
          providerStatus: "accepted",
        };
      },
    };
    const firstWorker = createOutboundDeliveryService({ outboxRepository: repositories.outboxRepository, recipientTargetProtector: protector, adapter, config: outboxConfig(), clock: () => new Date(at(4_000)), leaseOwner: "p7-t06-worker-a" });
    const secondWorker = createOutboundDeliveryService({ outboxRepository: repositories.outboxRepository, recipientTargetProtector: protector, adapter, config: outboxConfig(), clock: () => new Date(at(4_000)), leaseOwner: "p7-t06-worker-b" });
    const results = await Promise.all([firstWorker.process(scheduled.outboxMessageId), secondWorker.process(scheduled.outboxMessageId)]);
    assert.equal(results.filter((entry) => entry.outcome === "sent").length, 1);
    assert.equal(sends, 1);
    const sent = results.find((entry) => entry.outcome === "sent");
    await delivery.handleOutboxOutcome(sent);
    assert.equal((await delivery.handleOutboxOutcome(sent)).outcome, "duplicate");
    const ticket = await repositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId);
    assert.equal(ticket.status, "completed");
    const completedReplay = await delivery.schedule({
      ticketId: fixture.ticketId,
      answerId: fixture.answer.answerId,
      conversationId: fixture.conversationId,
      deliveryOperationId: randomUUID(),
      requestedAt: at(6_000),
    });
    assert.equal(completedReplay.status, "already_sent");
    assert.equal(completedReplay.duplicate, true);
    assert.equal(completedReplay.outboxMessageId, scheduled.outboxMessageId);
    assert.equal((await firstWorker.process(scheduled.outboxMessageId)).outcome, "noop");
    assert.equal(sends, 1);
  });

  test("reloads the accepted answer and pending Outbox across a service restart", async () => {
    const fixture = await createAcceptedAnswer(database, repositories, "restart");
    const firstService = createEscalationAnswerDeliveryService({ config: answerDeliveryConfig(), pool: database.pool, repositories, escalationService: fixture.escalation, clock: () => new Date(at(3_000)) });
    const scheduled = await firstService.schedule({
      ticketId: fixture.ticketId,
      answerId: fixture.answer.answerId,
      conversationId: fixture.conversationId,
      deliveryOperationId: randomUUID(),
      requestedAt: at(3_000),
    });
    const restartedRepositories = createPostgresRepositories({ pool: database.pool });
    const restartedEscalation = createEscalationService({ repository: restartedRepositories.escalationTicketRepository, clock: () => new Date(at(4_000)) });
    const restartedService = createEscalationAnswerDeliveryService({ config: answerDeliveryConfig(), pool: database.pool, repositories: restartedRepositories, escalationService: restartedEscalation, clock: () => new Date(at(4_000)) });
    let sends = 0;
    const worker = createOutboundDeliveryService({
      outboxRepository: restartedRepositories.outboxRepository,
      recipientTargetProtector: protector,
      adapter: {
        config: { sessionName: "default" },
        async sendText() {
          sends += 1;
          return { provider: "waha", sessionName: "default", externalMessageId: "15551234567@c.us", externalChatId: "15551234567@c.us", acceptedAt: at(5_000), providerStatus: "accepted" };
        },
      },
      config: outboxConfig(),
      clock: () => new Date(at(4_000)),
      leaseOwner: "p7-t06-restarted-worker",
    });
    const sent = await worker.process(scheduled.outboxMessageId);
    await restartedService.handleOutboxOutcome(sent);
    await restartedService.start();
    assert.equal(sends, 1);
    assert.equal((await restartedRepositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId)).status, "completed");
  });

  test("keeps the ticket delivery_pending after a provider timeout and does not fabricate completion", async () => {
    const fixture = await createAcceptedAnswer(database, repositories, "failure");
    const service = createEscalationAnswerDeliveryService({ config: answerDeliveryConfig(), pool: database.pool, repositories, escalationService: fixture.escalation, clock: () => new Date(at(3_000)) });
    const scheduled = await service.schedule({ ticketId: fixture.ticketId, answerId: fixture.answer.answerId, conversationId: fixture.conversationId, deliveryOperationId: randomUUID(), requestedAt: at(3_000) });
    let sends = 0;
    const worker = createOutboundDeliveryService({
      outboxRepository: repositories.outboxRepository,
      recipientTargetProtector: protector,
      adapter: { config: { sessionName: "default" }, async sendText() { sends += 1; throw adapterError("provider_timeout", "fixture timeout", { retryable: false }); } },
      config: outboxConfig(),
      clock: () => new Date(at(4_000)),
      leaseOwner: "p7-t06-timeout-worker",
    });
    const outcome = await worker.process(scheduled.outboxMessageId);
    assert.equal(outcome.outcome, "outcome_unknown");
    assert.equal(sends, 1);
    assert.equal((await repositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId)).status, "delivery_pending");
    assert.equal((await repositories.outboxRepository.findOutboxMessageById(scheduled.outboxMessageId)).sendPhase, "outcome_unknown");
  });
});
