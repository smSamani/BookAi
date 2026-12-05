import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { request as httpRequest } from "node:http";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { resolveHttpSecurityConfig } from "../config/httpSecurity.js";
import { resolveWhatsAppAdapterConfig, resolveWhatsAppWebhookConfig } from "../config/whatsapp.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createWhatsAppAdapter } from "../integrations/whatsapp/adapter.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createWhatsAppIngressService } from "../services/whatsappIngressService.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const availability = await probeTestDatabase();
const SECRET = "fixture-whatsapp-ingress-hmac-secret-0123456789abcdef";
const RECIPIENT_TARGET_KEY = Buffer.alloc(32, 7).toString("base64");

function environment(overrides = {}) {
  return {
    NODE_ENV: "test",
    ALLOWED_ORIGINS: "http://localhost:5173",
    STAFF_APP_ORIGIN: "http://localhost:5173",
    WHATSAPP_ADAPTER_ENABLED: "true",
    WAHA_BASE_URL: "http://127.0.0.1:3000",
    WAHA_API_KEY: "fixture-waha-api-key-never-used-by-ingress",
    WAHA_ALLOW_LOCAL_HTTP: "true",
    WAHA_SESSION_NAME: "default",
    WAHA_PROVIDER_VERSION: "2026.7.2",
    WHATSAPP_INGRESS_ENABLED: "true",
    WHATSAPP_HOOK_HMAC_KEY: SECRET,
    MESSAGING_IDENTITY_ENCRYPTION_KEY: RECIPIENT_TARGET_KEY,
    MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION: "v1",
    ...overrides,
  };
}

function messagePayload({ eventId, messageId, externalUserId = "15551234567@c.us", body = "Hello iFixNow", from = externalUserId, participant = null } = {}) {
  return {
    id: eventId,
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "message",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: {
      id: messageId,
      timestamp: 1_700_000_000,
      from,
      fromMe: false,
      source: "app",
      to: "15550000000@c.us",
      participant,
      body,
      hasMedia: false,
      mediaUrl: null,
    },
  };
}

function sessionStatusPayload(eventId, status = "WORKING") {
  return {
    id: eventId,
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "session.status",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: { name: "default", status, statuses: [] },
  };
}

function presencePayload(eventId, presence = "typing") {
  return {
    id: eventId,
    timestamp: 1_700_000_000_000,
    session: "default",
    engine: "WEBJS",
    event: "presence.update",
    environment: { version: "2026.7.2", tier: "CORE" },
    payload: { id: "15551234567@c.us", presence },
  };
}

function bodyText(payload, spacing) {
  return JSON.stringify(payload, null, spacing);
}

function signedHeaders(body, secret = SECRET, overrides = {}) {
  const signature = createHmac("sha512", secret).update(Buffer.from(body)).digest("hex");
  return {
    "Content-Type": "application/json",
    "X-Webhook-Hmac": signature,
    "X-Webhook-Hmac-Algorithm": "sha512",
    ...overrides,
  };
}

async function fetchJson(baseUrl, body, { secret = SECRET, headers = {}, method = "POST" } = {}) {
  const response = await fetch(`${baseUrl}/api/integrations/whatsapp/waha/webhook`, {
    method,
    body,
    headers: signedHeaders(body, secret, headers),
  });
  const text = await response.text();
  return { response, body: text ? JSON.parse(text) : {} };
}

async function rawRequest(baseUrl, body, headers) {
  const target = new URL("/api/integrations/whatsapp/waha/webhook", baseUrl);
  return new Promise((resolve, reject) => {
    const client = httpRequest({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: "POST",
      headers,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({
        status: response.statusCode,
        body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      }));
    });
    client.on("error", reject);
    client.end(body);
  });
}

async function counts(database) {
  const result = await database.pool.query(`
    SELECT
      (SELECT COUNT(*)::integer FROM channel_identities) AS identities,
      (SELECT COUNT(*)::integer FROM conversations) AS conversations,
      (SELECT COUNT(*)::integer FROM messages WHERE channel = 'whatsapp') AS messages,
      (SELECT COUNT(*)::integer FROM inbound_events WHERE channel = 'whatsapp') AS events,
      (SELECT COUNT(*)::integer FROM outbox_messages WHERE channel = 'whatsapp') AS outbox
  `);
  return result.rows[0];
}

describe("authenticated WhatsApp ingress", { skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let adapter;
  let service;
  let server;
  let baseUrl;
  let repositories;
  const presenceCalls = [];

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
    const env = environment();
    adapter = createWhatsAppAdapter({
      config: resolveWhatsAppAdapterConfig({ env }),
      fetchImpl: async () => { throw new Error("Ingress tests must not call WAHA."); },
    });
    service = createWhatsAppIngressService({
      pool: database.pool,
      adapter,
      config: resolveWhatsAppWebhookConfig({ env }),
      recipientTargetProtector: createRecipientTargetProtector({
        key: RECIPIENT_TARGET_KEY,
        keyVersion: "v1",
      }),
      turnAssembly: {
        enabled: true,
        async recordPresence(input) { presenceCalls.push(input); return { outcome: "recorded" }; },
        async enqueueMessage() { return { outcome: "attached" }; },
      },
    });
    const httpSecurity = resolveHttpSecurityConfig({
      env: environment({ WHATSAPP_WEBHOOK_MAX_BODY_BYTES: "4096" }),
      isTest: true,
    });
    const runtime = {
      driver: "postgres",
      config: { productionLike: false, httpSecurity },
      services: { whatsappIngress: service },
    };
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    adapter?.close();
    if (database) await database.cleanup();
  });

  it("accepts a direct event into an unlinked identity, conversation, and message", async () => {
    const payload = messagePayload({
      eventId: "evt_ingress_direct_001",
      messageId: "false_15551234567@c.us_ingress_001",
    });
    const body = bodyText(payload);
    const result = await fetchJson(baseUrl, body);
    assert.equal(result.response.status, 202);
    assert.deepEqual(result.body, { accepted: true, duplicate: false });
    const current = await counts(database);
    assert.deepEqual(current, { identities: 1, conversations: 1, messages: 1, events: 1, outbox: 0 });
    const identity = await repositories.channelIdentityRepository.findChannelIdentityByExternalId("whatsapp", "15551234567@c.us");
    assert.equal(identity.customerId, null);
    assert.equal(identity.hasProtectedRecipientTarget, true);
    const protectedTarget = await repositories.channelIdentityRepository.getProtectedRecipientTarget(identity.id);
    assert.ok(protectedTarget);
    assert.notEqual(protectedTarget.ciphertext, "15551234567@c.us");
    assert.equal(
      createRecipientTargetProtector({ key: RECIPIENT_TARGET_KEY, keyVersion: "v1" }).reveal({
        channel: "whatsapp",
        identityId: identity.id,
        ...protectedTarget,
      }),
      "15551234567@c.us",
    );
    const conversation = await repositories.conversationRepository.findActiveConversationByIdentity(identity.id);
    assert.equal(conversation.customerId, null);
    const message = await repositories.messageRepository.findByExternalMessageId("whatsapp", "false_15551234567@c.us_ingress_001");
    assert.equal(message.conversationId, conversation.id);
    assert.equal(message.body, "Hello iFixNow");
    assert.equal(message.metadata.connector, "waha_webjs");
    assert.equal(message.metadata.replyToExternalMessageId, undefined);
  });

  it("deduplicates exact events and messages across different event IDs", async () => {
    const payload = messagePayload({
      eventId: "evt_ingress_direct_001",
      messageId: "false_15551234567@c.us_ingress_001",
    });
    const duplicate = await fetchJson(baseUrl, bodyText(payload));
    assert.equal(duplicate.response.status, 200);
    assert.deepEqual(duplicate.body, { accepted: true, duplicate: true });

    const secondEvent = messagePayload({
      eventId: "evt_ingress_direct_002",
      messageId: "false_15551234567@c.us_ingress_001",
    });
    const second = await fetchJson(baseUrl, bodyText(secondEvent));
    assert.equal(second.response.status, 200);
    assert.deepEqual(second.body, { accepted: true, duplicate: true });
    const current = await counts(database);
    assert.deepEqual(current, { identities: 1, conversations: 1, messages: 1, events: 2, outbox: 0 });
  });

  it("rejects event-hash conflicts without overwriting the first event", async () => {
    const conflicting = messagePayload({
      eventId: "evt_ingress_direct_001",
      messageId: "false_15551234567@c.us_ingress_001",
      body: "Changed after delivery",
    });
    const result = await fetchJson(baseUrl, bodyText(conflicting));
    assert.equal(result.response.status, 409);
    assert.equal(result.body.error.code, "webhook_event_conflict");
    const current = await counts(database);
    assert.deepEqual(current, { identities: 1, conversations: 1, messages: 1, events: 2, outbox: 0 });
  });

  it("persists session status without customer-operational records", async () => {
    const before = await counts(database);
    const result = await fetchJson(baseUrl, bodyText(sessionStatusPayload("evt_ingress_status_001")));
    assert.equal(result.response.status, 202);
    const after = await counts(database);
    assert.deepEqual(after, { ...before, events: before.events + 1 });
  });

  it("persists a presence event and forwards only its normalized hint", async () => {
    const before = await counts(database);
    const result = await fetchJson(baseUrl, bodyText(presencePayload("evt_ingress_presence_001")));
    assert.equal(result.response.status, 202);
    assert.deepEqual(result.body, { accepted: true, ignored: false });
    assert.deepEqual(await counts(database), { ...before, events: before.events + 1 });
    assert.deepEqual(presenceCalls.at(-1), {
      conversationId: (await repositories.conversationRepository.findActiveConversationByIdentity(
        (await repositories.channelIdentityRepository.findChannelIdentityByExternalId("whatsapp", "15551234567@c.us")).id,
      )).id,
      kind: "typing",
      providerOccurredAt: "2023-11-14T22:13:20.000Z",
      receivedAt: presenceCalls.at(-1).receivedAt,
    });
    assert.equal(presenceCalls.length > 0, true);
  });

  it("persists and acknowledges group events without creating customer records", async () => {
    const before = await counts(database);
    const payload = messagePayload({
      eventId: "evt_ingress_group_001",
      messageId: "false_15559999999@g.us_ingress_001",
      externalUserId: "15551234567@c.us",
      from: "15559999999@g.us",
      participant: "15551234567@c.us",
      body: "Group fixture",
    });
    const result = await fetchJson(baseUrl, bodyText(payload));
    assert.equal(result.response.status, 202);
    const after = await counts(database);
    assert.deepEqual(after, { ...before, events: before.events + 1 });
  });

  it("ignores authenticated unsupported events without persistence", async () => {
    const before = await counts(database);
    const payload = {
      id: "evt_ingress_ack_001",
      timestamp: 1_700_000_000_000,
      session: "default",
      engine: "WEBJS",
      event: "message.ack",
      payload: { id: "false_15551111111@c.us_ingress_ack_001", ack: 1 },
    };
    const result = await fetchJson(baseUrl, bodyText(payload));
    assert.equal(result.response.status, 202);
    assert.deepEqual(result.body, { accepted: true, ignored: true });
    assert.deepEqual(await counts(database), before);
  });

  it("rejects bad signatures, altered bytes, unsupported algorithms, and conflicting headers", async () => {
    const payload = messagePayload({
      eventId: "evt_ingress_security_001",
      messageId: "false_15557777777@c.us_ingress_001",
    });
    const body = bodyText(payload);
    const bad = await fetchJson(baseUrl, body, { secret: "wrong-whatsapp-ingress-secret-0123456789abcdef" });
    assert.equal(bad.response.status, 401);
    assert.equal(bad.body.error.code, "webhook_authentication_failed");

    const originalSignature = createHmac("sha512", SECRET).update(Buffer.from(body)).digest("hex");
    const altered = await fetchJson(baseUrl, `${body} `, { headers: { "X-Webhook-Hmac": originalSignature } });
    assert.equal(altered.response.status, 401);

    const unsupported = await fetchJson(baseUrl, body, { headers: { "X-Webhook-Hmac-Algorithm": "sha256" } });
    assert.equal(unsupported.response.status, 401);

    const signature = createHmac("sha512", SECRET).update(Buffer.from(body)).digest("hex");
    const conflicting = await rawRequest(baseUrl, body, {
      "Content-Type": "application/json",
      "X-Webhook-Hmac": [signature, "0".repeat(128)],
      "X-Webhook-Hmac-Algorithm": "sha512",
    });
    assert.equal(conflicting.status, 401);
    assert.equal(conflicting.body.error.code, "webhook_authentication_failed");
  });

  it("enforces JSON content type, body limits, and malformed JSON handling", async () => {
    const payload = messagePayload({
      eventId: "evt_ingress_http_001",
      messageId: "false_15558888888@c.us_ingress_001",
    });
    const body = bodyText(payload);
    const wrongContentType = await fetchJson(baseUrl, body, { headers: { "Content-Type": "text/plain" } });
    assert.equal(wrongContentType.response.status, 415);

    const malformed = "{";
    const malformedResult = await fetchJson(baseUrl, malformed);
    assert.equal(malformedResult.response.status, 400);
    assert.equal(malformedResult.body.error.code, "invalid_json");

    const oversizedBody = bodyText({ data: "x".repeat(5000) });
    const oversized = await fetchJson(baseUrl, oversizedBody);
    assert.equal(oversized.response.status, 413);
    assert.equal(oversized.body.error.code, "request_body_too_large");
  });

  it("serializes concurrent first contact and duplicate message delivery", async () => {
    const requests = Array.from({ length: 8 }, (_, index) => messagePayload({
      eventId: `evt_ingress_concurrent_${index}`,
      messageId: "false_15556666666@c.us_ingress_concurrent_001",
      externalUserId: "15556666666@c.us",
    }));
    const results = await Promise.all(requests.map((payload) => fetchJson(baseUrl, bodyText(payload))));
    assert.equal(results.filter(({ response }) => response.status === 202).length, 1);
    assert.equal(results.filter(({ response }) => response.status === 200).length, 7);
    const identity = await repositories.channelIdentityRepository.findChannelIdentityByExternalId("whatsapp", "15556666666@c.us");
    assert.equal(identity.customerId, null);
    const conversation = await repositories.conversationRepository.findActiveConversationByIdentity(identity.id);
    assert.equal(conversation.customerId, null);
    const current = await counts(database);
    assert.equal(current.messages, 2);
    assert.equal(current.identities, 2);
    assert.equal(current.conversations, 2);
  });
});
