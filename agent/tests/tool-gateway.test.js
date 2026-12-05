import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getAgentConfig } from "../src/config/index.js";
import { resolveToolGatewayConfig } from "../src/tools/config.js";
import { createCustomerSafeCoreApiClient } from "../src/tools/coreApiClient.js";
import { createAgentToolGateway } from "../src/tools/gateway.js";
import { AGENT_TOOL_REGISTRY } from "../src/tools/registry.js";

const serviceIdentityId = "11111111-1111-4111-8111-111111111111";
const conversationId = "22222222-2222-4222-8222-222222222222";
const normalizedTurnId = "33333333-3333-4333-8333-333333333333";
const requestId = "44444444-4444-4444-8444-444444444444";
const serviceToken = `ifix_agent_${"a".repeat(43)}`;

const estimate = {
  currency: "TRY",
  minPrice: 1_000,
  maxPrice: 1_500,
  timeEstimate: "1 Hour",
  issues: [{ id: "screen", name: "Screen repair", description: "Display damage" }],
  warnings: [],
  assumptions: ["Final pricing is confirmed after physical inspection."],
};

const fixtureResults = {
  search_device: {
    total: 1,
    items: [{ deviceId: "iphone-15", displayName: "Apple iPhone 15", brand: "Apple", deviceType: "smartphone", supported: true }],
  },
  list_issues: {
    items: [{ issueId: "screen", displayName: "Screen repair", description: "Display damage", customerSelectable: true }],
  },
  calculate_estimate: { estimate },
  validate_service_area: { eligible: true, serviceMode: "dropoff", reasonCode: "ELIGIBLE", coverageAreaLabel: "Istanbul" },
  create_booking: {
    bookingId: "55555555-5555-4555-8555-555555555555",
    reference: "ATA-20260806-ABC123",
    status: "submitted",
    estimate: { currency: "TRY", minPrice: 1_000, maxPrice: 1_500, timeEstimate: "1 Hour" },
    createdAt: "2026-08-06T10:00:00.000Z",
  },
  get_public_status: { found: true, publicStatus: "submitted", customerSafeMessageCode: "PUBLIC_STATUS_FOUND", lastUpdatedAt: "2026-08-06T10:00:00.000Z" },
};

function enabledConfig(overrides = {}) {
  return resolveToolGatewayConfig({
    env: {
      NODE_ENV: "test",
      AGENT_TOOL_GATEWAY_ENABLED: "true",
      CORE_API_BASE_URL: "http://127.0.0.1:8787",
      AGENT_SERVICE_IDENTITY_ID: serviceIdentityId,
      AGENT_SERVICE_TOKEN: serviceToken,
      ...overrides,
    },
  });
}

function context(overrides = {}) {
  return {
    conversationId,
    normalizedTurnId,
    requestId,
    ...overrides,
  };
}

function fakeClient(calls = []) {
  const methods = {};
  for (const [tool, data] of Object.entries(fixtureResults)) {
    const method = tool === "get_public_status" ? "getPublicStatus" : tool.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    methods[method] = async (input, invocationContext, idempotencyKey) => {
      calls.push({ method, input, invocationContext, idempotencyKey });
      return { data, retryCount: 0, idempotencyOutcome: method === "createBooking" ? "created" : "not_applicable" };
    };
  }
  return methods;
}

function jsonResponse(body, status = 200, headers = {}) {
  const bytes = Buffer.from(JSON.stringify(body), "utf8");
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-length": String(bytes.byteLength), ...headers }),
    arrayBuffer: async () => bytes,
  };
}

describe("P5-T02 Tool Gateway registry and policy", () => {
  test("registers exactly the approved customer-safe tools and no generic access", () => {
    assert.deepEqual(Object.keys(AGENT_TOOL_REGISTRY), [
      "search_device",
      "list_issues",
      "calculate_estimate",
      "validate_service_area",
      "create_booking",
      "get_public_status",
    ]);
    assert.equal("callApi" in AGENT_TOOL_REGISTRY, false);
    assert.equal("database" in AGENT_TOOL_REGISTRY, false);
    assert.equal("staff" in AGENT_TOOL_REGISTRY, false);
    assert.equal(Object.isFrozen(AGENT_TOOL_REGISTRY), true);
    for (const definition of Object.values(AGENT_TOOL_REGISTRY)) {
      assert.ok(definition.requiredScope);
      assert.ok(definition.requestSchema);
      assert.ok(definition.resultSchema);
      assert.equal(typeof definition.readOnly, "boolean");
      assert.ok(definition.timeoutClass);
      assert.ok(definition.retryClass);
    }
    assert.equal(AGENT_TOOL_REGISTRY.create_booking.requiresConfirmation, true);
    assert.equal(AGENT_TOOL_REGISTRY.create_booking.requiresIdempotency, true);
  });

  test("is disabled by default and does not require gateway secrets", () => {
    const config = getAgentConfig({ env: {} });
    assert.equal(config.toolGateway.enabled, false);
    assert.equal(config.toolGateway.serviceToken, "");
    assert.throws(() => resolveToolGatewayConfig({ env: { AGENT_TOOL_GATEWAY_ENABLED: "true" } }), { code: "TOOL_CONFIG_INVALID" });
    assert.throws(() => resolveToolGatewayConfig({ env: {
      AGENT_TOOL_GATEWAY_ENABLED: "true",
      CORE_API_BASE_URL: "http://gateway.example",
      AGENT_SERVICE_IDENTITY_ID: serviceIdentityId,
      AGENT_SERVICE_TOKEN: serviceToken,
    } }), { code: "TOOL_CONFIG_INVALID" });
    assert.throws(() => resolveToolGatewayConfig({ env: {
      AGENT_TOOL_GATEWAY_ENABLED: "true",
      CORE_API_BASE_URL: "https://gateway.example/api?token=bad",
      AGENT_SERVICE_IDENTITY_ID: serviceIdentityId,
      AGENT_SERVICE_TOKEN: serviceToken,
    } }), { code: "TOOL_CONFIG_INVALID" });
  });

  test("injects the configured service identity and rejects caller-controlled identity", async () => {
    const calls = [];
    const gateway = createAgentToolGateway({ config: enabledConfig(), client: fakeClient(calls) });
    const result = await gateway.invoke("search_device", { query: "iPhone" }, context());
    assert.equal(result.ok, true);
    assert.equal(calls[0].invocationContext.serviceIdentityId, serviceIdentityId);
    assert.equal(calls[0].invocationContext.conversationId, conversationId);
    assert.equal(calls[0].invocationContext.requestId, requestId);
    const rejected = await gateway.invoke("search_device", { query: "iPhone" }, context({ serviceIdentityId: "66666666-6666-4666-8666-666666666666" }));
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error.code, "TOOL_CONTEXT_INVALID");
    await gateway.close();
  });

  test("validates strict tool input, rejects unknown tools, and keeps errors sanitized", async () => {
    const calls = [];
    const gateway = createAgentToolGateway({ config: enabledConfig(), client: fakeClient(calls) });
    const invalid = await gateway.invoke("search_device", { query: "iPhone", role: "admin" }, context());
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error.code, "TOOL_INPUT_INVALID");
    assert.equal(calls.length, 0);
    const unknown = await gateway.invoke("call_any_url", { path: "/api/staff" }, context());
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, "TOOL_NOT_ALLOWED");
    assert.equal(calls.length, 0);
    await gateway.close();
  });

  test("rejects prototype-pollution and malformed-context inputs without throwing", async () => {
    const calls = [];
    const gateway = createAgentToolGateway({ config: enabledConfig(), client: fakeClient(calls) });
    const polluted = JSON.parse('{"query":"iPhone","__proto__":{"polluted":true}}');
    const invalidInput = await gateway.invoke("search_device", polluted, context());
    assert.equal(invalidInput.ok, false);
    assert.equal(invalidInput.error.code, "TOOL_INPUT_INVALID");
    assert.equal(Object.prototype.polluted, undefined);

    const invalidContext = await gateway.invoke("search_device", { query: "iPhone" }, context({ requestId: "not-a-uuid" }));
    assert.equal(invalidContext.ok, false);
    assert.equal(invalidContext.error.code, "TOOL_CONTEXT_INVALID");
    assert.match(invalidContext.requestId, /^[0-9a-f-]{36}$/);
    assert.equal(calls.length, 0);

    const unknown = await gateway.invoke("call_any_url", {}, { requestId: "not-a-uuid" });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, "TOOL_NOT_ALLOWED");
    assert.match(unknown.requestId, /^[0-9a-f-]{36}$/);
    await gateway.close();
  });

  test("requires trusted confirmation and uses a stable idempotency key for booking", async () => {
    const calls = [];
    const gateway = createAgentToolGateway({ config: enabledConfig(), client: fakeClient(calls) });
    const bookingInput = {
      customer: { name: "Fixture Customer", phone: "+900000000000", email: "fixture@example.test" },
      deviceId: "iphone-15",
      issueIds: ["screen"],
      serviceMethod: "dropoff",
    };
    const unconfirmed = await gateway.invoke("create_booking", bookingInput, context());
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.error.code, "BOOKING_CONFIRMATION_REQUIRED");
    assert.equal(calls.length, 0);

    const first = await gateway.invoke("create_booking", bookingInput, context({ confirmedOperation: true }));
    const second = await gateway.invoke("create_booking", bookingInput, context({ confirmedOperation: true, requestId: "77777777-7777-4777-8777-777777777777" }));
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(calls.length, 2);
    assert.match(calls[0].idempotencyKey, /^agent-booking-[0-9a-f]{64}$/);
    assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey);
    assert.equal(JSON.stringify(first).includes("+900000000000"), false);
    await gateway.close();
  });

  test("audit metadata excludes request bodies and customer data", async () => {
    const logs = [];
    const gateway = createAgentToolGateway({
      config: enabledConfig(),
      client: fakeClient(),
      logger: { info(event, metadata) { logs.push({ event, metadata }); } },
    });
    await gateway.invoke("search_device", { query: "iPhone" }, context());
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes("iPhone"), false);
    assert.equal(serialized.includes("+900000000000"), false);
    assert.equal(serialized.includes(serviceToken), false);
    assert.equal(serialized.includes("Authorization"), false);
    assert.equal(logs[0].metadata.tool, "search_device");
    assert.equal(logs[0].metadata.status, "success");
    await gateway.close();
  });
});

describe("P5-T02 customer-safe Core API client", () => {
  test("uses only fixed routes, injects auth internally, validates response, and retries reads once", async () => {
    const calls = [];
    let attempt = 0;
    const client = createCustomerSafeCoreApiClient({
      config: enabledConfig({ AGENT_TOOL_READ_RETRY_COUNT: "1" }),
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        attempt += 1;
        return attempt === 1 ? jsonResponse({ error: { code: "temporary" } }, 503) : jsonResponse(fixtureResults.search_device);
      },
    });
    const result = await client.searchDevice({ query: "iPhone" }, {
      invocationId: requestId,
      conversationId,
      requestId,
      serviceIdentityId,
    });
    assert.deepEqual(result.data, fixtureResults.search_device);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "http://127.0.0.1:8787/api/internal/agent-tools/search-device");
    assert.equal(calls[0].options.method, "POST");
    assert.equal(calls[0].options.redirect, "error");
    assert.equal(calls[0].options.headers.Authorization, `Bearer ${serviceToken}`);
    assert.equal("callApi" in client, false);
    assert.equal("request" in client, false);
    assert.equal(JSON.stringify(calls[0].options.body).includes(serviceToken), false);
  });

  test("does not automatically retry booking writes and rejects invalid responses", async () => {
    let calls = 0;
    const client = createCustomerSafeCoreApiClient({
      config: enabledConfig(),
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ error: { code: "temporary" } }, 503);
      },
    });
    await assert.rejects(
      client.createBooking({ deviceId: "iphone-15" }, { invocationId: requestId, conversationId, requestId, serviceIdentityId }, "agent-booking-fixture"),
      (error) => error.code === "TEMPORARY" && error.retryCount === 0,
    );
    assert.equal(calls, 1);

    const invalidClient = createCustomerSafeCoreApiClient({
      config: enabledConfig(),
      fetchImpl: async () => jsonResponse({ unexpected: true }),
    });
    await assert.rejects(
      invalidClient.searchDevice({ query: "iPhone" }, { invocationId: requestId, conversationId, requestId, serviceIdentityId }),
      { code: "TOOL_CORE_API_RESPONSE_INVALID" },
    );
  });
});
