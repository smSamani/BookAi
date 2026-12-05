import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it, test } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";

const availability = await probeTestDatabase();
const TARGET_KEY = Buffer.alloc(32, 6).toString("base64");
const protector = createRecipientTargetProtector({ key: TARGET_KEY, keyVersion: "v1" });
let targetCounter = 0;

if (isStrictPostgresTests() && !availability.available) {
  test("strict PostgreSQL mode requires a reachable safe test target", () => {
    throw new Error(`REQUIRE_POSTGRES_TESTS=true but the safe PostgreSQL target is unavailable (${availability.reason || "unknown"}).`);
  });
}

async function fixture(database, repositories, label) {
  const target = `1555123${String(++targetCounter).padStart(7, "0")}@c.us`;
  const customerId = randomUUID();
  const identityId = randomUUID();
  const conversationId = randomUUID();
  const messageId = randomUUID();
  await database.pool.query(
    "INSERT INTO customers (id, name, phone) VALUES ($1, $2, $3)",
    [customerId, `Delivery Safety ${label}`, `fixture-delivery-${label}-${randomUUID().slice(0, 8)}`],
  );
  const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    id: identityId,
    customerId,
    channel: "whatsapp",
    externalUserId: target,
    channelMetadata: { fixture: true },
  });
  const conversation = await repositories.conversationRepository.createConversation({
    id: conversationId,
    customerId,
    channelIdentityId: identityResult.identity.id,
  });
  const message = await repositories.messageRepository.createMessage({
    id: messageId,
    conversationId: conversation.id,
    channel: "whatsapp",
    direction: "outbound",
    contentType: "text",
    senderType: "agent",
    recipientChannelIdentityId: identityResult.identity.id,
    body: `delivery fixture ${label}`,
  });
  await repositories.channelIdentityRepository.updateProtectedRecipientTarget(
    identityResult.identity.id,
    protector.protect({ channel: "whatsapp", normalizedTarget: target, identityId: identityResult.identity.id }),
  );
  const created = await repositories.outboxRepository.createOutboxMessage({
    id: randomUUID(),
    messageId: message.id,
    conversationId: conversation.id,
    channel: "whatsapp",
    recipientIdentityId: identityResult.identity.id,
    content: { type: "text", text: `delivery fixture ${label}` },
    idempotencyKey: `delivery-safety-${label}-${randomUUID()}`,
  });
  return {
    identityId: identityResult.identity.id,
    conversationId: conversation.id,
    messageId: message.id,
    outboxId: created.outbox.id,
    target,
  };
}

describe("P4-T06A Outbox delivery-safety prerequisites", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}`,
}, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("persists only an encrypted direct recipient target and exposes it only in delivery context", async () => {
    const value = await fixture(database, repositories, "target");
    const raw = await database.pool.query(
      `SELECT recipient_target_ciphertext, recipient_target_key_version, recipient_target_algorithm,
              external_user_id_protected
       FROM channel_identities WHERE id = $1`,
      [value.identityId],
    );
    assert.equal(raw.rows.length, 1);
    assert.ok(raw.rows[0].recipient_target_ciphertext);
    assert.notEqual(raw.rows[0].recipient_target_ciphertext, value.target);
    assert.equal(raw.rows[0].external_user_id_protected, null);
    assert.doesNotMatch(JSON.stringify(raw.rows[0]), /@c\.us/);

    const context = await repositories.outboxRepository.findOutboxDeliveryContext(value.outboxId);
    assert.equal(context.message.id, value.messageId);
    assert.equal(context.message.direction, "outbound");
    assert.ok(context.recipientTarget);
    assert.equal(protector.reveal({ identityId: value.identityId, ...context.recipientTarget }), value.target);
  });

  it("rejects Outbox rows without a canonical outbound message", async () => {
    const value = await fixture(database, repositories, "canonical");
    const inbound = await repositories.messageRepository.createMessage({
      conversationId: value.conversationId,
      channel: "whatsapp",
      direction: "inbound",
      contentType: "text",
      senderType: "customer",
      senderChannelIdentityId: value.identityId,
      body: "inbound fixture",
    });
    await assert.rejects(
      repositories.outboxRepository.createOutboxMessage({
        messageId: inbound.id,
        conversationId: value.conversationId,
        channel: "whatsapp",
        recipientIdentityId: value.identityId,
        content: { type: "text", text: "invalid" },
        idempotencyKey: `delivery-safety-invalid-${randomUUID()}`,
      }),
      (error) => error.code === "repository_conflict",
    );
    await assert.rejects(
      database.pool.query(
        `INSERT INTO outbox_messages
          (id, message_id, conversation_id, channel, recipient_identity_id, content_json, idempotency_key)
         VALUES ($1, NULL, $2, 'whatsapp', $3, $4::jsonb, $5)`,
        [randomUUID(), value.conversationId, value.identityId, JSON.stringify({ type: "text", text: "invalid" }), `delivery-safety-null-${randomUUID()}`],
      ),
      /canonical message is missing|not-null constraint|null value/i,
    );
  });

  it("recovers stale pre-send leases but does not auto-retry post-submission uncertainty", async () => {
    const beforeSubmission = await fixture(database, repositories, "pre-send");
    const firstClaim = (await repositories.outboxRepository.claimOutboxMessage(beforeSubmission.outboxId, { leaseDurationMs: 1_000 }));
    assert.equal(firstClaim.status, "processing");
    assert.ok(firstClaim.leaseToken);
    const preRecoveryAt = new Date(new Date(firstClaim.leaseExpiresAt).getTime() + 1);
    const preRecovery = await repositories.outboxRepository.recoverExpiredOutboxLeases({ now: preRecoveryAt });
    assert.equal(preRecovery[0].recovery, "requeued_before_submission");
    assert.equal(preRecovery[0].status, "pending");
    assert.equal((await repositories.outboxRepository.listAvailableOutbox({ availableAt: preRecoveryAt })).some((entry) => entry.id === beforeSubmission.outboxId), true);

    const postSubmission = await fixture(database, repositories, "post-submission");
    const secondClaim = await repositories.outboxRepository.claimOutboxMessage(postSubmission.outboxId, { leaseDurationMs: 1_000 });
    await repositories.outboxRepository.markOutboxSubmissionStarted(secondClaim.id, secondClaim.leaseToken);
    const postRecoveryAt = new Date(new Date(secondClaim.leaseExpiresAt).getTime() + 1);
    const postRecovery = await repositories.outboxRepository.recoverExpiredOutboxLeases({ now: postRecoveryAt });
    assert.equal(postRecovery[0].recovery, "held_for_outcome_reconciliation");
    assert.equal(postRecovery[0].sendPhase, "outcome_unknown");
    assert.equal(
      (await repositories.outboxRepository.listAvailableOutbox({ availableAt: postRecoveryAt })).some((entry) => entry.id === postSubmission.outboxId),
      false,
    );
  });
});
