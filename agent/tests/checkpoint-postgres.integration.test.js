import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, after, before, test } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresRepositories } from "../../server/repositories/postgres/index.js";
import { createPostgresCheckpointer } from "../src/checkpoint/createCheckpointer.js";
import { createFoundationGraph } from "../src/graph/graph.js";
import { createCheckpointConfig } from "../src/graph/threadIdentity.js";
import { invokeFoundationGraph } from "../src/invoke.js";
import { createReadyForAgentBatchAdapter } from "../src/integration/readyForAgentBatch.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function checkpointSchema() {
  return `langgraph_checkpoint_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

async function readyConversation(repositories, label) {
  const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p5-t01-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p5-t01" },
  });
  const conversationResult = await repositories.conversationRepository.findOrCreateActiveConversation({
    customerId: null,
    channelIdentityId: identityResult.identity.id,
  });
  const createdAt = new Date("2026-08-05T10:00:00.000Z");
  const messageResult = await repositories.messageRepository.createInboundMessageIdempotent({
    id: randomUUID(),
    conversationId: conversationResult.conversation.id,
    channel: "whatsapp",
    direction: "inbound",
    contentType: "text",
    senderType: "customer",
    senderRole: "customer",
    senderChannelIdentityId: identityResult.identity.id,
    body: `synthetic ${label}`,
    sanitizedText: `synthetic ${label}`,
    externalMessageId: `p5-t01-${label}-${randomUUID()}`,
    createdAt,
    updatedAt: createdAt,
  });
  const owner = `p5-t01-owner-${label}-${randomUUID()}`;
  const claimed = await repositories.conversationProcessingRepository.claimOrCreateBatch({
    conversationId: conversationResult.conversation.id,
    messages: await repositories.conversationProcessingRepository.listUnbatchedMessages(conversationResult.conversation.id),
    cutoffAt: new Date("2026-08-05T10:00:01.000Z"),
    owner,
    leaseDurationMs: 2_000,
    now: createdAt,
  });
  const ready = await repositories.conversationProcessingRepository.completeBatch(claimed.batch.id, owner, { completedAt: createdAt });
  return {
    conversation: conversationResult.conversation,
    batch: ready,
    message: messageResult.message,
  };
}

describe("P5-T01 PostgreSQL LangGraph checkpoint integration", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let repositories;
  let checkpoint;
  let checkpointSchemaName;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
    checkpointSchemaName = checkpointSchema();
    checkpoint = createPostgresCheckpointer({
      pool: database.rawPool,
      schema: checkpointSchemaName,
    });
    await checkpoint.setup();
    await checkpoint.setup();
  });

  after(async () => {
    await checkpoint?.close();
    if (database && checkpointSchemaName) {
      await database.rawPool.query(`DROP SCHEMA IF EXISTS "${checkpointSchemaName}" CASCADE`);
    }
    await database?.cleanup();
  });

  test("persists, resumes, and isolates deterministic graph state without business writes", async () => {
    const first = await readyConversation(repositories, "first");
    const second = await readyConversation(repositories, "second");
    const batchBoundary = createReadyForAgentBatchAdapter({
      conversationRepository: repositories.conversationRepository,
      conversationProcessingRepository: repositories.conversationProcessingRepository,
    });
    const graph = createFoundationGraph({ batchBoundary, checkpointer: checkpoint.checkpointer });
    const firstResult = await invokeFoundationGraph({
      conversationId: first.conversation.id,
      processingBatchId: first.batch.id,
      graph,
    });
    const secondResult = await invokeFoundationGraph({
      conversationId: second.conversation.id,
      processingBatchId: second.batch.id,
      graph,
    });

    assert.equal(firstResult.ok, true);
    assert.equal(secondResult.ok, true);
    assert.equal(firstResult.inputStatus, "foundation_complete");
    assert.equal(secondResult.inputStatus, "foundation_complete");
    assert.notEqual(firstResult.threadId, secondResult.threadId);
    assert.equal(firstResult.inboundMessageIds.length, 1);
    assert.equal(secondResult.inboundMessageIds.length, 1);
    assert.match(firstResult.threadId, /^conv_/);
    assert.match(firstResult.inboundMessageIds[0], UUID_PATTERN);

    const firstState = await checkpoint.checkpointer.getTuple(createCheckpointConfig(first.conversation.id));
    const secondState = await checkpoint.checkpointer.getTuple(createCheckpointConfig(second.conversation.id));
    const missingState = await checkpoint.checkpointer.getTuple(createCheckpointConfig(randomUUID()));
    assert.equal(missingState, undefined);
    assert.equal(firstState.checkpoint.channel_values.inputStatus, "foundation_complete");
    assert.equal(secondState.checkpoint.channel_values.inputStatus, "foundation_complete");
    assert.equal(firstState.checkpoint.channel_values.conversationId, first.conversation.id);
    assert.equal(secondState.checkpoint.channel_values.conversationId, second.conversation.id);
    assert.notEqual(firstState.checkpoint.channel_values.conversationId, secondState.checkpoint.channel_values.conversationId);

    const restartedCheckpoint = createPostgresCheckpointer({ pool: database.rawPool, schema: checkpointSchemaName });
    await restartedCheckpoint.setup();
    const restartedGraph = createFoundationGraph({ batchBoundary, checkpointer: restartedCheckpoint.checkpointer });
    const resumedState = await restartedCheckpoint.checkpointer.getTuple(createCheckpointConfig(first.conversation.id));
    assert.equal(resumedState.checkpoint.channel_values.inputStatus, "foundation_complete");
    const resumedResult = await invokeFoundationGraph({
      conversationId: first.conversation.id,
      processingBatchId: first.batch.id,
      graph: restartedGraph,
    });
    assert.equal(resumedResult.ok, true);
    await restartedCheckpoint.close();

    const checkpointTables = await database.rawPool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name",
      [checkpointSchemaName],
    );
    assert.ok(checkpointTables.rows.some((row) => row.table_name === "checkpoints"));
    assert.ok(checkpointTables.rows.some((row) => row.table_name === "checkpoint_writes"));
    const namespaces = await database.rawPool.query(`SELECT DISTINCT checkpoint_ns FROM "${checkpointSchemaName}".checkpoints`);
    assert.deepEqual(namespaces.rows.map((row) => row.checkpoint_ns), ["ifixnow.foundation.v1"]);
    const business = await database.pool.query("SELECT (SELECT count(*) FROM outbox_messages)::integer AS outbox, (SELECT count(*) FROM bookings)::integer AS bookings");
    assert.deepEqual(business.rows[0], { outbox: 0, bookings: 0 });
    await database.pool.query("SELECT 1 FROM conversation_processing_batches WHERE id = $1 AND status = 'ready_for_agent'", [first.batch.id]);

  });
});
