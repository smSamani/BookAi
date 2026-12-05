import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { adapterError } from "../integrations/whatsapp/errors.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createOutboundDeliveryService } from "../services/outboundDeliveryService.js";
import { createOutboxScanner } from "../services/outboxScanner.js";

const availability = await probeTestDatabase();
const KEY = Buffer.alloc(32, 13).toString("base64");
const protector = createRecipientTargetProtector({ key: KEY, keyVersion: "v1" });

function config(overrides = {}) {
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

async function seed(database, repositories, label) {
  const identityId = randomUUID();
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const outboxId = randomUUID();
  await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    id: identityId,
    customerId: null,
    channel: "whatsapp",
    externalUserId: `postgres-dispatcher-${label}-${randomUUID()}`,
    channelMetadata: { connector: "waha_webjs", sessionName: "default", fixture: true },
  });
  await repositories.conversationRepository.createConversation({ id: conversationId, customerId: null, channelIdentityId: identityId });
  const message = await repositories.messageRepository.createMessage({
    id: messageId,
    conversationId,
    channel: "whatsapp",
    direction: "outbound",
    contentType: "text",
    senderType: "agent",
    recipientChannelIdentityId: identityId,
    body: `PostgreSQL dispatcher ${label}`,
    status: "queued",
  });
  await repositories.channelIdentityRepository.updateProtectedRecipientTarget(
    identityId,
    protector.protect({ channel: "whatsapp", normalizedTarget: "15551234567@c.us", identityId }),
  );
  const outbox = await repositories.outboxRepository.createOutboxMessage({
    id: outboxId,
    messageId: message.id,
    conversationId,
    channel: "whatsapp",
    recipientIdentityId: identityId,
    content: { type: "text", text: `PostgreSQL dispatcher ${label}` },
    idempotencyKey: `postgres-dispatcher-${label}-${randomUUID()}`,
  });
  return { identityId, conversationId, messageId, outboxId: outbox.outbox.id };
}

describe("P4-T06 real PostgreSQL dispatcher integration", { skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let repositories;

  beforeEach(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  afterEach(async () => {
    if (database) await database.cleanup();
    database = undefined;
    repositories = undefined;
  });

  it("delivers through the canonical message and makes the duplicate Outbox job a no-op", async () => {
    const value = await seed(database, repositories, "success");
    let sends = 0;
    const service = createOutboundDeliveryService({
      outboxRepository: repositories.outboxRepository,
      recipientTargetProtector: protector,
      adapter: {
        config: { sessionName: "default" },
        async sendText(input) {
          sends += 1;
          assert.deepEqual(input, {
            sessionName: "default",
            recipientExternalId: "15551234567@c.us",
            text: "PostgreSQL dispatcher success",
          });
          return {
            provider: "waha",
            sessionName: "default",
            externalMessageId: "15551234567@c.us",
            externalChatId: "15551234567@c.us",
            acceptedAt: new Date().toISOString(),
            providerStatus: "accepted",
          };
        },
      },
      config: config(),
      leaseOwner: "postgres-fixture-worker",
    });
    assert.equal((await service.process(value.outboxId)).outcome, "sent");
    assert.equal((await service.process(value.outboxId)).outcome, "noop");
    assert.equal(sends, 1);
    const outbox = await repositories.outboxRepository.findOutboxMessageById(value.outboxId);
    const message = await repositories.messageRepository.findMessageById(value.messageId);
    assert.equal(outbox.status, "sent");
    assert.equal(outbox.sendPhase, "provider_accepted");
    assert.equal(outbox.externalMessageId, "15551234567@c.us");
    assert.equal(message.status, "sent");
    assert.equal(message.externalMessageId, "15551234567@c.us");
  });

  it("scans pending PostgreSQL records into an ID-only job and preserves the row on Redis failure", async () => {
    const value = await seed(database, repositories, "scan");
    const jobs = [];
    const scanner = createOutboxScanner({
      outboxRepository: repositories.outboxRepository,
      queueRuntime: {
        async addJob(name, jobName, data, options) {
          jobs.push({ name, jobName, data, options });
        },
      },
      config: config({ scanBatchSize: 1 }),
    });
    const scanned = await scanner.scanOnce();
    assert.equal(scanned.enqueued, 1);
    assert.deepEqual(jobs[0].data, { outboxId: value.outboxId });
    assert.equal(jobs[0].options.attempts, 1);
    assert.equal(JSON.stringify(jobs[0]).includes("PostgreSQL dispatcher scan"), false);
    assert.equal(JSON.stringify(jobs[0]).includes("15551234567@c.us"), false);

    const failingScanner = createOutboxScanner({
      outboxRepository: repositories.outboxRepository,
      queueRuntime: { async addJob() { throw Object.assign(new Error("Redis outage"), { code: "redis_unavailable" }); } },
      config: config(),
    });
    const failed = await failingScanner.scanOnce();
    assert.equal(failed.enqueueFailures, 1);
    assert.equal((await repositories.outboxRepository.findOutboxMessageById(value.outboxId)).status, "pending");
  });

  it("quarantines an ambiguous provider result in PostgreSQL", async () => {
    const value = await seed(database, repositories, "unknown");
    let sends = 0;
    const service = createOutboundDeliveryService({
      outboxRepository: repositories.outboxRepository,
      recipientTargetProtector: protector,
      adapter: {
        config: { sessionName: "default" },
        async sendText() {
          sends += 1;
          throw adapterError("unknown_outcome", "Synthetic timeout", { retryable: false });
        },
      },
      config: config(),
      leaseOwner: "postgres-fixture-worker",
    });
    assert.equal((await service.process(value.outboxId)).outcome, "outcome_unknown");
    assert.equal((await service.process(value.outboxId)).outcome, "noop");
    assert.equal(sends, 1);
    const outbox = await repositories.outboxRepository.findOutboxMessageById(value.outboxId);
    const message = await repositories.messageRepository.findMessageById(value.messageId);
    assert.equal(outbox.status, "failed");
    assert.equal(outbox.sendPhase, "outcome_unknown");
    assert.equal(message.status, "failed");
  });
});
