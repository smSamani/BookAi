import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { resolveTelegramAdminConfig } from "../config/telegram.js";
import { TelegramAdminAdapter } from "../integrations/telegram/adapter.js";
import { createTelegramAdminReplyService } from "../services/telegramAdminReplyService.js";
import { createEscalationService } from "../services/escalationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const CHAT_ID = "-1001234567890";
const USER_ID = "9007199254740991";
const SECRET = "fixture-telegram-secret-token";
const CLOCK_START = new Date("2026-08-11T12:00:00.000Z");
const availability = await probeTestDatabase();
let nextNotificationMessageId = 9_001;

function at(offsetMs = 0) {
  return new Date(CLOCK_START.getTime() + offsetMs).toISOString();
}

function telegramConfig() {
  return resolveTelegramAdminConfig({
    env: {
      NODE_ENV: "test",
      TELEGRAM_ADMIN_BOT_ENABLED: "true",
      TELEGRAM_ADMIN_BOT_TOKEN: "123456789:fixture-token",
      TELEGRAM_WEBHOOK_SECRET_TOKEN: SECRET,
      TELEGRAM_ALLOWED_USER_IDS: USER_ID,
      TELEGRAM_ALLOWED_CHAT_IDS: CHAT_ID,
      TELEGRAM_TEST_CHAT_ID: CHAT_ID,
      TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED: "true",
      TELEGRAM_ESCALATION_CHAT_ID: CHAT_ID,
    },
  });
}

function adapter(config) {
  return new TelegramAdminAdapter({
    config,
    client: {
      async getMe() { return { id: USER_ID, isBot: true, username: "fixture_bot" }; },
      async getWebhookInfo() { return { url: "", pendingUpdateCount: 0, allowedUpdates: ["message"] }; },
    },
  });
}

function update({ updateId = "7001", messageId = 8001, replyToMessageId = 9001, text = "The responsible technician confirms the repair path." } = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: messageId,
      date: Math.floor(new Date(at(2_000)).getTime() / 1_000),
      text,
      from: { id: USER_ID, is_bot: false, username: "not_authority" },
      chat: { id: CHAT_ID, type: "private" },
      ...(replyToMessageId === null ? {} : { reply_to_message: { message_id: replyToMessageId } }),
    },
  };
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t05-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t05" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return result.conversation.id;
}

async function createTurn(database, repositories, conversationId, label) {
  const turnId = randomUUID();
  const message = await repositories.messageRepository.createMessage({
    id: randomUUID(),
    conversationId,
    channel: "whatsapp",
    direction: "inbound",
    contentType: "text",
    senderType: "customer",
    body: `P7-T05 fixture ${label}`,
    status: "received",
    createdAt: at(),
  });
  await database.pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [turnId, conversationId, randomUUID(), at(), at(1_000), at(60_000)],
  );
  await database.pool.query(
    `INSERT INTO normalized_turn_memberships (normalized_turn_id, conversation_id, message_id, message_position, received_at)
     VALUES ($1, $2, $3, 0, $4)`,
    [turnId, conversationId, message.id, at()],
  );
  return turnId;
}

async function prepareNotifiedTicket(database, repositories, label, { transition = true } = {}) {
  const conversationId = await createConversation(repositories, label);
  const sourceTurnId = await createTurn(database, repositories, conversationId, label);
  const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
  const ticket = await escalation.createTicket({
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: "unknown",
    normalizedQuestionFingerprint: "a".repeat(64),
    createOperationId: randomUUID(),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
    createdAt: at(),
  });
  const notifications = repositories.escalationTicketNotificationRepository;
  const notificationMessageId = String(nextNotificationMessageId++);
  const createdNotification = await notifications.createOrGetNotification({
    ticketId: ticket.ticketId,
    conversationId,
    destinationChatId: CHAT_ID,
    createdAt: at(),
  });
  const claimed = await notifications.claimNotification({
    notificationId: createdNotification.notification.notificationId,
    workerOwner: `p7-t05-${label}`,
    now: at(),
    leaseDurationMs: 30_000,
    maxAttempts: 3,
  });
  await notifications.markSent({
    notificationId: claimed.notification.notificationId,
    leaseToken: claimed.notification.leaseToken,
    externalChatId: CHAT_ID,
    externalMessageId: notificationMessageId,
    sentAt: at(1_000),
  });
  if (transition) {
    await escalation.transitionTicket({
      ticketId: ticket.ticketId,
      conversationId,
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: at(1_000),
    });
  }
  return { ticketId: ticket.ticketId, conversationId, notificationId: createdNotification.notification.notificationId, notificationMessageId };
}

describe("P7-T05 PostgreSQL Telegram admin reply correlation", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let repositories;
  let config;
  let telegramAdapter;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
    config = telegramConfig();
    telegramAdapter = adapter(config);
  });

  after(async () => {
    telegramAdapter?.close();
    await database?.cleanup();
  });

  test("accepts only an exact sent notification reply and atomically answers the ticket", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "accepted");
    const service = createTelegramAdminReplyService({
      config,
      adapter: telegramAdapter,
      repository: repositories.escalationTicketRepository,
      clock: () => new Date(at(2_000)),
    });
    const normalized = telegramAdapter.normalizeUpdate(update({ replyToMessageId: fixture.notificationMessageId }));
    const result = await service.handleAuthorizedUpdate(normalized);
    assert.equal(result.outcome, "accepted");

    const ticket = await repositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId);
    assert.equal(ticket.status, "answered");
    assert.equal(ticket.stateVersion, 3);
    const answer = await database.pool.query(
      `SELECT source, provider, external_update_id, external_chat_id, external_message_id,
              external_reply_to_message_id, external_user_id, answer_text, schema_version
       FROM escalation_ticket_answers WHERE ticket_id = $1`,
      [fixture.ticketId],
    );
    assert.equal(answer.rowCount, 1);
    assert.deepEqual(answer.rows[0], {
      source: "telegram_admin",
      provider: "telegram",
      external_update_id: "7001",
      external_chat_id: CHAT_ID,
      external_message_id: "8001",
      external_reply_to_message_id: "9001",
      external_user_id: USER_ID,
      answer_text: "The responsible technician confirms the repair path.",
      schema_version: "escalation-admin-answer-v1",
    });
    const events = await database.pool.query(
      "SELECT action, previous_status, current_status, state_version FROM escalation_ticket_events WHERE ticket_id = $1 ORDER BY state_version",
      [fixture.ticketId],
    );
    assert.deepEqual(events.rows.at(-1), {
      action: "accept_answer",
      previous_status: "notified",
      current_status: "answered",
      state_version: 3,
    });
  });

  test("replays the same update and same Telegram message without creating another answer", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "replay");
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    const normalized = telegramAdapter.normalizeUpdate(update({ updateId: "7002", messageId: 8002, replyToMessageId: fixture.notificationMessageId }));
    assert.equal((await service.handleAuthorizedUpdate(normalized)).outcome, "accepted");
    assert.equal((await service.handleAuthorizedUpdate(normalized)).outcome, "duplicate");
    const sameMessage = telegramAdapter.normalizeUpdate(update({ updateId: "7003", messageId: 8002, replyToMessageId: fixture.notificationMessageId }));
    assert.equal((await service.handleAuthorizedUpdate(sameMessage)).outcome, "duplicate");
    const count = await database.pool.query("SELECT COUNT(*)::int AS count FROM escalation_ticket_answers WHERE ticket_id = $1", [fixture.ticketId]);
    assert.equal(count.rows[0].count, 1);
  });

  test("allows only the first of competing authorized replies to win", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "concurrent");
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    const [first, second] = await Promise.all([
      service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7010", messageId: 8010, replyToMessageId: fixture.notificationMessageId, text: "First approved answer." }))),
      service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7011", messageId: 8011, replyToMessageId: fixture.notificationMessageId, text: "Second competing answer." }))),
    ]);
    assert.equal([first.outcome, second.outcome].filter((outcome) => outcome === "accepted").length, 1);
    assert.equal([first.outcome, second.outcome].filter((outcome) => outcome === "already_answered").length, 1);
    const count = await database.pool.query("SELECT COUNT(*)::int AS count FROM escalation_ticket_answers WHERE ticket_id = $1", [fixture.ticketId]);
    assert.equal(count.rows[0].count, 1);
  });

  test("rejects wrong chat and unauthorized user before persistence", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "authorization");
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    const wrongChatAdapter = new TelegramAdminAdapter({
      config,
      client: { async getMe() { return { id: USER_ID, isBot: true }; }, async getWebhookInfo() { return { url: "", pendingUpdateCount: 0, allowedUpdates: ["message"] }; } },
    });
    const wrongChat = wrongChatAdapter.normalizeUpdate(update({ updateId: "7020", messageId: 8020, replyToMessageId: fixture.notificationMessageId }));
    const wrongChatResult = await service.handleAuthorizedUpdate({ ...wrongChat, chatId: "77" });
    assert.equal(wrongChatResult.outcome, "unauthorized");
    const wrongUserResult = await service.handleAuthorizedUpdate({ ...wrongChat, updateId: "7021", messageId: "8021", userId: "88" });
    assert.equal(wrongUserResult.outcome, "unauthorized");
    const count = await database.pool.query("SELECT COUNT(*)::int AS count FROM escalation_ticket_answers WHERE ticket_id = $1", [fixture.ticketId]);
    assert.equal(count.rows[0].count, 0);
    wrongChatAdapter.close();
  });

  test("does not accept a reply when the notification is not the exact sent correlation", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "correlation");
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    const missing = await service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7030", messageId: 8030, replyToMessageId: 9999 })));
    assert.equal(missing.outcome, "not_correlated");
    const pending = await prepareNotifiedTicket(database, repositories, "terminal");
    await repositories.escalationTicketRepository.transitionTicket({
      command: {
        ticketId: pending.ticketId,
        conversationId: pending.conversationId,
        expectedStateVersion: 2,
        action: "cancel",
        operationId: randomUUID(),
        requestedAt: at(3_000),
      },
      operationFingerprint: "d".repeat(64),
    });
    const terminal = await service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7031", messageId: 8031, replyToMessageId: pending.notificationMessageId })));
    assert.equal(terminal.outcome, "ticket_terminal");
    const count = await database.pool.query("SELECT COUNT(*)::int AS count FROM escalation_ticket_answers WHERE ticket_id = $1", [pending.ticketId]);
    assert.equal(count.rows[0].count, 0);
    void fixture;
  });

  test("does not transition a pending ticket even when its notification is already sent", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "pending", { transition: false });
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    const result = await service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7032", messageId: 8032, replyToMessageId: fixture.notificationMessageId })));
    assert.equal(result.outcome, "ticket_not_notified");
    const ticket = await repositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId);
    assert.equal(ticket.status, "pending");
    const count = await database.pool.query("SELECT COUNT(*)::int AS count FROM escalation_ticket_answers WHERE ticket_id = $1", [fixture.ticketId]);
    assert.equal(count.rows[0].count, 0);
  });

  test("reloads the accepted answer and answered ticket through a fresh repository instance", async () => {
    const fixture = await prepareNotifiedTicket(database, repositories, "restart");
    const service = createTelegramAdminReplyService({ config, adapter: telegramAdapter, repository: repositories.escalationTicketRepository, clock: () => new Date(at(2_000)) });
    assert.equal((await service.handleAuthorizedUpdate(telegramAdapter.normalizeUpdate(update({ updateId: "7040", messageId: 8040, replyToMessageId: fixture.notificationMessageId })))).outcome, "accepted");
    const restartedRepositories = createPostgresRepositories({ pool: database.pool });
    const ticket = await restartedRepositories.escalationTicketRepository.getTicketForConversation(fixture.ticketId, fixture.conversationId);
    assert.equal(ticket.status, "answered");
    const answer = await database.pool.query("SELECT answer_text FROM escalation_ticket_answers WHERE ticket_id = $1", [fixture.ticketId]);
    assert.equal(answer.rows[0].answer_text, "The responsible technician confirms the repair path.");
  });
});
