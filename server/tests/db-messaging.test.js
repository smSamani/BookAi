import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it, test } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createJsonRepositories } from "../repositories/json/index.js";

const availability = await probeTestDatabase();

if (isStrictPostgresTests() && !availability.available) {
  test("strict PostgreSQL mode requires a reachable safe test target", () => {
    throw new Error(`REQUIRE_POSTGRES_TESTS=true but the safe PostgreSQL target is unavailable (${availability.reason}).`);
  });
}

const integrationEnabled = availability.available;

function customerInput(label = "fixture") {
  return {
    id: randomUUID(),
    name: `Fictional Messaging Customer ${label}`,
    phone: `fixture-messaging-${label}-${randomUUID().slice(0, 8)}`,
    email: `${label}-${randomUUID().slice(0, 8)}@example.test`,
  };
}

async function insertCustomer(database, input = customerInput()) {
  await database.pool.query(
    "INSERT INTO customers (id, name, phone, email) VALUES ($1, $2, $3, $4)",
    [input.id, input.name, input.phone, input.email],
  );
  return input;
}

async function createIdentityAndConversation(repositories, customerId, channel = "whatsapp") {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    customerId,
    channel,
    externalUserId: `${channel}-fixture-${randomUUID()}`,
    externalUserIdProtected: "encrypted-fixture-identity",
    channelMetadata: { source: "test", fixture: true },
  });
  const conversation = await repositories.conversationRepository.createConversation({
    customerId,
    channelIdentityId: identity.identity.id,
  });
  return { identity: identity.identity, conversation };
}

describe("P4-T02 messaging persistence", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("creates the additive messaging tables, constraints, and operational indexes", async () => {
    const tables = await database.pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = current_schema()
         AND table_name = ANY($1::text[]) ORDER BY table_name`,
      [["channel_identities", "conversations", "messages", "inbound_events", "outbox_messages"]],
    );
    assert.deepEqual(tables.rows.map((row) => row.table_name), ["channel_identities", "conversations", "inbound_events", "messages", "outbox_messages"]);
    const indexes = await database.pool.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()
       AND indexname = ANY($1::text[]) ORDER BY indexname`,
      [["idx_channel_identities_customer_channel", "idx_channel_identities_unlinked_lookup", "idx_conversations_one_open_per_identity", "idx_conversations_unlinked_identity_updated", "idx_messages_pending_delivery", "idx_inbound_events_external_unique", "idx_outbox_available", "idx_outbox_one_active_per_message", "idx_outbox_lease_expiry"]],
    );
    assert.equal(indexes.rows.length, 9);
    const constraints = await database.pool.query(
      `SELECT COUNT(*)::integer AS count FROM information_schema.table_constraints
       WHERE table_schema = current_schema() AND table_name IN ('channel_identities', 'conversations', 'messages', 'inbound_events', 'outbox_messages')
       AND constraint_type IN ('CHECK', 'FOREIGN KEY', 'UNIQUE')`,
    );
    assert.ok(constraints.rows[0].count >= 20);
  });

  it("resolves channel identities safely and serializes the active conversation", async () => {
    const customer = await insertCustomer(database, customerInput("identity"));
    const externalUserId = `whatsapp-concurrent-${randomUUID()}`;
    const results = await Promise.all(Array.from({ length: 12 }, () => repositories.channelIdentityRepository.createOrResolveChannelIdentity({
      customerId: customer.id,
      channel: "whatsapp",
      externalUserId,
      externalUserIdProtected: "encrypted-fixture-identity",
      channelMetadata: { source: "test" },
    })));
    assert.equal(new Set(results.map(({ identity }) => identity.id)).size, 1);
    assert.equal(results.filter(({ created }) => created).length, 1);
    assert.equal(results[0].identity.hasProtectedExternalUserId, true);
    assert.equal("externalUserId" in results[0].identity, false);

    const identityId = results[0].identity.id;
    const conversations = await Promise.all(Array.from({ length: 12 }, () => repositories.conversationRepository.findOrCreateActiveConversation({
      customerId: customer.id,
      channelIdentityId: identityId,
    })));
    assert.equal(new Set(conversations.map(({ conversation }) => conversation.id)).size, 1);
    assert.equal(conversations.filter(({ created }) => created).length, 1);
    const closed = await repositories.conversationRepository.updateConversationStatus(conversations[0].conversation.id, "closed");
    assert.equal(closed.status, "closed");
    assert.equal(await repositories.conversationRepository.findActiveConversationByIdentity(identityId), undefined);
    assert.equal((await repositories.conversationRepository.findConversationById(closed.id)).status, "closed");
  });

  it("supports unlinked ownership and explicit linking without rewriting conversation history", async () => {
    const customer = await insertCustomer(database, customerInput("unlinked-link"));
    const externalUserId = `whatsapp-unlinked-${randomUUID()}`;
    const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
      customerId: null,
      channel: "whatsapp",
      externalUserId,
      channelMetadata: { source: "test", direct: true },
    });
    assert.equal(identityResult.identity.customerId, null);
    const conversationResult = await repositories.conversationRepository.findOrCreateActiveConversation({
      customerId: null,
      channelIdentityId: identityResult.identity.id,
    });
    assert.equal(conversationResult.conversation.customerId, null);
    const message = await repositories.messageRepository.createInboundMessageIdempotent({
      conversationId: conversationResult.conversation.id,
      channel: "whatsapp",
      contentType: "text",
      senderType: "customer",
      senderRole: "customer",
      senderChannelIdentityId: identityResult.identity.id,
      body: "unlinked fixture",
      sanitizedText: "unlinked fixture",
      externalMessageId: `unlinked-message-${randomUUID()}`,
    });
    assert.equal(message.message.conversationId, conversationResult.conversation.id);
    const linked = await repositories.channelIdentityRepository.associateChannelIdentityCustomer(identityResult.identity.id, customer.id);
    assert.equal(linked.customerId, customer.id);
    assert.equal((await repositories.conversationRepository.findConversationById(conversationResult.conversation.id)).customerId, null);
    await assert.rejects(
      repositories.channelIdentityRepository.createOrResolveChannelIdentity({
        customerId: randomUUID(),
        channel: "whatsapp",
        externalUserId,
      }),
      (error) => error.code === "repository_conflict",
    );
  });

  it("deduplicates inbound messages, protects projections, and keeps replies in one conversation", async () => {
    const customer = await insertCustomer(database, customerInput("message"));
    const { identity, conversation } = await createIdentityAndConversation(repositories, customer.id);
    const externalMessageId = `waha-message-${randomUUID()}`;
    const inputs = Array.from({ length: 10 }, () => ({
      id: randomUUID(),
      conversationId: conversation.id,
      channel: "whatsapp",
      direction: "inbound",
      contentType: "text",
      senderType: "customer",
      senderRole: "customer",
      senderChannelIdentityId: identity.id,
      body: "safe fixture question",
      sanitizedText: "safe fixture question",
      textProtected: "encrypted fixture question",
      metadata: { source: "test", fragment: false },
      externalMessageId,
    }));
    const messages = await Promise.all(inputs.map((input) => repositories.messageRepository.createInboundMessageIdempotent(input)));
    assert.equal(new Set(messages.map(({ message }) => message.id)).size, 1);
    assert.equal(messages.filter(({ created }) => created).length, 1);
    const message = messages[0].message;
    assert.equal(message.body, "safe fixture question");
    assert.equal(message.hasProtectedText, true);
    assert.equal("textProtected" in message, false);
    assert.equal((await repositories.messageRepository.listMessagesForConversation(conversation.id)).length, 1);

    const secondCustomer = await insertCustomer(database, customerInput("reply-boundary"));
    const second = await createIdentityAndConversation(repositories, secondCustomer.id);
    await assert.rejects(
      repositories.messageRepository.createMessage({
        conversationId: second.conversation.id,
        channel: "whatsapp",
        direction: "outbound",
        contentType: "text",
        senderType: "agent",
        body: "fixture reply",
        replyToMessageId: message.id,
      }),
      (error) => error.code === "repository_integrity_error",
    );
    const processing = await repositories.messageRepository.updateMessageDeliveryStatus(message.id, "processing");
    assert.equal(processing.status, "processing");
    const outbound = await repositories.messageRepository.createMessage({
      conversationId: conversation.id,
      channel: "whatsapp",
      direction: "outbound",
      contentType: "text",
      senderType: "agent",
      body: "safe fixture response",
      status: "queued",
    });
    const sent = await repositories.messageRepository.updateMessageDeliveryStatus(outbound.id, "sent", {
      externalMessageId: `connector-message-${randomUUID()}`,
    });
    assert.ok(sent.sentAt);
    const delivered = await repositories.messageRepository.updateMessageDeliveryStatus(sent.id, "delivered");
    assert.ok(delivered.deliveredAt);
    const failed = await repositories.messageRepository.updateMessageDeliveryStatus(message.id, "failed", { failureCode: "token=fixture-secret" });
    assert.equal(failed.status, "failed");
    assert.doesNotMatch(failed.failureCode, /fixture-secret/);
  });

  it("deduplicates inbound events and validates processing transitions", async () => {
    const customer = await insertCustomer(database, customerInput("event"));
    const { conversation } = await createIdentityAndConversation(repositories, customer.id);
    const externalEventId = `waha-event-${randomUUID()}`;
    const events = await Promise.all(Array.from({ length: 10 }, () => repositories.inboundEventRepository.createInboundEvent({
      channel: "whatsapp",
      externalEventId,
      payload: { event: "message", fixture: true, order: 1 },
      signatureValid: true,
    })));
    assert.equal(new Set(events.map(({ event }) => event.id)).size, 1);
    assert.equal(events.filter(({ created }) => created).length, 1);
    const eventId = events[0].event.id;
    const processing = await repositories.inboundEventRepository.updateInboundEventProcessingStatus(eventId, "processing");
    assert.equal(processing.processingStatus, "processing");
    const processed = await repositories.inboundEventRepository.updateInboundEventProcessingStatus(eventId, "processed", { messageId: null });
    assert.equal(processed.processingStatus, "processed");
    assert.ok(processed.processedAt);
    await assert.rejects(
      repositories.inboundEventRepository.updateInboundEventProcessingStatus(eventId, "pending"),
      (error) => error.code === "repository_conflict",
    );

    const failedEvent = await repositories.inboundEventRepository.createInboundEvent({
      channel: "whatsapp",
      externalEventId: `waha-failed-${randomUUID()}`,
      payload: { event: "failure", fixture: true },
    });
    await repositories.inboundEventRepository.updateInboundEventProcessingStatus(failedEvent.event.id, "processing");
    const failed = await repositories.inboundEventRepository.updateInboundEventProcessingStatus(failedEvent.event.id, "failed", { failureCode: "authorization=fixture-secret" });
    assert.equal(failed.processingStatus, "failed");
    assert.doesNotMatch(failed.failureCode, /fixture-secret/);
    assert.equal((await repositories.inboundEventRepository.listPendingInboundEvents()).some((event) => event.id === failedEvent.event.id), true);
    assert.equal((await repositories.conversationRepository.findConversationById(conversation.id)).id, conversation.id);
  });

  it("persists, claims, retries, and completes outbox work with idempotency", async () => {
    const customer = await insertCustomer(database, customerInput("outbox"));
    const { identity, conversation } = await createIdentityAndConversation(repositories, customer.id);
    const outbound = await repositories.messageRepository.createMessage({
      conversationId: conversation.id,
      channel: "whatsapp",
      direction: "outbound",
      contentType: "text",
      senderType: "agent",
      recipientChannelIdentityId: identity.id,
      body: "fixture outbound answer",
      sanitizedText: "fixture outbound answer",
    });
    const idempotencyKey = `fixture-outbox-${randomUUID()}`;
    const results = await Promise.all(Array.from({ length: 10 }, () => repositories.outboxRepository.createOutboxMessage({
      messageId: outbound.id,
      conversationId: conversation.id,
      channel: "whatsapp",
      recipientIdentityId: identity.id,
      content: { type: "text", text: "fixture outbound answer" },
      idempotencyKey,
    })));
    assert.equal(new Set(results.map(({ outbox }) => outbox.id)).size, 1);
    assert.equal(results.filter(({ created }) => created).length, 1);
    assert.equal((await repositories.outboxRepository.listAvailableOutbox()).length, 1);
    const firstClaim = await repositories.outboxRepository.claimAvailableOutbox({ limit: 1 });
    assert.equal(firstClaim.length, 1);
    assert.equal(firstClaim[0].status, "processing");
    assert.equal(firstClaim[0].attemptCount, 1);
    const retryAt = new Date(Date.now() + 60_000).toISOString();
    const failed = await repositories.outboxRepository.markOutboxFailed(firstClaim[0].id, "connector_timeout", {
      retryAt,
      leaseToken: firstClaim[0].leaseToken,
    });
    assert.equal(failed.status, "failed");
    const secondClaim = await repositories.outboxRepository.claimAvailableOutbox({ limit: 1, now: new Date(Date.now() + 120_000) });
    assert.equal(secondClaim[0].attemptCount, 2);
    await repositories.outboxRepository.markOutboxSubmissionStarted(secondClaim[0].id, secondClaim[0].leaseToken);
    const sent = await repositories.outboxRepository.markOutboxSent(
      secondClaim[0].id,
      `connector-message-${randomUUID()}`,
      { leaseToken: secondClaim[0].leaseToken },
    );
    assert.equal(sent.status, "sent");
    assert.equal((await repositories.messageRepository.findMessageById(outbound.id)).status, "sent");
    const delivered = await repositories.outboxRepository.markOutboxDelivered(sent.id);
    assert.equal(delivered.status, "delivered");
    assert.ok(delivered.sentAt);
    assert.ok(delivered.deliveredAt);
    await assert.rejects(
      repositories.outboxRepository.createOutboxMessage({
        conversationId: conversation.id,
        channel: "whatsapp",
        recipientIdentityId: identity.id,
        messageId: outbound.id,
        content: { token: "fixture-secret" },
        idempotencyKey: `fixture-secret-${randomUUID()}`,
      }),
      (error) => error.code === "repository_validation_error",
    );
  });

  it("rolls back channel identity, conversation, message, event, and outbox writes together", async () => {
    const customer = await insertCustomer(database, customerInput("rollback"));
    const identityId = randomUUID();
    const conversationId = randomUUID();
    const messageId = randomUUID();
    const eventId = randomUUID();
    const outboxId = randomUUID();
    await assert.rejects(
      withTransaction(database.pool, async (client) => {
        const scoped = createPostgresRepositories({ client });
        await scoped.channelIdentityRepository.createOrResolveChannelIdentity({ id: identityId, customerId: customer.id, channel: "telegram", externalUserId: `rollback-${randomUUID()}` });
        await scoped.conversationRepository.createConversation({ id: conversationId, customerId: customer.id, channelIdentityId: identityId });
        await scoped.messageRepository.createMessage({ id: messageId, conversationId, channel: "telegram", direction: "inbound", contentType: "text", senderType: "customer", body: "rollback fixture" });
        const canonicalMessageId = randomUUID();
        await scoped.messageRepository.createMessage({ id: canonicalMessageId, conversationId, channel: "telegram", direction: "outbound", contentType: "text", senderType: "agent", recipientChannelIdentityId: identityId, body: "rollback response" });
        await scoped.inboundEventRepository.createInboundEvent({ id: eventId, channel: "telegram", externalEventId: `rollback-event-${randomUUID()}`, payload: { rollback: true } });
        await scoped.outboxRepository.createOutboxMessage({ id: outboxId, messageId: canonicalMessageId, conversationId, channel: "telegram", recipientIdentityId: identityId, content: { type: "text", text: "rollback" }, idempotencyKey: `rollback-${randomUUID()}` });
        throw new Error("fixture rollback");
      }),
      /fixture rollback/,
    );
    const counts = await database.pool.query(
      `SELECT
         (SELECT COUNT(*) FROM channel_identities WHERE id = $1) AS identities,
         (SELECT COUNT(*) FROM conversations WHERE id = $2) AS conversations,
         (SELECT COUNT(*) FROM messages WHERE id = $3) AS messages,
         (SELECT COUNT(*) FROM inbound_events WHERE id = $4) AS events,
         (SELECT COUNT(*) FROM outbox_messages WHERE id = $5) AS outbox`,
      [identityId, conversationId, messageId, eventId, outboxId],
    );
    assert.deepEqual(Object.values(counts.rows[0]).map(Number), [0, 0, 0, 0, 0]);
  });

  it("fails closed for channel-neutral JSON operations", async () => {
    const json = createJsonRepositories({
      bookingStore: { addBookingMessage: async () => undefined, getBooking: async () => undefined, listBookings: async () => [] },
      idempotencyStore: {},
      settingsStore: {},
    });
    await assert.rejects(json.channelIdentityRepository.findChannelIdentityById(randomUUID()), (error) => error.code === "repository_unavailable");
    await assert.rejects(json.conversationRepository.findConversationById(randomUUID()), (error) => error.code === "repository_unavailable");
    await assert.rejects(json.inboundEventRepository.findInboundEventById(randomUUID()), (error) => error.code === "repository_unavailable");
    await assert.rejects(json.outboxRepository.findOutboxMessageById(randomUUID()), (error) => error.code === "repository_unavailable");
  });
});
