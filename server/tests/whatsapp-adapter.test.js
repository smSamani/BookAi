import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WAHA_PROVIDER_VERSION,
  WhatsAppConfigurationError,
  resolveWhatsAppAdapterConfig,
} from "../config/whatsapp.js";
import {
  createWhatsAppAdapter,
  normalizedInboundMessageSchema,
} from "../integrations/whatsapp/index.js";

const FIXTURE_KEY = "fixture-waha-key-never-use-outside-tests";
const FIXTURE_BASE_URL = "http://127.0.0.1:3000";

function testEnv(overrides = {}) {
  return {
    NODE_ENV: "test",
    WHATSAPP_ADAPTER_ENABLED: "true",
    WAHA_BASE_URL: FIXTURE_BASE_URL,
    WAHA_API_KEY: FIXTURE_KEY,
    WAHA_SESSION_NAME: "default",
    WAHA_PROVIDER_VERSION: "2026.7.2",
    WAHA_ALLOW_LOCAL_HTTP: "true",
    WAHA_HEALTH_RETRY_COUNT: "1",
    WAHA_HEALTH_RETRY_DELAY_MS: "0",
    ...overrides,
  };
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function createFetchDouble(sequence) {
  const calls = [];
  let index = 0;
  const fetchImpl = async (url, options) => {
    calls.push({ url: new URL(url), options });
    const next = sequence[Math.min(index++, sequence.length - 1)];
    if (next instanceof Error) throw next;
    if (typeof next === "function") return next(url, options);
    return next;
  };
  return { fetchImpl, calls };
}

function messagePayload(overrides = {}) {
  return {
    id: "evt_fixture_message_001",
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "message",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: {
      id: "false_15551234567@c.us_fixture_message",
      timestamp: 1_700_000_000,
      from: "15551234567@c.us",
      fromMe: false,
      source: "app",
      to: "15550000000@c.us",
      participant: null,
      body: "Hello iFixNow",
      hasMedia: false,
      mediaUrl: null,
      ack: 0,
      ackName: "PENDING",
      ...overrides,
    },
  };
}

function sessionStatusPayload(status = "WORKING", overrides = {}) {
  return {
    id: "evt_fixture_status_001",
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "session.status",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: { name: "default", status, statuses: [], ...overrides },
  };
}

function presencePayload(presence = "typing", overrides = {}) {
  return {
    id: "evt_fixture_presence_001",
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "presence.update",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: { id: "15551234567@c.us", presence, ...overrides },
  };
}

function ackPayload(ack, ackName) {
  return {
    id: "evt_fixture_ack_001",
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "message.ack",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: {
      id: "true_15551234567@c.us_fixture_message",
      from: "15551234567@c.us",
      to: "15550000000@c.us",
      participant: null,
      fromMe: true,
      ack,
      ackName,
    },
  };
}

describe("WhatsApp adapter configuration", () => {
  it("resolves a valid local development configuration without serializing the API key", () => {
    const config = resolveWhatsAppAdapterConfig({ env: testEnv() });
    assert.equal(config.enabled, true);
    assert.equal(config.baseUrl, FIXTURE_BASE_URL);
    assert.equal(config.providerVersion, "2026.7.2");
    assert.equal(JSON.stringify(config).includes(FIXTURE_KEY), false);
    assert.equal(config.apiKey, FIXTURE_KEY);
  });

  it("fails closed when an enabled adapter lacks URL or API key", () => {
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_API_KEY: "" }) }),
      (error) => error instanceof WhatsAppConfigurationError && error.code === "invalid_configuration" && !error.message.includes(FIXTURE_KEY),
    );
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_BASE_URL: "" }) }),
      (error) => error instanceof WhatsAppConfigurationError && error.code === "invalid_configuration",
    );
  });

  it("rejects unsafe production URLs and invalid session names", () => {
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ NODE_ENV: "production", WAHA_BASE_URL: "http://provider.internal" }) }),
      /HTTPS|trusted-internal/i,
    );
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_SESSION_NAME: "../session" }) }),
      /WAHA_SESSION_NAME|session name/i,
    );
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_BASE_URL: "https://user:pass@example.invalid" }) }),
      /credentials/i,
    );
  });

  it("allows localhost HTTP only with the explicit test/development switch", () => {
    assert.throws(
      () => resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_ALLOW_LOCAL_HTTP: "false" }) }),
      /HTTPS|local/i,
    );
    const config = resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_BASE_URL: "https://waha.example.invalid" }) });
    assert.equal(config.baseUrl, "https://waha.example.invalid");
  });

  it("keeps the pinned provider version as safe metadata", () => {
    const config = resolveWhatsAppAdapterConfig({ env: testEnv({ WAHA_PROVIDER_VERSION: undefined }) });
    assert.equal(config.providerVersion, DEFAULT_WAHA_PROVIDER_VERSION);
  });
});

describe("WhatsApp adapter boundary", () => {
  it("fails disabled operations without fabricating health or send success", async () => {
    const { fetchImpl, calls } = createFetchDouble([jsonResponse({ status: "ok" })]);
    const adapter = createWhatsAppAdapter({ env: { NODE_ENV: "test", WHATSAPP_ADAPTER_ENABLED: "false" }, fetchImpl });
    await assert.rejects(() => adapter.getServiceHealth(), (error) => error.code === "adapter_disabled");
    await assert.rejects(
      () => adapter.sendText({ sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello" }),
      (error) => error.code === "adapter_disabled",
    );
    assert.equal(calls.length, 0);
    adapter.close();
    adapter.close();
  });

  it("maps a successful text send to WAHA without claiming delivery", async () => {
    const { fetchImpl, calls } = createFetchDouble([
      jsonResponse({ id: "true_15551234567@c.us_fixture_message", to: "15551234567@c.us", ack: 0, ackName: "PENDING" }, 201),
    ]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl, clock: () => 1_700_000_000_000 });
    const result = await adapter.sendText({
      sessionName: "default",
      recipientExternalId: "15551234567@c.us",
      text: "  Hello Unicode \u{1F4F1}  ",
      idempotencyKey: "outbound_fixture_001",
      replyToExternalMessageId: "false_15551234567@c.us_original",
    });
    assert.deepEqual(result, {
      provider: "waha",
      sessionName: "default",
      externalMessageId: "true_15551234567@c.us_fixture_message",
      externalChatId: "15551234567@c.us",
      acceptedAt: "2023-11-14T22:13:20.000Z",
      providerStatus: "accepted",
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.pathname, "/api/sendText");
    assert.equal(calls[0].options.method, "POST");
    assert.equal(calls[0].options.redirect, "error");
    assert.equal(calls[0].options.headers["X-Api-Key"], FIXTURE_KEY);
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      session: "default",
      chatId: "15551234567@c.us",
      text: "  Hello Unicode 📱  ",
      reply_to: "false_15551234567@c.us_original",
    });
    assert.equal("delivered" in result, false);
    adapter.close();
  });

  it("accepts the raw WEBJS Message identifier shape returned by WAHA sendText", async () => {
    const { fetchImpl } = createFetchDouble([
      jsonResponse({
        id: { _serialized: "true_15551234567@c.us_fixture_message_raw" },
        to: { _serialized: "15551234567@c.us" },
      }, 201),
    ]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl, clock: () => 1_700_000_000_000 });
    const result = await adapter.sendText({
      sessionName: "default",
      recipientExternalId: "15551234567@c.us",
      text: "Hello raw identifier",
    });
    assert.equal(result.externalMessageId, "true_15551234567@c.us_fixture_message_raw");
    assert.equal(result.externalChatId, "15551234567@c.us");
    adapter.close();
  });

  it("rejects invalid text inputs before transport", async () => {
    const { fetchImpl, calls } = createFetchDouble([jsonResponse({ id: "unused" }, 201)]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    for (const input of [
      { sessionName: "default", recipientExternalId: "15551234567@c.us", text: "   " },
      { sessionName: "default", recipientExternalId: "15551234567@s.whatsapp.net", text: "hello" },
      { sessionName: "default", recipientExternalId: "15551234567@c.us", text: "x".repeat(4_097) },
      { sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello\u0000" },
    ]) {
      await assert.rejects(() => adapter.sendText(input), (error) => error.code === "invalid_input");
    }
    assert.equal(calls.length, 0);
    adapter.close();
  });

  it("maps provider authentication, missing-session, readiness, and outage responses", async () => {
    const responses = [
      jsonResponse({ error: "denied" }, 401),
      jsonResponse({ error: "missing" }, 404),
      jsonResponse({ error: "not ready" }, 409),
      jsonResponse({ error: "down" }, 503),
    ];
    const { fetchImpl } = createFetchDouble(responses);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    for (const expected of ["unauthorized", "session_not_found", "session_not_ready", "provider_unavailable"]) {
      await assert.rejects(
        () => adapter.sendText({ sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello" }),
        (error) => error.code === expected && !error.message.includes(FIXTURE_KEY),
      );
    }
    adapter.close();
  });

  it("does not retry ambiguous send failures and blocks credential-leaking redirects", async () => {
    let sendCalls = 0;
    const fetchImpl = async (_url, options) => {
      sendCalls += 1;
      assert.equal(options.redirect, "error");
      assert.equal(options.headers["X-Api-Key"], FIXTURE_KEY);
      throw Object.assign(new Error("redirect target should not receive credentials"), { name: "TypeError" });
    };
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    await assert.rejects(
      () => adapter.sendText({ sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello" }),
      (error) => error.code === "provider_unavailable" && !error.message.includes(FIXTURE_KEY),
    );
    assert.equal(sendCalls, 1);
    adapter.close();
  });

  it("maps an ambiguous timeout to unknown_outcome after one attempt", async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      throw Object.assign(new Error("fixture timeout"), { name: "AbortError" });
    };
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    await assert.rejects(
      () => adapter.sendText({ sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello" }),
      (error) => error.code === "unknown_outcome" && error.retryable === false,
    );
    assert.equal(calls, 1);
    adapter.close();
  });

  it("aborts a bounded request timeout", async () => {
    let aborted = false;
    const fetchImpl = async (_url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        aborted = true;
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      }, { once: true });
    });
    const adapter = createWhatsAppAdapter({ env: testEnv({ WAHA_REQUEST_TIMEOUT_MS: "250" }), fetchImpl });
    await assert.rejects(
      () => adapter.sendText({ sessionName: "default", recipientExternalId: "15551234567@c.us", text: "hello" }),
      (error) => error.code === "unknown_outcome",
    );
    assert.equal(aborted, true);
    adapter.close();
  });
});

describe("WhatsApp inbound and status normalization", () => {
  it("normalizes direct text, reply context, timestamps, and allow-listed metadata", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const normalized = adapter.normalizeInbound(messagePayload({
      replyTo: { id: "false_15551234567@c.us_original", body: "fixture", _data: { secret: "do-not-copy" } },
      unknownProviderField: "ignore-me",
    }));
    assert.equal(normalized.channel, "whatsapp");
    assert.equal(normalized.connector, "waha_webjs");
    assert.equal(normalized.externalUserId, "15551234567@c.us");
    assert.equal(normalized.externalChatId, "15551234567@c.us");
    assert.equal(normalized.direction, "inbound");
    assert.equal(normalized.isFromSelf, false);
    assert.equal(normalized.contentType, "text");
    assert.equal(normalized.text, "Hello iFixNow");
    assert.equal(normalized.timestamp, "2023-11-14T22:13:20.000Z");
    assert.equal(normalized.replyToExternalMessageId, "false_15551234567@c.us_original");
    assert.deepEqual(normalized.metadata, { source: "app", isGroup: false, hasMedia: false });
    assert.equal(JSON.stringify(normalized).includes("do-not-copy"), false);
    assert.equal(normalizedInboundMessageSchema.safeParse(normalized).success, true);
    adapter.close();
  });

  it("distinguishes group messages and self-sent messages", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const group = adapter.normalizeInbound(messagePayload({
      id: "false_15550000000@g.us_group_message",
      from: "15550000000@g.us",
      participant: "15551234567@c.us",
      body: "Group hello",
    }));
    assert.equal(group.metadata.isGroup, true);
    assert.equal(group.externalChatId, "15550000000@g.us");
    assert.equal(group.externalUserId, "15551234567@c.us");

    const self = adapter.normalizeInbound(messagePayload({
      id: "true_15551234567@c.us_self_message",
      from: "15550000000@c.us",
      to: "15551234567@c.us",
      fromMe: true,
      source: "api",
      body: "Self message",
    }));
    assert.equal(self.direction, "outbound");
    assert.equal(self.isFromSelf, true);
    assert.equal(self.externalChatId, "15551234567@c.us");
    adapter.close();
  });

  it("recognizes unsupported media without fetching or processing it", () => {
    const { fetchImpl, calls } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const normalized = adapter.normalizeInbound(messagePayload({
      id: "false_15551234567@c.us_image_message",
      body: "",
      hasMedia: true,
      type: "image",
      media: { mimetype: "image/jpeg", url: "https://provider.invalid/private" },
    }));
    assert.equal(normalized.contentType, "image");
    assert.equal(normalized.text, undefined);
    assert.equal(normalized.metadata.recognizedContentType, "image");
    assert.equal(calls.length, 0);
    adapter.close();
  });

  it("preserves a safe media filename without copying provider payloads", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const normalized = adapter.normalizeInbound(messagePayload({
      id: "false_15551234567@c.us_document_message",
      body: "receipt",
      hasMedia: true,
      type: "document",
      media: { mimetype: "application/pdf", filename: "receipt.pdf", privateUrl: "do-not-copy" },
    }));
    assert.equal(normalized.metadata.filename, "receipt.pdf");
    assert.doesNotMatch(JSON.stringify(normalized), /privateUrl|do-not-copy/);
    adapter.close();
  });

  it("normalizes supported presence hints at the adapter boundary", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl, clock: () => 1_700_000_001_000 });
    for (const [raw, expected] of [["typing", "typing"], ["composing", "typing"], ["recording", "recording"], ["paused", "paused"], ["online", "online"], ["offline", "offline"]]) {
      const normalized = adapter.normalizePresence(presencePayload(raw));
      assert.equal(normalized.kind, expected);
      assert.equal(normalized.externalChatId, "15551234567@c.us");
      assert.equal(normalized.receivedAt, "2023-11-14T22:13:21.000Z");
    }
    assert.throws(() => adapter.normalizePresence(presencePayload("unknown")), (error) => error.code === "invalid_input");
    assert.throws(() => adapter.normalizePresence({ ...presencePayload(), engine: "GOWS" }), (error) => error.code === "unsupported_event");
    adapter.close();
  });

  it("rejects unsupported events and malformed required fields without returning raw payloads", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    assert.throws(() => adapter.normalizeInbound({ ...messagePayload(), event: "message.any" }), (error) => error.code === "unsupported_event");
    assert.throws(() => adapter.normalizeInbound(messagePayload({ id: "" })), (error) => error.code === "invalid_input");
    assert.throws(() => adapter.normalizeInbound(messagePayload({ from: "" })), (error) => error.code === "invalid_input");
    assert.throws(() => adapter.normalizeInbound(messagePayload({ body: "   " })), (error) => error.code === "invalid_input");
    assert.throws(() => adapter.normalizeInbound(messagePayload({ participant: "", from: "15550000000@g.us" })), (error) => error.code === "invalid_input");
    adapter.close();
  });

  it("maps official session status values and preserves service/session separation", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const expectations = {
      WORKING: ["operational", true, false],
      SCAN_QR_CODE: ["action_required", false, true],
      STARTING: ["transitional", false, false],
      FAILED: ["failed", false, false],
      UNKNOWN_FUTURE_STATE: ["unknown", null, null],
    };
    for (const [externalStatus, [normalizedStatus, operational, actionRequired]] of Object.entries(expectations)) {
      const normalized = adapter.normalizeSessionStatus(sessionStatusPayload(externalStatus));
      assert.equal(normalized.normalizedStatus, normalizedStatus);
      assert.equal(normalized.operational, operational);
      assert.equal(normalized.actionRequired, actionRequired);
      assert.equal(normalized.serviceReachable, true);
      assert.equal(normalized.sessionExists, true);
      assert.equal("data" in normalized, false);
    }
    adapter.close();
  });

  it("normalizes WEBJS acknowledgement values without database side effects", () => {
    const { fetchImpl } = createFetchDouble([]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl });
    const values = [[-1, "ERROR", "failed"], [0, "PENDING", "accepted"], [1, "SERVER", "sent"], [2, "DEVICE", "sent"], [3, "READ", "read"], [4, "PLAYED", "played"], [99, "FUTURE", "unknown"]];
    for (const [ack, ackName, expected] of values) {
      const normalized = adapter.normalizeDeliveryEvent(ackPayload(ack, ackName));
      assert.equal(normalized.status, expected);
      assert.equal(normalized.externalMessageId, "true_15551234567@c.us_fixture_message");
      assert.equal(normalized.providerStatus, ack >= -1 && ack <= 4 ? ackName : "FUTURE");
    }
    assert.throws(() => adapter.normalizeDeliveryEvent({ ...ackPayload(3, "READ"), event: "message.ack.group" }), (error) => error.code === "unsupported_event");
    adapter.close();
  });
});

describe("WhatsApp health behavior", () => {
  it("reads service and session health through bounded read-only calls", async () => {
    const { fetchImpl, calls } = createFetchDouble([
      jsonResponse({ status: "ok", info: { database: { status: "up" } } }),
      jsonResponse({ name: "default", status: "STOPPED", presence: {}, timestamps: { activity: null } }),
    ]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl, clock: () => 1_700_000_000_000 });
    const service = await adapter.getServiceHealth();
    const session = await adapter.getSessionHealth("default");
    assert.equal(service.reachable, true);
    assert.equal(service.healthy, true);
    assert.equal(session.exists, true);
    assert.equal(session.normalizedStatus, "stopped");
    assert.equal(session.operational, false);
    assert.deepEqual(calls.map((call) => call.url.pathname), ["/health", "/api/sessions/default"]);
    assert.equal(calls[0].options.headers["X-Api-Key"], FIXTURE_KEY);
    adapter.close();
  });

  it("distinguishes a missing session from unauthorized and provider outage", async () => {
    const { fetchImpl } = createFetchDouble([
      jsonResponse({ error: "missing" }, 404),
      jsonResponse({ error: "denied" }, 401),
      new Error("connection reset"),
    ]);
    const adapter = createWhatsAppAdapter({ env: testEnv({ WAHA_HEALTH_RETRY_COUNT: "0" }), fetchImpl });
    const missing = await adapter.getSessionHealth("default");
    const unauthorized = await adapter.getSessionHealth("default");
    const outage = await adapter.getServiceHealth();
    assert.deepEqual({ exists: missing.exists, normalizedStatus: missing.normalizedStatus, serviceReachable: missing.serviceReachable }, { exists: false, normalizedStatus: "missing", serviceReachable: true });
    assert.equal(unauthorized.errorCategory, "unauthorized");
    assert.equal(unauthorized.exists, null);
    assert.equal(outage.errorCategory, "provider_unavailable");
    assert.equal(outage.reachable, false);
    adapter.close();
  });

  it("retries only transient read failures and never retries authentication failures", async () => {
    const { fetchImpl, calls } = createFetchDouble([
      new Error("temporary connection reset"),
      jsonResponse({ status: "ok" }),
    ]);
    let sleeps = 0;
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl, sleeper: async () => { sleeps += 1; } });
    const healthy = await adapter.getServiceHealth();
    assert.equal(healthy.healthy, true);
    assert.equal(calls.length, 2);
    assert.equal(sleeps, 1);
    adapter.close();

    const authDouble = createFetchDouble([jsonResponse({ error: "denied" }, 401), jsonResponse({ status: "ok" })]);
    let authSleeps = 0;
    const authAdapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl: authDouble.fetchImpl, sleeper: async () => { authSleeps += 1; } });
    const unauthorized = await authAdapter.getServiceHealth();
    assert.equal(unauthorized.errorCategory, "unauthorized");
    assert.equal(authDouble.calls.length, 1);
    assert.equal(authSleeps, 0);
    authAdapter.close();
  });

  it("handles invalid and oversized provider responses without exposing bodies", async () => {
    const invalid = createFetchDouble([new Response("not-json", { status: 200, headers: { "content-type": "application/json" } })]);
    const adapter = createWhatsAppAdapter({ env: testEnv(), fetchImpl: invalid.fetchImpl });
    const health = await adapter.getServiceHealth();
    assert.equal(health.errorCategory, "provider_invalid_response");
    adapter.close();

    const oversized = createFetchDouble([new Response("x".repeat(2_000), { status: 200, headers: { "content-type": "application/json" } })]);
    const oversizedAdapter = createWhatsAppAdapter({ env: testEnv({ WAHA_MAX_RESPONSE_BYTES: "1024" }), fetchImpl: oversized.fetchImpl });
    const oversizedHealth = await oversizedAdapter.getServiceHealth();
    assert.equal(oversizedHealth.errorCategory, "provider_invalid_response");
    oversizedAdapter.close();
  });
});
