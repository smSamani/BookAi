import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { createPostgresCheckpointer } from "../src/checkpoint/createCheckpointer.js";
import { resolveRepairGuidanceConfig } from "../src/guidance/config.js";
import { createRepairGuidanceFlow } from "../src/guidance/workflow.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresRepositories } from "../../server/repositories/postgres/index.js";
import { createKnowledgeService } from "../../server/services/knowledgeService.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const fixedNow = new Date("2026-08-06T10:00:00.000Z");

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
      arrivedAt: fixedNow.toISOString(),
      text,
      replyReference: null,
      metadata: { fixture: true },
    },
  });
}

async function insertStaff(pool, id, identity) {
  await pool.query(
    "INSERT INTO staff_users (id, login_identity, display_name) VALUES ($1, $2, $3)",
    [id, identity, identity],
  );
}

describe("P5-T06 PostgreSQL Knowledge Gateway and checkpoint integration", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let checkpoint;
  let checkpointSchemaName;
  let service;
  let adminId;

  before(async () => {
    database = await createIsolatedTestDatabase();
    const repositories = createPostgresRepositories({ pool: database.pool });
    service = createKnowledgeService({ pool: database.pool, repositories, now: () => fixedNow });
    adminId = randomUUID();
    await insertStaff(database.pool, adminId, "p5-t06-guidance-admin");
    const entry = await service.createEntry({
      knowledgeKey: "repair.guidance.screen-damage",
      category: "approved_guidance",
      contentType: "approved_guidance",
      locale: "en",
      content: { title: "Screen guidance", body: "Use approved information and request technician inspection when needed." },
      effectiveAt: "2026-08-01T00:00:00.000Z",
    }, { id: adminId, permissions: ["knowledge.create"] });
    await service.submitForReview(entry.versions[0].id, { id: adminId, permissions: ["knowledge.submit_review"] });
    await service.approveVersion(entry.versions[0].id, { id: adminId, permissions: ["knowledge.approve"] });
    await service.publishVersion(entry.versions[0].id, { id: adminId, permissions: ["knowledge.publish"] });

    checkpointSchemaName = checkpointSchema();
    checkpoint = createPostgresCheckpointer({ pool: database.rawPool, schema: checkpointSchemaName, namespace: "ifixnow.guidance.v1" });
    await checkpoint.setup();
  });

  after(async () => {
    await checkpoint?.close();
    if (database && checkpointSchemaName) await database.rawPool.query(`DROP SCHEMA IF EXISTS "${checkpointSchemaName}" CASCADE`);
    await database?.cleanup();
  });

  test("uses only the approved exact-key gateway, persists guidance state, and resumes without a second retrieval", async () => {
    const calls = [];
    const gateway = {
      async getApprovedGuidance(input) {
        calls.push(input);
        return service.getApprovedGuidance(input);
      },
    };
    const config = resolveRepairGuidanceConfig({ env: { REPAIR_GUIDANCE_ENABLED: "true" } });
    const firstFlow = createRepairGuidanceFlow({ knowledgeGateway: gateway, checkpointer: checkpoint.checkpointer, config, clock: () => fixedNow });
    const input = turn("33333333-3333-4333-8333-333333333333", "My phone screen is cracked");
    const ready = await firstFlow.start({ normalizedTurn: input, explicitRepairGuidanceInvocation: true });
    assert.equal(ready.state.status, "ready");
    assert.equal(ready.state.guidancePlan.sourceReferences[0].knowledgeKey, "repair.guidance.screen-damage");
    assert.equal(calls.length, 1);

    const restarted = createRepairGuidanceFlow({
      knowledgeGateway: gateway,
      checkpointer: checkpoint.checkpointer,
      config,
      clock: () => fixedNow,
    });
    const state = await restarted.getState({ conversationId });
    assert.equal(state.state.status, "ready");
    const replay = await restarted.resume({ normalizedTurn: input });
    assert.equal(replay.state.status, "ready");
    assert.equal(calls.length, 1);

    const namespaces = await database.rawPool.query(`SELECT DISTINCT checkpoint_ns FROM "${checkpointSchemaName}".checkpoints`);
    assert.deepEqual(namespaces.rows.map((row) => row.checkpoint_ns), ["ifixnow.guidance.v1"]);
    const business = await database.pool.query("SELECT (SELECT count(*) FROM bookings)::integer AS bookings, (SELECT count(*) FROM outbox_messages)::integer AS outbox");
    assert.deepEqual(business.rows[0], { bookings: 0, outbox: 0 });
  });
});
