import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createCustomerResponseOutboxService } from "../services/customerResponseOutboxService.js";
import { CUSTOMER_LANGUAGE_POLICY_VERSION } from "../../shared/contracts/customerLanguage.js";

const availability = await probeTestDatabase();
const FIXED_TIME = "2026-08-06T10:00:00.000Z";
const VERSION_METADATA_CONFIG = Object.freeze({ releaseVersion: "test-fixture" });

function command({ conversationId, workflowId, responseRequestId = randomUUID(), text = "Safe fixture response" } = {}) {
  return {
    responseId: "33333333-3333-4333-8333-333333333333",
    responseRequestId,
    conversationId,
    idempotencyKey: "customer-response-v1:" + "a".repeat(64),
    channel: "whatsapp",
    content: { type: "text", text },
    provenance: {
      workflowType: "booking",
      workflowId,
      workflowVersion: 4,
      directive: "BOOKING_CREATED",
      templateKey: "booking.created",
      templateVersion: "v1",
      locale: "en",
      languagePolicyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
      responseFlowVersion: "customer-response-flow-v1",
    },
  };
}

describe("P5-T07 PostgreSQL customer response Outbox boundary", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}`,
}, () => {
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

  it("creates one canonical message and one Outbox row under concurrent replay", async () => {
    const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
      id: randomUUID(),
      customerId: null,
      channel: "whatsapp",
      externalUserId: `customer-response-fixture-${randomUUID()}`,
      channelMetadata: { fixture: true, connector: "synthetic" },
      createdAt: FIXED_TIME,
      lastSeenAt: FIXED_TIME,
    });
    const conversation = await repositories.conversationRepository.createConversation({
      id: randomUUID(),
      customerId: null,
      channelIdentityId: identityResult.identity.id,
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
    });
    const workflowId = randomUUID();
    const base = command({ conversationId: conversation.id, workflowId });
    const traces = [];
    const service = createCustomerResponseOutboxService({
      pool: database.pool,
      repositories,
      clock: () => FIXED_TIME,
      tracing: {
        traceRun(envelope) {
          traces.push(envelope);
          return Promise.resolve({ status: "accepted", reasonCode: "TRACE_QUEUED" });
        },
      },
      traceEnvironment: "test",
      versionMetadataConfig: VERSION_METADATA_CONFIG,
    });

    const results = await Promise.all([
      service.enqueue(base),
      service.enqueue({ ...base, responseRequestId: randomUUID() }),
      service.enqueue({ ...base, responseRequestId: randomUUID() }),
      service.enqueue({ ...base, responseRequestId: randomUUID() }),
    ]);

    assert.equal(new Set(results.map((result) => result.outboxMessageId)).size, 1);
    assert.equal(results.filter((result) => result.status === "queued").length, 1);
    assert.equal(results.filter((result) => result.status === "existing").length, 3);
    assert.equal(traces.length, 1);
    assert.equal(traces[0].schemaVersion, "langsmith-trace-envelope-v2");
    assert.equal(traces[0].traceId, traces[0].localRunId);
    assert.equal(traces[0].environment, "test");
    assert.deepEqual(traces[0].spans, []);
    assert.equal(traces[0].versionMetadata.releaseVersion, "test-fixture");
    assert.equal(traces[0].versionMetadata.prompt.usage, "not_used");
    assert.equal(traces[0].versionMetadata.model.usage, "not_used");
    assert.equal(traces[0].versionMetadata.responseTemplate.key, "booking.created");

    const outbox = await repositories.outboxRepository.findOutboxMessageById(results[0].outboxMessageId);
    const message = await repositories.messageRepository.findMessageById(outbox.messageId);
    assert.equal(outbox.status, "pending");
    assert.equal(outbox.conversationId, conversation.id);
    assert.deepEqual(outbox.content, { type: "text", text: "Safe fixture response" });
    assert.equal(message.status, "queued");
    assert.equal(message.recipientChannelIdentityId, identityResult.identity.id);
    assert.equal(message.metadata.source, "customer_response_flow");
    assert.equal(message.metadata.workflowId, workflowId);
    assert.equal(message.metadata.languagePolicyVersion, CUSTOMER_LANGUAGE_POLICY_VERSION);
    assert.equal("externalUserId" in message, false);
    assert.equal("recipient" in base, false);
    assert.equal("recipientIdentityId" in base, false);

    const counts = await database.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM messages WHERE conversation_id = $1 AND direction = 'outbound') AS outbound_messages,
         (SELECT COUNT(*)::int FROM outbox_messages WHERE conversation_id = $1) AS outbox_rows,
         (SELECT COUNT(*)::int FROM local_agent_runs WHERE conversation_id = $1) AS local_runs`,
      [conversation.id],
    );
    assert.deepEqual(counts.rows[0], { outbound_messages: 1, outbox_rows: 1, local_runs: 1 });

    await assert.rejects(
      service.enqueue(command({ conversationId: conversation.id, workflowId, text: "Different replay content" })),
      (error) => error.code === "repository_conflict",
    );
  });

  it("keeps the committed response when the post-commit trace provider rejects", async () => {
    const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
      id: randomUUID(),
      customerId: null,
      channel: "whatsapp",
      externalUserId: `customer-response-trace-failure-${randomUUID()}`,
      channelMetadata: { fixture: true, connector: "synthetic" },
      createdAt: FIXED_TIME,
      lastSeenAt: FIXED_TIME,
    });
    const conversation = await repositories.conversationRepository.createConversation({
      id: randomUUID(),
      customerId: null,
      channelIdentityId: identityResult.identity.id,
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
    });
    const service = createCustomerResponseOutboxService({
      pool: database.pool,
      repositories,
      clock: () => FIXED_TIME,
      tracing: {
        traceRun: async () => { throw new Error("synthetic provider failure"); },
      },
      traceEnvironment: "test",
      versionMetadataConfig: VERSION_METADATA_CONFIG,
    });

    const result = await service.enqueue(command({ conversationId: conversation.id, workflowId: randomUUID() }));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(result.status, "queued");
    const counts = await database.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM messages WHERE conversation_id = $1 AND direction = 'outbound') AS outbound_messages,
         (SELECT COUNT(*)::int FROM outbox_messages WHERE conversation_id = $1) AS outbox_rows,
         (SELECT COUNT(*)::int FROM local_agent_runs WHERE conversation_id = $1) AS local_runs`,
      [conversation.id],
    );
    assert.deepEqual(counts.rows[0], { outbound_messages: 1, outbox_rows: 1, local_runs: 1 });
  });
});
