import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it, beforeEach, afterEach } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createTelegramCustomerIngressService } from "../services/telegramCustomerIngressService.js";
import { createTelegramCustomerAdapter } from "../integrations/telegram/customerAdapter.js";
import { resolveTelegramCustomerConfig } from "../config/telegramCustomer.js";
import { resolveRuntimeConfig } from "../config/runtime.js";
import { createRuntime } from "../createRuntime.js";
import { createServer } from "../app.js";
import { createCustomerResponseRequest, createCustomerResponseFlow } from "../../agent/src/response/flow.js";
import { createCustomerResponseOutboxService } from "../services/customerResponseOutboxService.js";
import { createEscalationService } from "../services/escalationService.js";
import { createEscalationAnswerDeliveryService } from "../services/escalationAnswerDeliveryService.js";
import { createOutboundDeliveryService } from "../services/outboundDeliveryService.js";

const availability = await probeTestDatabase();
const fixtureSecret = "fixture_customer_" + "x".repeat(32);
const env = {
  TELEGRAM_CUSTOMER_BOT_ENABLED: "true",
  TELEGRAM_CUSTOMER_BOT_TOKEN: "100001:" + "f".repeat(35),
  TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN: fixtureSecret,
};
const request = { headers: { "x-telegram-bot-api-secret-token": fixtureSecret } };
const raw = (userId, sequence, updateId, text) => Buffer.from(JSON.stringify({
  update_id: updateId,
  message: { message_id: sequence, from: { id: userId, is_bot: false },
    chat: { id: userId, type: "private" }, date: 1_800_000_000, text },
}));
const protector = createRecipientTargetProtector({ key: Buffer.alloc(32, 17) });
const config = {
  enabled: true, leaseDurationMs: 30_000, maxAttempts: 3, retryBaseDelayMs: 100, retryMaxDelayMs: 1_000,
};

describe("BookAi Telegram durable customer inbox, consent and mock Outbox", { skip: !availability.available }, () => {
  let database, repos, adapter, ingress, consentRepo, dispatcher, sends, wake, lastSequence;
  beforeEach(async () => {
    database = await createIsolatedTestDatabase();
    repos = createPostgresRepositories({ pool: database.pool });
    consentRepo = createPostgresTelegramConsentRepository({ executor: database.pool });
    sends = []; wake = []; lastSequence = new Map();
    adapter = createTelegramCustomerAdapter({ config: resolveTelegramCustomerConfig({ env }), fetchImpl: async (_url, options) => {
      const input = JSON.parse(options.body);
      sends.push(input);
      const chat = Number(input.chat_id);
      const sequence = (lastSequence.get(chat) || 0) + 1;
      lastSequence.set(chat, sequence);
      return new Response(JSON.stringify({ ok: true, result: { message_id: sequence, chat: { id: chat } } }),
        { status: 200, headers: { "content-type": "application/json" } });
    } });
    ingress = createTelegramCustomerIngressService({ pool: database.pool, adapter, recipientTargetProtector: protector,
      conversationProcessing: { enabled: true, enqueueConversation: async (id) => wake.push(id) } });
    dispatcher = createOutboundDeliveryService({ outboxRepository: repos.outboxRepository, recipientTargetProtector: protector,
      telegramCustomerAdapter: adapter, config });
  });
  afterEach(async () => { adapter?.close(); await database?.cleanup(); });

  async function send(user, sequence, event, text) {
    lastSequence.set(user, Math.max(lastSequence.get(user) || 0, sequence));
    return ingress.handle({ rawBody: raw(user, sequence, event, text), request });
  }
  async function noticeFor(user) {
    const update = adapter.acceptWebhook({ payload: JSON.parse(raw(user, 1, 1, "/start").toString()), request });
    const identity = await repos.channelIdentityRepository.findChannelIdentityByExternalId("telegram", update.senderExternalId);
    const consent = await consentRepo.find(identity.id);
    const conversation = await repos.conversationRepository.findActiveConversationByIdentity(identity.id);
    return { identity, consent, conversation };
  }
  async function queueResponse({ identity, conversation }, text) {
    const grant = await consentRepo.find(identity.id);
    const message = await repos.messageRepository.createMessage({
      conversationId: conversation.id, channel: "telegram", direction: "outbound", contentType: "text", senderType: "agent",
      metadata: { consentEpoch: String(grant.lastCommandSequence) },
      recipientChannelIdentityId: identity.id, body: text, status: "queued",
    });
    const outbox = await repos.outboxRepository.createOutboxMessage({
      conversationId: conversation.id, channel: "telegram", messageId: message.id, recipientIdentityId: identity.id,
      content: { type: "text", text }, idempotencyKey: `fixture-${randomUUID()}`,
    });
    return outbox.outbox.id;
  }

  async function seedTurn(conversationId, messages) {
    const turnId = randomUUID();
    const at = messages[0].createdAt;
    const last = messages.at(-1).createdAt;
    await database.pool.query(
      `INSERT INTO normalized_turns (id, conversation_id, processing_batch_id, status, first_message_at,
        last_message_at, quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at)
       VALUES ($1,$2,$3,'ready',$4,$5,$5,$5,0,$4,$5,$5)`,
      [turnId, conversationId, randomUUID(), at, last],
    );
    for (const [position, message] of messages.entries()) await database.pool.query(
      `INSERT INTO normalized_turn_memberships (normalized_turn_id, conversation_id, message_id, message_position, received_at)
       VALUES ($1,$2,$3,$4,$5)`, [turnId, conversationId, message.id, position, message.createdAt],
    );
    return turnId;
  }

  async function grantAndTurn(user = 200001, eventBase = 1) {
    await send(user, 1, eventBase, "/start");
    const fixture = await noticeFor(user);
    await dispatcher.process(fixture.consent.noticeOutboxId);
    await send(user, 3, eventBase + 1, "/consent");
    await send(user, 4, eventBase + 2, "Synthetic status inquiry");
    const messages = await repos.messageRepository.listMessagesForConversation(fixture.conversation.id);
    const message = messages.find(m => m.direction === "inbound");
    const turnId = await seedTurn(fixture.conversation.id, [message]);
    await repos.conversationRepository.updateConversationActivity(fixture.conversation.id, { language: "en" });
    return { ...fixture, turnId, message };
  }

  it("queues the existing fixed response flow for the exact current Telegram source turn, once", async () => {
    const a = await grantAndTurn();
    const b = await grantAndTurn(200002, 10);
    const response = createCustomerResponseOutboxService({ pool: database.pool, repositories: repos,
      versionMetadataConfig: { releaseVersion: "test-fixture" } });
    const workflowId = randomUUID();
    const flow = createCustomerResponseFlow({ config: { enabled: true }, enqueue: response.enqueue,
      getCurrentWorkflowVersion: async () => 1 });
    const request = createCustomerResponseRequest({
      conversationId: a.conversation.id, normalizedTurnId: a.turnId, channel: "telegram", workflowType: "status",
      workflowId, workflowVersion: 1, locale: "en",
      directive: { workflowId, conversationId: a.conversation.id, version: 1, status: "collecting", action: "ASK_STATUS_REFERENCE" },
    });
    const prepared = await flow.render(request);
    await assert.rejects(response.enqueue({ ...prepared.command, channel: "whatsapp" }), /channel/);
    await assert.rejects(response.enqueue({ ...prepared.command, normalizedTurnId: b.turnId }), /consent grant/);
    const first = await flow.submit(request);
    const replay = await flow.submit(request);
    assert.equal(first.outboxMessageId, replay.outboxMessageId);
    await send(200001, 5, 4, "Second synthetic status inquiry");
    const secondMessage = (await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m => m.body === "Second synthetic status inquiry");
    const secondTurn = await seedTurn(a.conversation.id, [secondMessage]);
    await assert.rejects(response.enqueue({ ...prepared.command, normalizedTurnId: secondTurn }), /bound to different/);
    const secondPrepared = await flow.render({ ...request, normalizedTurnId: secondTurn });
    assert.notEqual(prepared.idempotencyKey, secondPrepared.idempotencyKey);
    const run = await repos.localRunRepository.findByResponseId(first.responseId);
    assert.equal(run.channel, "telegram");
    assert.equal((await dispatcher.process(first.outboxMessageId)).outcome, "sent");
    assert.equal(sends.at(-1).chat_id, "200001");
    await send(200001, 7, 5, "/stop");
    await send(200001, 8, 6, "/start");
    const newConsent = await noticeFor(200001);
    await dispatcher.process(newConsent.consent.noticeOutboxId);
    await send(200001, 10, 7, "/consent");
    await assert.rejects(response.enqueue(prepared.command), /consent grant/);
  });

  it("rejects a mixed-epoch turn even if one membership is current", async () => {
    const a = await grantAndTurn();
    await send(200001, 5, 4, "Old unassigned synthetic message");
    await send(200001, 6, 5, "/stop");
    await send(200001, 7, 6, "/start");
    const newConsent = await noticeFor(200001);
    await dispatcher.process(newConsent.consent.noticeOutboxId);
    await send(200001, 9, 7, "/consent");
    await send(200001, 10, 8, "New unassigned synthetic message");
    const messages = await repos.messageRepository.listMessagesForConversation(a.conversation.id);
    const old = messages.find(m => m.body === "Old unassigned synthetic message");
    const fresh = messages.find(m => m.body === "New unassigned synthetic message");
    const mixedTurn = await seedTurn(a.conversation.id, [old, fresh]);
    assert.equal(await consentRepo.loadTurnGrant({ conversationId: a.conversation.id, normalizedTurnId: mixedTurn }), null);
  });

  it("returns a separately accepted operator answer through the correct customer Telegram Outbox", async () => {
    const a = await grantAndTurn();
    const b = await grantAndTurn(200002, 10);
    const now = () => new Date().toISOString();
    const escalation = createEscalationService({ repository: repos.escalationTicketRepository, clock: () => new Date() });
    const ticket = await escalation.createTicket({
      conversationId: a.conversation.id, sourceTurnId: a.turnId, sourceWorkflowId: randomUUID(), sourceRunId: randomUUID(),
      category: "unknown", normalizedQuestionFingerprint: "b".repeat(64), createOperationId: randomUUID(),
      safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" }, createdAt: now(),
    });
    const notification = await repos.escalationTicketNotificationRepository.createOrGetNotification({
      ticketId: ticket.ticketId, conversationId: a.conversation.id, destinationChatId: "-1001234567890", createdAt: now(),
    });
    const claimed = await repos.escalationTicketNotificationRepository.claimNotification({
      notificationId: notification.notification.notificationId, workerOwner: "fixture-operator", now: now(), leaseDurationMs: 30_000, maxAttempts: 3,
    });
    const sent = await repos.escalationTicketNotificationRepository.markSent({
      notificationId: claimed.notification.notificationId, leaseToken: claimed.notification.leaseToken,
      externalChatId: "-1001234567890", externalMessageId: "20000", sentAt: now(),
    });
    await escalation.transitionTicket({ ticketId: ticket.ticketId, conversationId: a.conversation.id, expectedStateVersion: 1,
      action: "mark_notified", operationId: randomUUID(), requestedAt: now() });
    const accepted = await repos.escalationTicketRepository.acceptAdminAnswer({
      replyToMessageId: sent.notification.externalMessageId, externalUpdateId: "30000", externalChatId: "-1001234567890",
      externalMessageId: "40000", externalUserId: "123456789", answerText: "The support team can confirm the next step.",
      answerFingerprint: "c".repeat(64), createdAt: now(),
    });
    assert.equal(accepted.outcome, "accepted");
    const service = createEscalationAnswerDeliveryService({ config: { enabled: true, recoveryBatchSize: 100 },
      pool: database.pool, repositories: repos, escalationService: escalation });
    const command = { ticketId: ticket.ticketId, answerId: accepted.answer.answerId, conversationId: a.conversation.id,
      deliveryOperationId: randomUUID(), requestedAt: now() };
    await assert.rejects(service.schedule({ ...command, conversationId: b.conversation.id }), /match/);
    const first = await service.schedule(command);
    const replay = await service.schedule({ ...command, deliveryOperationId: randomUUID() });
    assert.equal(first.outboxMessageId, replay.outboxMessageId);
    const outbox = await repos.outboxRepository.findOutboxMessageById(first.outboxMessageId);
    assert.equal(outbox.channel, "telegram");
    assert.equal(outbox.recipientIdentityId, a.identity.id);
    const outcome = await dispatcher.process(outbox.id);
    assert.equal(outcome.outcome, "sent");
    assert.equal(sends.at(-1).chat_id, "200001");
    assert.equal((await service.handleOutboxOutcome(outcome)).outcome, "completed");
    assert.equal((await dispatcher.process(outbox.id)).outcome, "noop");
  });

  it("persists notice once, requires delivered notice before opt-in, and stores only post-consent text", async () => {
    assert.equal((await send(200001, 1, 1, "/start")).statusCode, 202);
    assert.equal((await send(200001, 1, 1, "/start")).body.duplicate, true);
    let a = await noticeFor(200001);
    assert.equal(a.consent.status, "pending");
    const target = await repos.channelIdentityRepository.getProtectedRecipientTarget(a.identity.id);
    assert.notEqual(target.ciphertext, "200001");
    assert.equal(protector.reveal(target), "200001");
    await send(200001, 2, 2, "/consent");
    assert.equal((await consentRepo.find(a.identity.id)).status, "pending");
    await send(200001, 3, 3, "Fixture pre-consent text");
    assert.equal(wake.length, 0);
    assert.equal((await dispatcher.process(a.consent.noticeOutboxId)).outcome, "sent");
    assert.equal((await dispatcher.process(a.consent.noticeOutboxId)).outcome, "noop");
    assert.equal(sends.length, 1);
    await send(200001, 2, 4, "/consent"); // delayed pre-notice command
    assert.equal((await consentRepo.find(a.identity.id)).status, "pending");
    await send(200001, 5, 5, "/consent");
    assert.equal((await ingress.loadEligibility({ conversationId: a.conversation.id })).consentGranted, true);
    await send(200001, 6, 6, "Synthetic repair inquiry");
    assert.equal((await send(200001, 6, 6, "Synthetic repair inquiry")).body.duplicate, true);
    assert.equal(wake.length, 1);
    const messages = await repos.messageRepository.listMessagesForConversation(a.conversation.id);
    assert.equal(messages.filter(m => m.direction === "inbound").length, 1);
    assert.equal(messages.find(m => m.direction === "inbound").body, "Synthetic repair inquiry");
    assert.ok(!messages.some(m => m.body.includes("pre-consent")));
  });

  it("isolates two direct chats and blocks stale consent, withdrawal, and human-paused sends", async () => {
    await Promise.all([send(200001, 1, 1, "/start"), send(200002, 1, 2, "/start")]);
    const [a,b] = await Promise.all([noticeFor(200001), noticeFor(200002)]);
    assert.notEqual(a.identity.id, b.identity.id);
    assert.notEqual(a.conversation.id, b.conversation.id);
    await dispatcher.process(a.consent.noticeOutboxId);
    await dispatcher.process(b.consent.noticeOutboxId);
    await send(200001, 3, 3, "/consent");
    await send(200002, 3, 4, "/consent");
    const aOutbox = await queueResponse(a, "Synthetic response A");
    const bOutbox = await queueResponse(b, "Synthetic response B");
    await send(200001, 5, 5, "/stop");
    await send(200001, 4, 6, "/consent");
    assert.equal((await ingress.loadEligibility({ conversationId: a.conversation.id })).consentGranted, false);
    assert.equal((await dispatcher.process(aOutbox)).outcome, "dead_letter");
    await repos.conversationRepository.updateConversationStatus(b.conversation.id, "paused_for_human");
    assert.equal((await ingress.loadEligibility({ conversationId: b.conversation.id })).automationAllowed, false);
    assert.equal((await dispatcher.process(bOutbox)).outcome, "dead_letter");
    assert.equal(sends.length, 2);
    await send(200002, 5, 7, "Synthetic paused customer message");
    assert.equal(wake.length, 0);
    assert.equal((await repos.conversationRepository.findActiveConversationByIdentity(b.identity.id)).status, "paused_for_human");
  });

  it("invalidates pre-withdrawal response epochs even after fresh opt-in and honors blocked withdrawal", async () => {
    await send(200001, 1, 1, "/start");
    let a = await noticeFor(200001);
    await dispatcher.process(a.consent.noticeOutboxId);
    await send(200001, 3, 2, "/consent");
    const staleOutbox = await queueResponse(a, "Old consent response");
    await send(200001, 4, 3, "/stop");
    await send(200001, 5, 4, "/start");
    a = await noticeFor(200001);
    await dispatcher.process(a.consent.noticeOutboxId);
    await send(200001, 7, 5, "/consent");
    assert.equal((await consentRepo.find(a.identity.id)).status, "granted");
    assert.equal((await dispatcher.process(staleOutbox)).outcome, "dead_letter");
    const freshOutbox = await queueResponse(a, "Fresh consent response");
    assert.equal((await dispatcher.process(freshOutbox)).outcome, "sent");
    await repos.conversationRepository.updateConversationStatus(a.conversation.id, "blocked");
    await send(200001, 9, 6, "/stop");
    assert.equal((await consentRepo.find(a.identity.id)).status, "withdrawn");
  });

  it("composes a distinct bounded fixture-only HTTP customer webhook", async () => {
    const runtimeEnv = {
      ...env, NODE_ENV: "test", PERSISTENCE_DRIVER: "postgres", TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
      DATABASE_SSL: "disable", MESSAGING_IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 17).toString("base64"),
    };
    const { TEST_DATABASE_URL, ...unsafeEnv } = runtimeEnv;
    assert.throws(() => resolveRuntimeConfig({ env: { ...unsafeEnv, DATABASE_URL: "postgresql://fixture@127.0.0.1/runtime_demo" } }), /test fixtures/);
    assert.throws(() => resolveRuntimeConfig({ env: { ...runtimeEnv, NODE_ENV: "development", DATABASE_URL: "postgresql://fixture@127.0.0.1/runtime_demo" } }), /test fixtures/);
    assert.throws(() => resolveRuntimeConfig({ env: { ...runtimeEnv, AGENT_LANGSMITH_TRACING_ENABLED: "true", LANGSMITH_PROJECT: "bookai-test", LANGSMITH_API_KEY: "fixture-trace-secret" } }), /tracing is disabled/);
    await assert.rejects(createRuntime({ env: runtimeEnv, pool: database.pool, ownPool: false }), /injected fixture/);
    const runtime = await createRuntime({
      env: runtimeEnv, pool: database.pool, ownPool: false,
      telegramCustomerFetch: async () => { throw new Error("No external calls"); },
    });
    const server = createServer({ runtime });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const customerRoute = baseUrl + "/api/integrations/telegram/customer/webhook";
      const post = (secret, body = raw(200001, 1, 1, "/start")) => fetch(customerRoute, {
        method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret }, body,
      });
      assert.equal((await post("wrong_fixture_secret")).status, 401);
      const response = await post(fixtureSecret);
      assert.equal(response.status, 202);
      assert.deepEqual(await response.json(), { accepted: true, ignored: true });
      assert.equal((await fetch(customerRoute)).status, 405);
      assert.equal((await fetch(baseUrl + "/api/integrations/telegram/admin/webhook", {
        method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": fixtureSecret }, body: raw(200001, 1, 1, "/start"),
      })).status, 503);
    } finally {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      await runtime.close();
    }
  });

  it("never sends pending work through a different customer bot", async () => {
    await send(200001, 1, 1, "/start");
    const a = await noticeFor(200001);
    let wrongSends = 0;
    const otherBot = createTelegramCustomerAdapter({
      config: resolveTelegramCustomerConfig({ env: { ...env, TELEGRAM_CUSTOMER_BOT_TOKEN: "100002:" + "g".repeat(35) } }),
      fetchImpl: async () => { wrongSends++; throw new Error("No external call"); },
    });
    try {
      const otherDispatcher = createOutboundDeliveryService({ outboxRepository: repos.outboxRepository,
        recipientTargetProtector: protector, telegramCustomerAdapter: otherBot, config });
      assert.equal((await otherDispatcher.process(a.consent.noticeOutboxId)).failureCode, "telegram_customer_bot_scope_mismatch");
      assert.equal(wrongSends, 0);
    } finally { otherBot.close(); }
  });

  it("rejects missing authentication and oversized raw body before persist", async () => {
    await assert.rejects(ingress.handle({ rawBody: raw(200001, 1, 1, "/start"), request: { headers: {} } }), /authentication failed/);
    await assert.rejects(ingress.handle({ rawBody: Buffer.alloc(256 * 1024 + 1), request }), /too large/);
    const rows = await database.pool.query("SELECT count(*)::int AS count FROM inbound_events");
    assert.equal(rows.rows[0].count, 0);
  });
});
