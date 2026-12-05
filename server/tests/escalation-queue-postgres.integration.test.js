import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createEscalationService } from "../services/escalationService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createEscalationQueueService } from "../services/escalationQueueService.js";

const availability = await probeTestDatabase();
const START = new Date("2026-08-11T08:00:00.000Z");
const CHAT_ID = "-1001234567890";

function at(offsetMinutes = 0) {
  return new Date(START.getTime() + offsetMinutes * 60_000).toISOString();
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p7-t09-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p7-t09" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return result.conversation.id;
}

async function createTurn(pool, conversationId, offsetMinutes) {
  const id = randomUUID();
  const time = at(offsetMinutes);
  await pool.query(
    `INSERT INTO normalized_turns (
       id, conversation_id, processing_batch_id, status, first_message_at, last_message_at,
       quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at
     ) VALUES ($1, $2, $3, 'ready', $4, $4, $5, $6, 0, $4, $4, $4)`,
    [id, conversationId, randomUUID(), time, at(offsetMinutes + 1), at(offsetMinutes + 60)],
  );
  return id;
}

async function createTicket({ repositories, pool, escalation, label, status = "pending", offsetMinutes }) {
  const conversationId = await createConversation(repositories, label);
  const sourceTurnId = await createTurn(pool, conversationId, offsetMinutes);
  const ticket = await escalation.createTicket({
    conversationId,
    sourceTurnId,
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    category: label.includes("human") ? "human_help" : "unknown",
    normalizedQuestionFingerprint: `${String(offsetMinutes).padStart(2, "0")}${"a".repeat(62)}`,
    createOperationId: randomUUID(),
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: label.includes("tr") ? "tr" : "en" },
    createdAt: at(offsetMinutes),
  });
  let current = ticket;
  if (["notified", "answered", "delivery_pending", "completed", "failed"].includes(status)) {
    const notified = await escalation.transitionTicket({
      ticketId: ticket.ticketId,
      conversationId,
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: at(offsetMinutes + 2),
    });
    current = { ...current, status: notified.currentStatus, stateVersion: notified.currentStateVersion };
    const notificationId = randomUUID();
    await pool.query(
      `INSERT INTO escalation_ticket_notifications (
         id, ticket_id, conversation_id, provider, kind, reminder_ordinal,
         destination_chat_id, status, attempt_count, external_chat_id,
         external_message_id, sent_at, created_at, updated_at
       ) VALUES ($1, $2, $3, 'telegram', 'initial', 0, $4, 'sent', 1, $4, $5, $6, $7, $7)`,
      [notificationId, ticket.ticketId, conversationId, CHAT_ID, String(10_000 + offsetMinutes), at(offsetMinutes + 3), at(offsetMinutes + 2)],
    );
    if (["answered", "delivery_pending", "completed", "failed"].includes(status)) {
      await pool.query(
        `INSERT INTO escalation_ticket_answers (
           id, ticket_id, conversation_id, notification_id, source, provider,
           external_update_id, external_chat_id, external_message_id,
           external_reply_to_message_id, external_user_id, answer_text,
           answer_fingerprint, schema_version, created_at
         ) VALUES ($1, $2, $3, $4, 'telegram_admin', 'telegram', $5, $6, $7, $8, $9, $10, $11, 'escalation-admin-answer-v1', $12)`,
        [randomUUID(), ticket.ticketId, conversationId, notificationId, String(20_000 + offsetMinutes), CHAT_ID, String(30_000 + offsetMinutes), String(10_000 + offsetMinutes), "9007199254740991", "fixture answer", `${String(offsetMinutes).padStart(2, "0")}${"b".repeat(62)}`, at(offsetMinutes + 4)],
      );
      const answered = await escalation.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId,
        expectedStateVersion: 2,
        action: "accept_answer",
        operationId: randomUUID(),
        requestedAt: at(offsetMinutes + 4),
      });
      current = { ...current, status: answered.currentStatus, stateVersion: answered.currentStateVersion };
    }
    if (["delivery_pending", "completed", "failed"].includes(status)) {
      const delivery = await escalation.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId,
        expectedStateVersion: 3,
        action: "begin_delivery",
        operationId: randomUUID(),
        requestedAt: at(offsetMinutes + 5),
      });
      current = { ...current, status: delivery.currentStatus, stateVersion: delivery.currentStateVersion };
    }
    if (status === "completed" || status === "failed") {
      const final = await escalation.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId,
        expectedStateVersion: 4,
        action: status === "completed" ? "complete_delivery" : "mark_failed",
        operationId: randomUUID(),
        requestedAt: at(offsetMinutes + 6),
      });
      current = { ...current, status: final.currentStatus, stateVersion: final.currentStateVersion };
    }
  }
  if (status === "cancelled" || status === "expired") {
    const final = await escalation.transitionTicket({
      ticketId: ticket.ticketId,
      conversationId,
      expectedStateVersion: 1,
      action: status === "cancelled" ? "cancel" : "expire",
      operationId: randomUUID(),
      requestedAt: at(offsetMinutes + 2),
    });
    current = { ...current, status: final.currentStatus, stateVersion: final.currentStateVersion };
  }
  return { ...current, conversationId };
}

describe("P7-T09 PostgreSQL escalation queue read model", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let repositories;
  let service;
  let tickets;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
    tickets = {
      pending: await createTicket({ repositories, pool: database.pool, escalation, label: "pending", offsetMinutes: 0 }),
      notified: await createTicket({ repositories, pool: database.pool, escalation, label: "notified", status: "notified", offsetMinutes: 10 }),
      answered: await createTicket({ repositories, pool: database.pool, escalation, label: "answered", status: "answered", offsetMinutes: 20 }),
      deliveryPending: await createTicket({ repositories, pool: database.pool, escalation, label: "delivery-pending", status: "delivery_pending", offsetMinutes: 30 }),
      failed: await createTicket({ repositories, pool: database.pool, escalation, label: "failed", status: "failed", offsetMinutes: 40 }),
      completed: await createTicket({ repositories, pool: database.pool, escalation, label: "completed", status: "completed", offsetMinutes: 50 }),
      cancelled: await createTicket({ repositories, pool: database.pool, escalation, label: "cancelled", status: "cancelled", offsetMinutes: 60 }),
      expired: await createTicket({ repositories, pool: database.pool, escalation, label: "expired", status: "expired", offsetMinutes: 70 }),
      turkish: await createTicket({ repositories, pool: database.pool, escalation, label: "tr-human", status: "notified", offsetMinutes: 80 }),
    };
    await database.pool.query(
      `INSERT INTO escalation_ticket_notifications (
         id, ticket_id, conversation_id, provider, kind, reminder_ordinal,
         destination_chat_id, status, attempt_count, external_chat_id,
         external_message_id, sent_at, created_at, updated_at
       ) VALUES
       ($1, $2, $3, 'telegram', 'reminder', 1, $4, 'sent', 1, $4, '50001', $5, $6, $6),
       ($7, $2, $3, 'telegram', 'reminder', 2, $4, 'sent', 1, $4, '50002', $8, $6, $6)`,
      [randomUUID(), tickets.notified.ticketId, tickets.notified.conversationId, CHAT_ID, at(12), at(11), randomUUID(), at(13)],
    );
    service = createEscalationQueueService({ repository: repositories.escalationQueueRepository, clock: () => new Date(at(120)) });
  });

  after(async () => {
    await database?.cleanup();
  });

  test("returns the default operational queue with safe notification, answer, delivery, and timing metadata", async () => {
    const result = await service.list({});
    assert.equal(result.hasMore, false);
    assert.deepEqual(result.items.map((item) => item.status), ["pending", "notified", "answered", "delivery_pending", "failed", "notified"]);
    const notified = result.items.find((item) => item.ticketId === tickets.notified.ticketId);
    assert.equal(notified.notification.initialSent, true);
    assert.equal(notified.notification.reminderCount, 2);
    assert.equal(notified.notification.lastReminderAt, at(13));
    const answered = result.items.find((item) => item.ticketId === tickets.answered.ticketId);
    assert.equal(answered.answer.present, true);
    assert.equal(answered.delivery.state, "not_started");
    const failed = result.items.find((item) => item.ticketId === tickets.failed.ticketId);
    assert.equal(failed.delivery.state, "failed");
    assert.equal(result.items.some((item) => ["completed", "cancelled", "expired"].includes(item.status)), false);
    assert.doesNotMatch(JSON.stringify(result), /fixture answer|external_|telegram|9007199254740991|question|phone|email/i);
  });

  test("supports explicit terminal filters without changing the default queue", async () => {
    const result = await service.list({ statuses: ["completed", "cancelled", "expired"], sort: "newest_first" });
    assert.deepEqual(result.items.map((item) => item.status), ["expired", "cancelled", "completed"]);
  });

  test("applies locale, answer, delivery, and created-time filters", async () => {
    const tr = await service.list({ locale: "tr", statuses: ["notified"] });
    assert.equal(tr.items.length, 1);
    assert.equal(tr.items[0].locale, "tr");
    const answered = await service.list({ hasAnswer: true, statuses: ["answered", "delivery_pending", "failed"] });
    assert.deepEqual(answered.items.map((item) => item.status), ["answered", "delivery_pending", "failed"]);
    const pendingDelivery = await service.list({ deliveryState: "pending", statuses: ["delivery_pending"] });
    assert.equal(pendingDelivery.items.length, 1);
    const bounded = await service.list({ createdFrom: at(20), createdTo: at(40), statuses: ["answered", "delivery_pending"] });
    assert.deepEqual(bounded.items.map((item) => item.status), ["answered", "delivery_pending"]);
  });

  test("uses stable bounded cursor pagination and rejects a cursor under different filters", async () => {
    const first = await service.list({ statuses: ["pending", "notified"], limit: 1 });
    assert.equal(first.items.length, 1);
    assert.equal(first.hasMore, true);
    assert.ok(first.nextCursor);
    const second = await service.list({ statuses: ["pending", "notified"], limit: 1, cursor: first.nextCursor });
    assert.equal(second.items.length, 1);
    assert.notEqual(second.items[0].ticketId, first.items[0].ticketId);
    await assert.rejects(
      service.list({ statuses: ["pending"], limit: 1, cursor: first.nextCursor }),
      (error) => error.code === "escalation_queue_input_invalid",
    );
  });

  test("keeps cursor pagination stable when a later ticket is inserted between page reads", async () => {
    const first = await service.list({ statuses: ["pending", "notified"], limit: 1 });
    assert.equal(first.items[0].ticketId, tickets.pending.ticketId);
    const escalation = createEscalationService({ repository: repositories.escalationTicketRepository, clock: () => new Date(at()) });
    const inserted = await createTicket({
      repositories,
      pool: database.pool,
      escalation,
      label: "inserted-after-page-one",
      status: "notified",
      offsetMinutes: 5,
    });
    const second = await service.list({ statuses: ["pending", "notified"], limit: 1, cursor: first.nextCursor });
    assert.equal(second.items[0].ticketId, inserted.ticketId);
    assert.notEqual(second.items[0].ticketId, first.items[0].ticketId);
  });

  test("reloads the same queue from a fresh repository and service instance", async () => {
    const freshRepositories = createPostgresRepositories({ pool: database.pool });
    const freshService = createEscalationQueueService({
      repository: freshRepositories.escalationQueueRepository,
      clock: () => new Date(at(120)),
    });
    const result = await freshService.list({ statuses: ["notified"], categories: ["human_help"], limit: 100 });
    assert.deepEqual(result.items.map((item) => item.ticketId), [tickets.turkish.ticketId]);
    assert.equal(result.items[0].locale, "tr");
  });
});
