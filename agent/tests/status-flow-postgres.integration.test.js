import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, after, before, test } from "node:test";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresCheckpointer } from "../src/checkpoint/createCheckpointer.js";
import { resolveStatusFlowConfig } from "../src/status/config.js";
import { createStatusConversationFlow } from "../src/status/workflow.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const reference = "ATA-20260806-ABC123";

function checkpointSchema() {
  return `langgraph_checkpoint_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function turn(id, text) {
  return normalizeInboundMessage({
    turnId: id,
    conversationId,
    processingBatchId,
    channel: "whatsapp",
    metadata: { fixture: true },
    part: {
      id: randomUUID(),
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: "2026-08-06T10:00:00.000Z",
      text,
      replyReference: null,
      metadata: { fixture: true },
    },
  });
}

function createGateway(calls) {
  return {
    enabled: true,
    async invoke(tool, input, context) {
      calls.push({ tool, input, context });
      return {
        ok: true,
        data: {
          found: true,
          publicStatus: "submitted",
          customerSafeMessageCode: "PUBLIC_STATUS_FOUND",
          lastUpdatedAt: "2026-08-06T10:00:00.000Z",
        },
      };
    },
  };
}

describe("P5-T05 PostgreSQL status checkpoint integration", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let checkpoint;
  let checkpointSchemaName;

  before(async () => {
    database = await createIsolatedTestDatabase();
    checkpointSchemaName = checkpointSchema();
    checkpoint = createPostgresCheckpointer({
      pool: database.rawPool,
      schema: checkpointSchemaName,
      namespace: "ifixnow.status.v1",
    });
    await checkpoint.setup();
    await checkpoint.setup();
  });

  after(async () => {
    await checkpoint?.close();
    if (database && checkpointSchemaName) await database.rawPool.query(`DROP SCHEMA IF EXISTS "${checkpointSchemaName}" CASCADE`);
    await database?.cleanup();
  });

  test("persists and resumes the status flow without business writes or a second lookup", async () => {
    const calls = [];
    const config = resolveStatusFlowConfig({ env: { STATUS_FLOW_ENABLED: "true" } });
    const first = createStatusConversationFlow({
      gateway: createGateway(calls),
      checkpointer: checkpoint.checkpointer,
      config,
      clock: () => new Date("2026-08-06T10:00:00.000Z"),
    });
    const completed = await first.start({
      normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `track ${reference}`),
      intentClassification: {
        intent: "status",
        confidence: 1,
        source: "rule",
        requiresClarification: false,
        reasonCodes: ["EXPLICIT_STATUS_REQUEST"],
        classifierVersion: "intent-classifier-v1",
        policyVersion: "intent-policy-v1",
      },
    });
    assert.equal(completed.state.status, "completed");
    assert.equal(calls.length, 1);

    const restarted = createStatusConversationFlow({
      gateway: createGateway(calls),
      checkpointer: checkpoint.checkpointer,
      config,
      clock: () => new Date("2026-08-06T10:00:00.000Z"),
    });
    const state = await restarted.getState({ conversationId });
    assert.equal(state.state.status, "completed");
    const replay = await restarted.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "please check again") });
    assert.equal(replay.state.status, "completed");
    assert.equal(calls.length, 1);

    const namespaces = await database.rawPool.query(`SELECT DISTINCT checkpoint_ns FROM "${checkpointSchemaName}".checkpoints`);
    assert.deepEqual(namespaces.rows.map((row) => row.checkpoint_ns), ["ifixnow.status.v1"]);
    const business = await database.pool.query("SELECT (SELECT count(*) FROM bookings)::integer AS bookings, (SELECT count(*) FROM outbox_messages)::integer AS outbox");
    assert.deepEqual(business.rows[0], { bookings: 0, outbox: 0 });
  });
});
