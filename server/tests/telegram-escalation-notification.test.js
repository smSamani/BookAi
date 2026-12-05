import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { TelegramAdminAdapter } from "../integrations/telegram/adapter.js";
import { resolveTelegramAdminConfig } from "../config/telegram.js";
import {
  createTelegramEscalationNotificationService,
  TelegramEscalationNotificationError,
} from "../services/telegramEscalationNotificationService.js";
import {
  enqueueTelegramNotificationJob,
  parseTelegramNotificationJobData,
  telegramNotificationJobId,
} from "../queues/telegramNotificationJobs.js";
import { createEscalationService } from "../services/escalationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const CHAT_ID = "-1001234567890";
const USER_ID = "9007199254740991";
const TOKEN = "123456789:fixture-telegram-token";
const SECRET = "fixture-telegram-secret-token";
const CLOCK_START = new Date("2026-08-11T12:00:00.000Z");
const availability = await probeTestDatabase();

function at(offsetMs = 0) {
  return new Date(CLOCK_START.getTime() + offsetMs).toISOString();
}

function telegramEnv(overrides = {}) {
  return {
    NODE_ENV: "test",
    TELEGRAM_ADMIN_BOT_ENABLED: "true",
    TELEGRAM_ADMIN_BOT_TOKEN: TOKEN,
    TELEGRAM_WEBHOOK_SECRET_TOKEN: SECRET,
    TELEGRAM_ALLOWED_USER_IDS: USER_ID,
    TELEGRAM_ALLOWED_CHAT_IDS: CHAT_ID,
    TELEGRAM_TEST_CHAT_ID: CHAT_ID,
    TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED: "true",
    TELEGRAM_ESCALATION_CHAT_ID: CHAT_ID,
    TELEGRAM_WEBHOOK_ALLOW_LOCAL_HTTP: "true",
    ...overrides,
  };
}

function serviceConfig(overrides = {}) {
  return {
    escalationNotificationsEnabled: true,
    escalationChatId: CHAT_ID,
    notificationMaxAttempts: 3,
    notificationRetryBaseDelayMs: 100,
    notificationLeaseDurationMs: 30_000,
    notificationShutdownGraceMs: 1_000,
    notificationWorkerConcurrency: 1,
    ...overrides,
  };
}

function ticketFixture(overrides = {}) {
  const conversationId = overrides.conversationId || randomUUID();
  return {
    ticketId: overrides.ticketId || randomUUID(),
    conversationId,
    sourceTurnId: overrides.sourceTurnId || randomUUID(),
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: "unknown",
    status: "pending",
    schemaVersion: "escalation-ticket-v1",
    stateMachineVersion: "escalation-state-machine-v1",
    stateVersion: 1,
    createdAt: at(),
    updatedAt: at(),
    notifiedAt: null,
    answeredAt: null,
    completedAt: null,
    cancelledAt: null,
    expiredAt: null,
    failedAt: null,
    expiresAt: null,
    questionFingerprint: "a".repeat(64),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
    ...overrides,
  };
}

function notificationFixture(ticket, overrides = {}) {
  return {
    notificationId: overrides.notificationId || randomUUID(),
    ticketId: ticket.ticketId,
    conversationId: ticket.conversationId,
    provider: "telegram",
    destinationChatId: CHAT_ID,
    status: "pending",
    attemptCount: 0,
    nextAttemptAt: null,
    leaseToken: null,
    leaseOwner: null,
    leaseAcquiredAt: null,
    leaseExpiresAt: null,
    externalChatId: null,
    externalMessageId: null,
    sentAt: null,
    lastErrorCode: null,
    lastErrorCategory: null,
    createdAt: at(),
    updatedAt: at(),
    ...overrides,
  };
}

function fakeQueueRuntime() {
  const jobs = new Map();
  return {
    jobs,
    getQueue() {
      return {
        async getJob(jobId) { return jobs.get(jobId); },
      };
    },
    async addJob(queueName, jobName, data, options) {
      const job = {
        queueName,
        jobName,
        data,
        options,
        async getState() { return "waiting"; },
        async remove() { jobs.delete(options.jobId); },
      };
      jobs.set(options.jobId, job);
      return job;
    },
  };
}

function fakeNotificationRepository(ticket, { existing = null } = {}) {
  let notification = existing;
  return {
    get notification() { return notification; },
    async createOrGetNotification() {
      if (notification) return { outcome: "existing", notification, ticketStatus: ticket.status };
      notification = notificationFixture(ticket);
      return { outcome: "created", notification, ticketStatus: ticket.status };
    },
    async findById() { return notification; },
    async claimNotification({ workerOwner, now, leaseDurationMs, maxAttempts }) {
      if (notification.status === "sent") return { outcome: "already_sent", notification };
      if (notification.status === "failed") return { outcome: "failed", notification };
      if (notification.status === "sending" && new Date(notification.leaseExpiresAt) > new Date(now)) return { outcome: "busy", notification };
      if (notification.nextAttemptAt && new Date(notification.nextAttemptAt) > new Date(now)) return { outcome: "not_due", notification };
      if (notification.attemptCount >= maxAttempts) {
        notification = { ...notification, status: "failed", lastErrorCode: "notification_attempts_exhausted", lastErrorCategory: "permanent", leaseToken: null, leaseOwner: null, leaseAcquiredAt: null, leaseExpiresAt: null };
        return { outcome: "exhausted", notification };
      }
      const leaseToken = randomUUID();
      notification = {
        ...notification,
        status: "sending",
        attemptCount: notification.attemptCount + 1,
        leaseToken,
        leaseOwner: workerOwner,
        leaseAcquiredAt: now,
        leaseExpiresAt: new Date(new Date(now).getTime() + leaseDurationMs).toISOString(),
        nextAttemptAt: null,
      };
      return { outcome: "claimed", notification };
    },
    async markSent({ leaseToken, externalChatId, externalMessageId, sentAt }) {
      if (notification.status === "sent") return { outcome: "already_sent", notification };
      assert.equal(notification.leaseToken, leaseToken);
      notification = { ...notification, status: "sent", externalChatId, externalMessageId, sentAt, updatedAt: sentAt, leaseToken: null, leaseOwner: null, leaseAcquiredAt: null, leaseExpiresAt: null };
      return { outcome: "sent", notification };
    },
    async releaseForRetry({ leaseToken, nextAttemptAt, errorCode, errorCategory, exhausted, now }) {
      if (notification.status === "sent") return { outcome: "sent", notification };
      assert.equal(notification.leaseToken, leaseToken);
      notification = { ...notification, status: exhausted ? "failed" : "pending", nextAttemptAt: exhausted ? null : nextAttemptAt, lastErrorCode: errorCode, lastErrorCategory: errorCategory, updatedAt: now, leaseToken: null, leaseOwner: null, leaseAcquiredAt: null, leaseExpiresAt: null };
      return { outcome: exhausted ? "failed" : "released", notification };
    },
    async markFailed({ leaseToken, errorCode, errorCategory, now }) {
      if (notification.status === "sent" || notification.status === "failed") return { outcome: notification.status, notification };
      assert.equal(notification.leaseToken, leaseToken);
      notification = { ...notification, status: "failed", lastErrorCode: errorCode, lastErrorCategory: errorCategory, updatedAt: now, leaseToken: null, leaseOwner: null, leaseAcquiredAt: null, leaseExpiresAt: null };
      return { outcome: "failed", notification };
    },
  };
}

function fakeEscalationService(ticket) {
  const calls = [];
  return {
    calls,
    async getTicket() { return ticket; },
    async transitionTicket(command) {
      calls.push(command);
      assert.equal(ticket.status, "pending");
      ticket.status = "notified";
      ticket.stateVersion += 1;
      ticket.notifiedAt = command.requestedAt;
      ticket.updatedAt = command.requestedAt;
      return { currentStatus: "notified" };
    },
  };
}

function fakeTurnRepository(ticket, body = "I need help with an unknown repair question.") {
  return {
    async loadContext(turnId) {
      assert.equal(turnId, ticket.sourceTurnId);
      return {
        turn: { id: ticket.sourceTurnId, conversationId: ticket.conversationId },
        messages: [{
          position: 0,
          message: { direction: "inbound", senderType: "customer", body, conversationId: ticket.conversationId },
        }],
      };
    },
  };
}

function buildService({ ticket = ticketFixture(), notifier, existingNotification, config = serviceConfig(), clock = () => CLOCK_START, body, authorizeSource } = {}) {
  const queueRuntime = fakeQueueRuntime();
  const notificationRepository = fakeNotificationRepository(ticket, { existing: existingNotification });
  const escalationService = fakeEscalationService(ticket);
  const service = createTelegramEscalationNotificationService({
    config,
    notificationRepository,
    escalationService,
    telegramNotifier: notifier || { async sendEscalationNotification() { return { provider: "telegram", messageId: "42", chatId: CHAT_ID, accepted: true }; } },
    normalizedTurnRepository: fakeTurnRepository(ticket, body),
    authorizeSource,
    queueRuntime,
    clock,
    workerOwner: "fixture-worker",
  });
  return { service, ticket, notificationRepository, escalationService, queueRuntime };
}

describe("P7-T04 Telegram escalation notification contracts", () => {
  test("keeps escalation notifications disabled by default and validates the fixed destination", () => {
    const disabled = resolveTelegramAdminConfig({ env: { NODE_ENV: "test" } });
    assert.equal(disabled.escalationNotificationsEnabled, false);
    assert.throws(() => resolveTelegramAdminConfig({ env: telegramEnv({ TELEGRAM_ESCALATION_CHAT_ID: "77" }) }), /included/);
    assert.equal(resolveTelegramAdminConfig({ env: telegramEnv() }).escalationNotificationsEnabled, true);
  });

  test("exposes only the narrow configured-chat adapter operation", async () => {
    const calls = [];
    const adapter = new TelegramAdminAdapter({
      config: resolveTelegramAdminConfig({ env: telegramEnv() }),
      client: {
        async getMe() { return { id: USER_ID, isBot: true, username: "fixture_bot" }; },
        async getWebhookInfo() { return { url: "", pendingUpdateCount: 0, allowedUpdates: ["message"] }; },
        async sendMessage(input) { calls.push(input); return { provider: "telegram", messageId: "42", chatId: CHAT_ID, accepted: true }; },
      },
    });
    await adapter.sendEscalationNotification({ chatId: "77", text: "fixture notification" });
    assert.deepEqual(calls, [{ chatId: CHAT_ID, text: "fixture notification" }]);
  });

  test("uses one opaque queue payload and a stable job ID", async () => {
    const queueRuntime = fakeQueueRuntime();
    const notificationId = randomUUID();
    const queued = await enqueueTelegramNotificationJob({ queueRuntime, notificationId, maxAttempts: 3, retryBaseDelayMs: 100 });
    assert.equal(queued.jobId, telegramNotificationJobId(notificationId));
    assert.deepEqual(queued.job.data, { notificationId });
    assert.deepEqual(Object.keys(queued.job.data), ["notificationId"]);
    assert.equal(parseTelegramNotificationJobData(queued.job.data), notificationId);
    assert.equal(parseTelegramNotificationJobData({ notificationId, ticketId: randomUUID() }), undefined);
  });

  test("schedules, sends once, persists correlation, and transitions the ticket", async () => {
    const calls = [];
    const { service, ticket, notificationRepository, escalationService } = buildService({
      notifier: { async sendEscalationNotification(input) { calls.push(input); return { provider: "telegram", messageId: "42", chatId: CHAT_ID, accepted: true }; } },
    });
    const scheduled = await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    assert.equal(scheduled.outcome, "scheduled");
    const sent = await service.process(notificationRepository.notification.notificationId);
    assert.equal(sent.outcome, "sent");
    assert.equal(sent.ticketStatus, "notified");
    assert.equal(notificationRepository.notification.status, "sent");
    assert.equal(notificationRepository.notification.externalMessageId, "42");
    assert.equal(ticket.status, "notified");
    assert.equal(escalationService.calls.length, 1);
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /New BookAi escalation/);
  });

  test("rechecks trusted source authorization before provider submission", async () => {
    let checks=0,sends=0;
    const {service,ticket,notificationRepository}=buildService({
      authorizeSource:async scope=>{assert.equal(scope.conversationId,ticket.conversationId);return ++checks===1;},
      notifier:{async sendEscalationNotification(){sends++;throw new Error("No send expected");}},
    });
    await service.schedule({ticketId:ticket.ticketId,conversationId:ticket.conversationId});
    assert.equal((await service.process(notificationRepository.notification.notificationId)).outcome,"failed");
    assert.equal(checks,2);
    assert.equal(sends,0);
  });

  test("does not resend a completed notification or a P7-T03 reused ticket", async () => {
    const ticket = ticketFixture({ status: "notified", stateVersion: 2, notifiedAt: at(), updatedAt: at() });
    const existing = notificationFixture(ticket, {
      status: "sent",
      externalChatId: CHAT_ID,
      externalMessageId: "42",
      sentAt: at(),
    });
    const calls = [];
    const { service, notificationRepository } = buildService({ ticket, existingNotification: existing, notifier: { async sendEscalationNotification() { calls.push(true); } } });
    const scheduled = await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    assert.equal(scheduled.outcome, "already_sent");
    const processed = await service.process(notificationRepository.notification.notificationId);
    assert.equal(processed.outcome, "already_sent");
    assert.equal(calls.length, 0);
  });

  test("reuses an existing pending notification for a reused ticket", async () => {
    const ticket = ticketFixture();
    const existing = notificationFixture(ticket);
    let calls = 0;
    const { service, notificationRepository } = buildService({
      ticket,
      existingNotification: existing,
      notifier: {
        async sendEscalationNotification() {
          calls += 1;
          return { provider: "telegram", messageId: "45", chatId: CHAT_ID, accepted: true };
        },
      },
    });

    const scheduled = await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    assert.equal(scheduled.outcome, "duplicate");
    const processed = await service.process(notificationRepository.notification.notificationId);
    assert.equal(processed.outcome, "sent");
    assert.equal(calls, 1);
    assert.equal(notificationRepository.notification.status, "sent");
  });

  test("redacts customer contact data and keeps customer text visually untrusted", async () => {
    const ticket = ticketFixture();
    const calls = [];
    const { service, notificationRepository } = buildService({
      ticket,
      body: "/reply test@example.com 07123456789",
      notifier: { async sendEscalationNotification(input) { calls.push(input.text); return { provider: "telegram", messageId: "43", chatId: CHAT_ID, accepted: true }; } },
    });
    await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    await service.process(notificationRepository.notification.notificationId);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /> \/[a-z]+/);
    assert.doesNotMatch(calls[0], /@example\.com/);
    assert.doesNotMatch(calls[0], /07123456789/);
    assert.doesNotMatch(calls[0], /-1001234567890/);
  });

  test("releases transient Telegram failures for bounded queue retry", async () => {
    let fail = true;
    let nowMs = 0;
    const ticket = ticketFixture();
    const { service, notificationRepository } = buildService({
      ticket,
      clock: () => new Date(CLOCK_START.getTime() + nowMs),
      notifier: {
        async sendEscalationNotification() {
          if (fail) {
            fail = false;
            throw Object.assign(new Error("rate limited"), { code: "provider_rate_limited", retryable: true, category: "rate_limit" });
          }
          return { provider: "telegram", messageId: "44", chatId: CHAT_ID, accepted: true };
        },
      },
    });
    await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    await assert.rejects(() => service.process(notificationRepository.notification.notificationId), TelegramEscalationNotificationError);
    assert.equal(notificationRepository.notification.status, "pending");
    nowMs = 1_000;
    const second = await service.process(notificationRepository.notification.notificationId);
    assert.equal(second.outcome, "sent");
  });

  test("permanent Telegram failures do not retry-loop", async () => {
    const ticket = ticketFixture();
    const { service, notificationRepository } = buildService({
      ticket,
      notifier: { async sendEscalationNotification() { throw Object.assign(new Error("unauthorized"), { code: "unauthorized", retryable: false }); } },
    });
    await service.schedule({ ticketId: ticket.ticketId, conversationId: ticket.conversationId });
    const failed = await service.process(notificationRepository.notification.notificationId);
    assert.equal(failed.outcome, "failed");
    assert.equal(notificationRepository.notification.status, "failed");
    assert.equal(ticket.status, "pending");
  });
});

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t04-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t04" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return result.conversation.id;
}

async function createTurnWithMessage(database, repositories, conversationId, body = "Why is this repair question not supported?") {
  const turnId = randomUUID();
  const message = await repositories.messageRepository.createMessage({
    id: randomUUID(),
    conversationId,
    channel: "whatsapp",
    direction: "inbound",
    contentType: "text",
    senderType: "customer",
    body,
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

function ticketCommand(conversationId, sourceTurnId) {
  return {
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: "unknown",
    normalizedQuestionFingerprint: "b".repeat(64),
    createOperationId: randomUUID(),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
    createdAt: at(),
  };
}

describe("P7-T04 PostgreSQL Telegram escalation notification persistence", {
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

  test("creates one durable intent, claims it once, and persists provider correlation", async () => {
    const conversationId = await createConversation(repositories, "claim");
    const sourceTurnId = await createTurnWithMessage(database, repositories, conversationId);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
    const created = await escalation.createTicket(ticketCommand(conversationId, sourceTurnId));
    const notifications = repositories.escalationTicketNotificationRepository;
    const first = await notifications.createOrGetNotification({ ticketId: created.ticketId, conversationId, destinationChatId: CHAT_ID, createdAt: at() });
    const duplicate = await notifications.createOrGetNotification({ ticketId: created.ticketId, conversationId, destinationChatId: CHAT_ID, createdAt: at() });
    assert.equal(first.outcome, "created");
    assert.equal(duplicate.outcome, "existing");
    assert.equal(duplicate.notification.notificationId, first.notification.notificationId);

    const claims = await Promise.all([
      notifications.claimNotification({ notificationId: first.notification.notificationId, workerOwner: "worker-a", now: at(), leaseDurationMs: 30_000, maxAttempts: 3 }),
      notifications.claimNotification({ notificationId: first.notification.notificationId, workerOwner: "worker-b", now: at(), leaseDurationMs: 30_000, maxAttempts: 3 }),
    ]);
    assert.equal(claims.filter((entry) => entry.outcome === "claimed").length, 1);
    assert.equal(claims.filter((entry) => entry.outcome === "busy").length, 1);
    const claimed = claims.find((entry) => entry.outcome === "claimed").notification;
    const sent = await notifications.markSent({ notificationId: claimed.notificationId, leaseToken: claimed.leaseToken, externalChatId: CHAT_ID, externalMessageId: "9001", sentAt: at(1_000) });
    assert.equal(sent.notification.status, "sent");
    await escalation.transitionTicket({ ticketId: created.ticketId, conversationId, expectedStateVersion: 1, action: "mark_notified", operationId: randomUUID(), requestedAt: at(1_000) });
    const persisted = await notifications.findById(first.notification.notificationId);
    assert.equal(persisted.externalMessageId, "9001");
    assert.equal((await escalation.getTicket({ ticketId: created.ticketId, conversationId })).status, "notified");
  });

  test("runs the full trusted-source notifier against PostgreSQL without contacting Telegram", async () => {
    const conversationId = await createConversation(repositories, "service");
    const sourceTurnId = await createTurnWithMessage(database, repositories, conversationId, "Please ask a human about this unusual repair.");
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
    const created = await escalation.createTicket(ticketCommand(conversationId, sourceTurnId));
    const calls = [];
    const service = createTelegramEscalationNotificationService({
      config: serviceConfig(),
      notificationRepository: repositories.escalationTicketNotificationRepository,
      escalationService: escalation,
      telegramNotifier: { async sendEscalationNotification(input) { calls.push(input); return { provider: "telegram", messageId: "9002", chatId: CHAT_ID, accepted: true }; } },
      normalizedTurnRepository: repositories.normalizedTurnRepository,
      queueRuntime: fakeQueueRuntime(),
      clock: () => new Date(at()),
      workerOwner: "integration-worker",
    });
    const scheduled = await service.schedule({ ticketId: created.ticketId, conversationId });
    assert.equal(scheduled.outcome, "scheduled");
    const notification = await repositories.escalationTicketNotificationRepository.findById(scheduled.notificationId);
    const sent = await service.process(notification.notificationId);
    const replay = await service.process(notification.notificationId);
    assert.equal(sent.outcome, "sent");
    assert.equal(replay.outcome, "already_sent");
    assert.equal(calls.length, 1);
    assert.equal((await escalation.getTicket({ ticketId: created.ticketId, conversationId })).status, "notified");
    const row = await database.pool.query("SELECT status, external_message_id FROM escalation_ticket_notifications WHERE id = $1", [notification.notificationId]);
    assert.deepEqual(row.rows[0], { status: "sent", external_message_id: "9002" });
  });
});
