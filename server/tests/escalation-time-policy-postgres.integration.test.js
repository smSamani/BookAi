import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { resolveTelegramAdminConfig } from "../config/telegram.js";
import { createEscalationService } from "../services/escalationService.js";
import { createEscalationTimePolicyService } from "../services/escalationTimePolicyService.js";
import { createTelegramEscalationNotificationService } from "../services/telegramEscalationNotificationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const availability = await probeTestDatabase();
const CHAT_ID = "-1001234567890";
const USER_ID = "9007199254740991";
const START = new Date("2026-08-10T06:00:00.000Z");

function at(hours = 0, minutes = 0) {
  return new Date(START.getTime() + hours * 60 * 60_000 + minutes * 60_000).toISOString();
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t08-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t08" },
  });
  const conversation = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return conversation.conversation.id;
}

async function createTurn(pool, conversationId, createdAt = at()) {
  const turnId = randomUUID();
  const base = new Date(createdAt);
  const quiet = new Date(base.getTime() + 60_000).toISOString();
  const maximum = new Date(base.getTime() + 60 * 60_000).toISOString();
  await pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [turnId, conversationId, randomUUID(), createdAt, quiet, maximum],
  );
  return turnId;
}

function command(conversationId, sourceTurnId, { createdAt = at(), fingerprint = "a".repeat(64) } = {}) {
  return {
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: "unknown",
    normalizedQuestionFingerprint: fingerprint,
    createOperationId: randomUUID(),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
    createdAt,
  };
}

function timeConfig(overrides = {}) {
  return {
    enabled: true,
    timezone: "Europe/Istanbul",
    businessDays: [1, 2, 3, 4, 5],
    opensAt: "09:00",
    closesAt: "18:00",
    reminderIntervalMinutes: 120,
    maxReminders: 1,
    expiryHours: 72,
    schedulerIntervalMs: 60_000,
    batchSize: 20,
    ...overrides,
  };
}

function telegramConfig() {
  return resolveTelegramAdminConfig({
    env: {
      NODE_ENV: "test",
      TELEGRAM_ADMIN_BOT_ENABLED: "true",
      TELEGRAM_ADMIN_BOT_TOKEN: "123456789:fixture-token",
      TELEGRAM_WEBHOOK_SECRET_TOKEN: "fixture-telegram-secret-token",
      TELEGRAM_ALLOWED_USER_IDS: USER_ID,
      TELEGRAM_ALLOWED_CHAT_IDS: CHAT_ID,
      TELEGRAM_TEST_CHAT_ID: CHAT_ID,
      TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED: "true",
      TELEGRAM_ESCALATION_CHAT_ID: CHAT_ID,
    },
  });
}

function queueFixture() {
  const jobs = new Map();
  const queue = {
    async getJob(jobId) { return jobs.get(jobId); },
  };
  return {
    jobs,
    getQueue() { return queue; },
    async addJob(name, jobName, data, options) {
      const job = { id: options.jobId, name: jobName, data, async getState() { return "waiting"; } };
      jobs.set(options.jobId, job);
      return job;
    },
  };
}

async function createNotifiedTicket({ database, repositories, label }) {
  const conversationId = await createConversation(repositories, label);
  const sourceTurnId = await createTurn(database.pool, conversationId);
  const escalation = createEscalationService({ repository: repositories.escalationTicketRepository });
  const created = await escalation.createTicket(command(conversationId, sourceTurnId));
  const notifications = repositories.escalationTicketNotificationRepository;
  const initial = await notifications.createOrGetNotification({ ticketId: created.ticketId, conversationId, destinationChatId: CHAT_ID, createdAt: at(1) });
  const claimed = await notifications.claimNotification({ notificationId: initial.notification.notificationId, workerOwner: `fixture-${label}`, now: at(1, 1), leaseDurationMs: 30_000, maxAttempts: 3 });
  await notifications.markSent({ notificationId: claimed.notification.notificationId, leaseToken: claimed.notification.leaseToken, externalChatId: CHAT_ID, externalMessageId: "9901", sentAt: at(1, 2) });
  await escalation.transitionTicket({ ticketId: created.ticketId, conversationId, expectedStateVersion: 1, action: "mark_notified", operationId: randomUUID(), requestedAt: at(1, 3) });
  return { conversationId, escalation, ticket: created, notifications };
}

describe("P7-T08 PostgreSQL reminder and expiry persistence", {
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

  test("persists one reminder occurrence, sends it through the existing Telegram boundary, and survives policy restart", async () => {
    const conversationId = await createConversation(repositories, "reminder");
    const sourceTurnId = await createTurn(database.pool, conversationId);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository });
    const created = await escalation.createTicket(command(conversationId, sourceTurnId));
    const notifications = repositories.escalationTicketNotificationRepository;
    const initial = await notifications.createOrGetNotification({ ticketId: created.ticketId, conversationId, destinationChatId: CHAT_ID, createdAt: at(1) });
    const claimed = await notifications.claimNotification({ notificationId: initial.notification.notificationId, workerOwner: "fixture-initial", now: at(1, 1), leaseDurationMs: 30_000, maxAttempts: 3 });
    await notifications.markSent({ notificationId: claimed.notification.notificationId, leaseToken: claimed.notification.leaseToken, externalChatId: CHAT_ID, externalMessageId: "9001", sentAt: at(1, 2) });
    await escalation.transitionTicket({ ticketId: created.ticketId, conversationId, expectedStateVersion: 1, action: "mark_notified", operationId: randomUUID(), requestedAt: at(1, 3) });

    const queue = queueFixture();
    const sent = [];
    const telegram = createTelegramEscalationNotificationService({
      config: telegramConfig(),
      notificationRepository: notifications,
      escalationService: escalation,
      telegramNotifier: {
        async sendEscalationNotification({ text }) {
          sent.push(text);
          return { provider: "telegram", chatId: CHAT_ID, messageId: String(9001 + sent.length), accepted: true };
        },
      },
      normalizedTurnRepository: { async loadContext() { throw new Error("Reminder must not load customer content."); } },
      queueRuntime: queue,
      clock: () => new Date(at(3, 2)),
    });
    const policy = createEscalationTimePolicyService({
      config: timeConfig(),
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: notifications,
      escalationService: escalation,
      telegramNotificationService: telegram,
      clock: () => new Date(at(3, 2)),
    });

    await policy.start();
    assert.equal(queue.jobs.size, 1);
    const [job] = [...queue.jobs.values()];
    assert.deepEqual(Object.keys(job.data), ["notificationId"]);
    assert.equal("text" in job.data, false);
    const reminderId = job.data.notificationId;
    const reminderResult = await telegram.process(reminderId);
    assert.equal(reminderResult.outcome, "sent");
    assert.equal(sent.length, 1);
    assert.match(sent[0], /iFixNow escalation reminder/);
    assert.doesNotMatch(sent[0], /customer|phone|email/i);

    await policy.sweep();
    const replay = await telegram.process(reminderId);
    assert.equal(replay.outcome, "already_sent");
    assert.equal(sent.length, 1);
    const answer = await repositories.escalationTicketRepository.acceptAdminAnswer({
      replyToMessageId: "9002",
      externalUpdateId: "9100",
      externalChatId: CHAT_ID,
      externalMessageId: "9101",
      externalUserId: USER_ID,
      answerText: "The responsible team has confirmed the next step.",
      answerFingerprint: "c".repeat(64),
      createdAt: at(3, 3),
    });
    assert.equal(answer.outcome, "accepted");
    assert.equal((await escalation.getTicket({ ticketId: created.ticketId, conversationId })).status, "answered");
    const rows = await notifications.listForTicket({ ticketId: created.ticketId, conversationId });
    assert.equal(rows.filter((row) => row.kind === "initial").length, 1);
    assert.equal(rows.filter((row) => row.kind === "reminder").length, 1);
    assert.equal(rows.find((row) => row.kind === "reminder").reminderOrdinal, 1);
    await policy.close();

    const restarted = createEscalationTimePolicyService({
      config: timeConfig(),
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: notifications,
      escalationService: escalation,
      telegramNotificationService: telegram,
      clock: () => new Date(at(3, 2)),
    });
    await restarted.start();
    await restarted.close();
    assert.equal((await notifications.listForTicket({ ticketId: created.ticketId, conversationId })).filter((row) => row.kind === "reminder").length, 1);
    assert.equal(sent.length, 1);
  });

  test("expires a pending ticket through the state machine and leaves future deduplication available", async () => {
    const conversationId = await createConversation(repositories, "expiry");
    const firstTurn = await createTurn(database.pool, conversationId);
    const secondTurn = await createTurn(database.pool, conversationId, at(3));
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository });
    const first = await escalation.createTicket(command(conversationId, firstTurn, { fingerprint: "b".repeat(64) }));
    const policy = createEscalationTimePolicyService({
      config: timeConfig(),
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: repositories.escalationTicketNotificationRepository,
      escalationService: escalation,
      telegramNotificationService: { async scheduleReminder() { throw new Error("pending ticket must not remind"); } },
      clock: () => new Date(at(72)),
    });
    await policy.start();
    await policy.close();
    const expired = await escalation.getTicket({ ticketId: first.ticketId, conversationId });
    assert.equal(expired.status, "expired");
    const events = await database.pool.query("SELECT action, current_status FROM escalation_ticket_events WHERE ticket_id = $1 ORDER BY state_version", [first.ticketId]);
    assert.equal(events.rows.filter((row) => row.action === "expire").length, 1);
    assert.equal(events.rows.at(-1).current_status, "expired");

    const replacement = await escalation.createTicketWithPendingDeduplication(command(conversationId, secondTurn, { fingerprint: "b".repeat(64), createdAt: at(72) }));
    assert.equal(replacement.duplicate, false);
    assert.notEqual(replacement.ticketId, first.ticketId);
  });

  test("competing policy workers create one reminder row and one expiry transition", async () => {
    const notified = await createNotifiedTicket({ database, repositories, label: "concurrent-reminder" });
    const queue = queueFixture();
    const telegram = createTelegramEscalationNotificationService({
      config: telegramConfig(),
      notificationRepository: notified.notifications,
      escalationService: notified.escalation,
      telegramNotifier: {
        async sendEscalationNotification() { return { provider: "telegram", chatId: CHAT_ID, messageId: "9910", accepted: true }; },
      },
      normalizedTurnRepository: { async loadContext() { throw new Error("Reminder must not load customer content."); } },
      queueRuntime: queue,
      clock: () => new Date(at(3, 2)),
    });
    const policyOptions = {
      config: timeConfig(),
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: notified.notifications,
      escalationService: notified.escalation,
      telegramNotificationService: telegram,
      clock: () => new Date(at(3, 2)),
    };
    const first = createEscalationTimePolicyService(policyOptions);
    const second = createEscalationTimePolicyService(policyOptions);
    await Promise.all([first.start(), second.start()]);
    const reminderRows = await notified.notifications.listForTicket({ ticketId: notified.ticket.ticketId, conversationId: notified.conversationId });
    assert.equal(reminderRows.filter((row) => row.kind === "reminder").length, 1);
    assert.equal(queue.jobs.size, 1);
    await first.close();
    await second.close();

    const pendingConversation = await createConversation(repositories, "concurrent-expiry");
    const pendingTurn = await createTurn(database.pool, pendingConversation);
    const pending = await notified.escalation.createTicket(command(pendingConversation, pendingTurn, { fingerprint: "d".repeat(64) }));
    const expiryOptions = {
      config: timeConfig(),
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: repositories.escalationTicketNotificationRepository,
      escalationService: notified.escalation,
      telegramNotificationService: { async scheduleReminder() { throw new Error("Pending expiry must not remind"); } },
      clock: () => new Date(at(72)),
    };
    const expiryA = createEscalationTimePolicyService(expiryOptions);
    const expiryB = createEscalationTimePolicyService(expiryOptions);
    await Promise.all([expiryA.start(), expiryB.start()]);
    await expiryA.close();
    await expiryB.close();
    const expiryEvents = await database.pool.query("SELECT action FROM escalation_ticket_events WHERE ticket_id = $1 AND action = 'expire'", [pending.ticketId]);
    assert.equal(expiryEvents.rows.length, 1);
  });
});
