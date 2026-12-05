import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createServer } from "../../server/app.js";
import { createRuntime } from "../../server/createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../../server/db/testDatabase.js";
import { resolveToolGatewayConfig } from "../src/tools/config.js";
import { createAgentToolGateway } from "../src/tools/gateway.js";

const availability = await probeTestDatabase();
const integrationEnabled = availability.available;
const TEST_TIMEOUT_MS = 15_000;

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
    CORS_ORIGIN: "*",
    QUEUE_ENABLED: "false",
  };
}

function gatewayConfig(baseUrl, serviceIdentityId, token) {
  return resolveToolGatewayConfig({
    env: {
      NODE_ENV: "test",
      AGENT_TOOL_GATEWAY_ENABLED: "true",
      CORE_API_BASE_URL: baseUrl,
      AGENT_SERVICE_IDENTITY_ID: serviceIdentityId,
      AGENT_SERVICE_TOKEN: token,
    },
  });
}

function context(conversationId, overrides = {}) {
  return {
    conversationId,
    normalizedTurnId: "11111111-1111-4111-8111-111111111111",
    ...overrides,
  };
}

async function request(baseUrl, path, token, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const body = response.status === 204 ? {} : await response.json();
  return { response, body };
}

describe("P5-T02 Core API customer-safe tool integration", {
  skip: integrationEnabled ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let runtime;
  let server;
  let baseUrl;
  let gateway;
  let token;
  let identity;
  let device;
  let issue;

  before(async () => {
    database = await createIsolatedTestDatabase({ env: environment() });
    runtime = await createRuntime({ env: environment(), pool: database.pool, ownPool: false });
    identity = await runtime.services.serviceAuth.createIdentity({
      name: `agent-tool-${Date.now()}`,
      description: "Synthetic P5-T02 gateway integration identity",
      scopeIds: ["catalog.read", "repair_issue.read", "estimate.create", "booking.create", "booking.status.read"],
    });
    const credential = await runtime.services.serviceAuth.createCredential({
      serviceIdentityId: identity.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    token = credential.token;
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const config = gatewayConfig(baseUrl, identity.id, token);
    gateway = createAgentToolGateway({ config });
  }, { timeout: TEST_TIMEOUT_MS });

  after(async () => {
    await gateway?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await runtime?.close();
    await database?.cleanup();
  }, { timeout: TEST_TIMEOUT_MS });

  test("uses authoritative catalog, issue, estimate, and service-area services", async () => {
    const conversationId = "22222222-2222-4222-8222-222222222222";
    const searched = await gateway.invoke("search_device", { query: "iPhone", limit: 5 }, context(conversationId));
    assert.equal(searched.ok, true);
    assert.ok(searched.data.items.length > 0);
    device = searched.data.items[0];
    assert.equal(device.supported, true);
    assert.equal("price" in device, false);
    assert.equal("staffNotes" in device, false);

    const issues = await gateway.invoke("list_issues", { deviceId: device.deviceId }, context(conversationId));
    assert.equal(issues.ok, true);
    assert.ok(issues.data.items.length > 0);
    issue = issues.data.items[0];
    assert.equal("basePriceTry" in issue, false);
    assert.equal("translations" in issue, false);

    const estimate = await gateway.invoke("calculate_estimate", {
      deviceId: device.deviceId,
      issueIds: [issue.issueId],
      serviceMode: "dropoff",
    }, context(conversationId));
    assert.equal(estimate.ok, true);
    assert.equal(estimate.data.estimate.currency, "TRY");
    assert.equal("margin" in estimate.data.estimate, false);
    assert.equal("supplierCost" in estimate.data.estimate, false);

    const area = await gateway.invoke("validate_service_area", {
      postcode: "34000",
      serviceMode: "dropoff",
    }, context(conversationId));
    assert.equal(area.ok, true);
    assert.equal(area.data.eligible, true);
    assert.equal("hubCode" in area.data, false);
  });

  test("requires trusted confirmation and creates one idempotent Core API booking", async () => {
    const conversationId = "33333333-3333-4333-8333-333333333333";
    const input = {
      customer: { name: "P5-T02 Fixture", phone: "+900000000000", email: "p5-t02@example.test" },
      deviceId: device.deviceId,
      issueIds: [issue.issueId],
      serviceMethod: "dropoff",
      description: "Synthetic integration fixture",
    };
    const unconfirmed = await gateway.invoke("create_booking", input, context(conversationId));
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.error.code, "BOOKING_CONFIRMATION_REQUIRED");

    const first = await gateway.invoke("create_booking", input, context(conversationId, { confirmedOperation: true }));
    const replay = await gateway.invoke("create_booking", input, context(conversationId, {
      confirmedOperation: true,
      requestId: "44444444-4444-4444-8444-444444444444",
    }));
    assert.equal(first.ok, true);
    assert.equal(replay.ok, true);
    assert.equal(first.data.reference, replay.data.reference);
    assert.equal(replay.data.bookingId, first.data.bookingId);

    const counts = await database.pool.query(`
      SELECT
        (SELECT count(*)::integer FROM bookings) AS bookings,
        (SELECT count(*)::integer FROM booking_idempotency_records) AS idempotency,
        (SELECT count(*)::integer FROM outbox_messages) AS outbox,
        (SELECT count(*)::integer FROM messages) AS messages
    `);
    assert.deepEqual(counts.rows[0], { bookings: 1, idempotency: 1, outbox: 0, messages: 0 });
    return { reference: first.data.reference, input, conversationId };
  });

  test("rejects conflicting idempotency payload and exposes only public status", async () => {
    const conversationId = "33333333-3333-4333-8333-333333333333";
    const input = {
      customer: { name: "P5-T02 Fixture", phone: "+900000000000", email: "p5-t02@example.test" },
      deviceId: device.deviceId,
      issueIds: [issue.issueId],
      serviceMethod: "dropoff",
    };
    const created = await gateway.invoke("create_booking", input, context(conversationId, {
      confirmedOperation: true,
      idempotencyKey: "agent-conflict-fixture",
    }));
    assert.equal(created.ok, true);
    const conflict = await gateway.invoke("create_booking", { ...input, description: "different" }, context(conversationId, {
      confirmedOperation: true,
      idempotencyKey: "agent-conflict-fixture",
      requestId: "55555555-5555-4555-8555-555555555555",
    }));
    assert.equal(conflict.ok, false);
    assert.equal(conflict.error.code, "IDEMPOTENCY_KEY_CONFLICT");

    const status = await gateway.invoke("get_public_status", { reference: created.data.reference }, context(conversationId));
    assert.equal(status.ok, true);
    assert.equal(status.data.found, true);
    assert.equal(status.data.publicStatus, "submitted");
    assert.equal("customer" in status.data, false);
    assert.equal("address" in status.data, false);
    assert.equal("messages" in status.data, false);
  });

  test("fails closed for insufficient scope and does not expose staff operations", async () => {
    const limitedIdentity = await runtime.services.serviceAuth.createIdentity({
      name: `agent-limited-${Date.now()}`,
      description: "Synthetic limited scope",
      scopeIds: ["catalog.read"],
    });
    const limitedCredential = await runtime.services.serviceAuth.createCredential({
      serviceIdentityId: limitedIdentity.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const denied = await request(baseUrl, "/api/internal/agent-tools/list-issues", limitedCredential.token, {
      method: "POST",
      body: JSON.stringify({ deviceType: "smartphone" }),
    });
    assert.equal(denied.response.status, 403);
    assert.equal(denied.body.error.code, "service_scope_denied");

    const staff = await request(baseUrl, "/api/admin/overview", token, { method: "GET" });
    assert.equal(staff.response.status, 401);
    assert.equal(staff.body.error.code, "authentication_required");
  });

  test("does not call the Agent gateway in JSON mode or create messaging side effects", async () => {
    const jsonRuntime = await import("../../server/createRuntime.js").then(({ createJsonRuntime }) => createJsonRuntime({ env: { NODE_ENV: "test", PERSISTENCE_DRIVER: "json", CORS_ORIGIN: "*" } }));
    const jsonServer = createServer({ runtime: jsonRuntime });
    await new Promise((resolve) => jsonServer.listen(0, "127.0.0.1", resolve));
    const jsonBase = `http://127.0.0.1:${jsonServer.address().port}`;
    const result = await request(jsonBase, "/api/internal/agent-tools/search-device", "ifix_agent_fixture", {
      method: "POST",
      body: JSON.stringify({ query: "iPhone" }),
    });
    assert.equal(result.response.status, 503);
    assert.equal(result.body.error.code, "service_authentication_unavailable");
    await new Promise((resolve) => jsonServer.close(resolve));
    await jsonRuntime.close();
  });
});
