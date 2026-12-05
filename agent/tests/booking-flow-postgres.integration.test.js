import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, after, before, test } from "node:test";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { createPostgresCheckpointer } from "../src/checkpoint/createCheckpointer.js";
import { resolveBookingFlowConfig } from "../src/booking/config.js";
import { createBookingConversationFlow } from "../src/booking/workflow.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const conversationId = "11111111-1111-4111-8111-111111111111";
const processingBatchId = "22222222-2222-4222-8222-222222222222";
const fixturePhone = "+900000000000";

const bookingResult = {
  bookingId: "55555555-5555-4555-8555-555555555555",
  reference: "ATA-20260806-ABC123",
  status: "submitted",
  estimate: { currency: "TRY", minPrice: 1_000, maxPrice: 1_500, timeEstimate: "1 hour" },
  createdAt: "2026-08-06T10:00:00.000Z",
};

const intent = {
  intent: "booking",
  confidence: 1,
  source: "rule",
  requiresClarification: false,
  reasonCodes: ["EXPLICIT_BOOKING_REQUEST"],
  classifierVersion: "intent-classifier-v1",
  policyVersion: "intent-policy-v1",
};

function turn(id, text) {
  return normalizeInboundMessage({
    turnId: id,
    conversationId,
    processingBatchId,
    channel: "whatsapp",
    metadata: { fixture: true },
    part: {
      id,
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: "2026-08-06T10:00:00.000Z",
      type: "text",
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
      if (tool === "search_device") return { ok: true, data: { total: 1, items: [{ deviceId: "iphone-15", displayName: "Apple iPhone 15", brand: "Apple", deviceType: "smartphone", supported: true }] } };
      if (tool === "list_issues") return { ok: true, data: { items: [{ issueId: "screen", displayName: "Screen repair", description: "Display damage", customerSelectable: true }] } };
      if (tool === "calculate_estimate") return { ok: true, data: { estimate: { currency: "TRY", minPrice: 1_000, maxPrice: 1_500, timeEstimate: "1 hour", issues: [{ id: "screen", name: "Screen repair", description: "Display damage" }], warnings: [], assumptions: [] } } };
      if (tool === "validate_service_area") return { ok: true, data: { eligible: true, serviceMode: input.serviceMode, reasonCode: "ELIGIBLE", coverageAreaLabel: "Istanbul" } };
      if (tool === "create_booking") return { ok: true, data: bookingResult };
      throw new Error(`Unexpected tool ${tool}`);
    },
  };
}

function checkpointSchema() {
  return `langgraph_checkpoint_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

describe("P5-T04 PostgreSQL booking checkpoint integration", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let checkpoint;
  let checkpointSchemaName;

  before(async () => {
    database = await createIsolatedTestDatabase();
    checkpointSchemaName = checkpointSchema();
    checkpoint = createPostgresCheckpointer({
      pool: database.rawPool,
      schema: checkpointSchemaName,
      namespace: "ifixnow.booking.v1",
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

  test("persists the booking subgraph in its namespace and resumes without a duplicate create", async () => {
    const calls = [];
    const config = resolveBookingFlowConfig({ env: { BOOKING_FLOW_ENABLED: "true" } });
    const first = createBookingConversationFlow({
      gateway: createGateway(calls),
      checkpointer: checkpoint.checkpointer,
      config,
      clock: () => new Date("2026-08-06T10:00:00.000Z"),
    });
    const review = await first.start({ normalizedTurn: turn("33333333-3333-4333-8333-333333333333", `I need an iPhone 15 screen repair for pickup in 34000. My name is Fixture Customer and my phone is ${fixturePhone}`), intentClassification: intent });
    assert.equal(review.state.status, "awaiting_confirmation");

    const completed = await first.resume({ normalizedTurn: turn("44444444-4444-4444-8444-444444444444", "yes please") });
    assert.equal(completed.state.status, "completed");
    assert.equal(calls.filter((call) => call.tool === "create_booking").length, 1);

    const restarted = createBookingConversationFlow({
      gateway: createGateway(calls),
      checkpointer: checkpoint.checkpointer,
      config,
      clock: () => new Date("2026-08-06T10:00:00.000Z"),
    });
    const replay = await restarted.start({ normalizedTurn: turn("66666666-6666-4666-8666-666666666666", "please start again"), intentClassification: intent });
    assert.equal(replay.state.nextAction, "BOOKING_ALREADY_CREATED");
    assert.equal(calls.filter((call) => call.tool === "create_booking").length, 1);

    const namespaces = await database.rawPool.query(`SELECT DISTINCT checkpoint_ns FROM "${checkpointSchemaName}".checkpoints`);
    assert.deepEqual(namespaces.rows.map((row) => row.checkpoint_ns), ["ifixnow.booking.v1"]);
    const business = await database.pool.query("SELECT (SELECT count(*) FROM bookings)::integer AS bookings, (SELECT count(*) FROM outbox_messages)::integer AS outbox");
    assert.deepEqual(business.rows[0], { bookings: 0, outbox: 0 });
  });
});
