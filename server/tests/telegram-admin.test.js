import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createServer } from "../app.js";
import {
  canonicalTelegramId,
  resolveTelegramAdminConfig,
  TELEGRAM_TEST_MESSAGE,
} from "../config/telegram.js";
import {
  TelegramAdminAdapter,
  TelegramBotApiClient,
} from "../integrations/telegram/index.js";
import { TelegramAdminServiceError, createTelegramAdminService } from "../services/telegramAdminService.js";
import { resolveRuntimeConfig } from "../config/runtime.js";

const TOKEN = "123456789:fixture-telegram-token";
const SECRET = "fixture-telegram-secret-token";
const USER_ID = "9007199254740991";
const CHAT_ID = "-9007199254740991";
const MESSAGE_ID = "42";

const openServers = new Set();

function env(overrides = {}) {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "json",
    ALLOWED_ORIGINS: "http://localhost:5173",
    STAFF_APP_ORIGIN: "http://localhost:5173",
    TELEGRAM_ADMIN_BOT_ENABLED: "true",
    TELEGRAM_ADMIN_BOT_TOKEN: TOKEN,
    TELEGRAM_WEBHOOK_SECRET_TOKEN: SECRET,
    TELEGRAM_ALLOWED_USER_IDS: USER_ID,
    TELEGRAM_ALLOWED_CHAT_IDS: CHAT_ID,
    TELEGRAM_TEST_CHAT_ID: CHAT_ID,
    TELEGRAM_WEBHOOK_PUBLIC_URL: "http://127.0.0.1:8787/api/integrations/telegram/admin/webhook",
    TELEGRAM_WEBHOOK_ALLOW_LOCAL_HTTP: "true",
    TELEGRAM_WEBHOOK_RATE_LIMIT_MAX: "100",
    ...overrides,
  };
}

function config(overrides = {}) {
  return resolveTelegramAdminConfig({ env: env(overrides) });
}

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fetchDouble(sequence) {
  const calls = [];
  let index = 0;
  const fetchImpl = async (url, options) => {
    calls.push({ url: new URL(url), options });
    const next = sequence[Math.min(index++, sequence.length - 1)];
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(url, options) : next;
  };
  return { fetchImpl, calls };
}

class FixtureTelegramClient {
  constructor({ bot = {}, webhook = {}, sendResult = {} } = {}) {
    this.bot = { id: USER_ID, isBot: true, username: "ifixnow_fixture_bot", ...bot };
    this.webhook = {
      url: "",
      pendingUpdateCount: 0,
      allowedUpdates: ["message"],
      ...webhook,
    };
    this.sendResult = { provider: "telegram", messageId: MESSAGE_ID, chatId: CHAT_ID, accepted: true, ...sendResult };
    this.calls = [];
    this.closed = false;
  }

  async getMe() { this.calls.push({ method: "getMe" }); return this.bot; }
  async getWebhookInfo() { this.calls.push({ method: "getWebhookInfo" }); return this.webhook; }
  async setWebhook(input) { this.calls.push({ method: "setWebhook", input }); return { registered: true, droppedPendingUpdates: input.dropPendingUpdates }; }
  async sendMessage(input) { this.calls.push({ method: "sendMessage", input }); return this.sendResult; }
  close() { this.closed = true; }
}

function update(overrides = {}) {
  return {
    update_id: USER_ID,
    message: {
      message_id: Number(MESSAGE_ID),
      date: 1_700_000_000,
      text: "/health",
      from: { id: Number(USER_ID), is_bot: false, username: "approved_fixture" },
      chat: { id: Number(CHAT_ID), type: "private", username: "not_authority" },
    },
    ...overrides,
  };
}

function requestWithSecret(secret = SECRET, duplicate = false) {
  return duplicate
    ? { rawHeaders: ["X-Telegram-Bot-Api-Secret-Token", secret, "x-telegram-bot-api-secret-token", secret] }
    : { rawHeaders: ["X-Telegram-Bot-Api-Secret-Token", secret] };
}

async function startTelegramServer(service, runtimeConfig) {
  const runtime = {
    config: runtimeConfig,
    driver: "json",
    services: { telegramAdmin: service },
    health: async () => ({
      ok: true,
      liveness: "ok",
      readiness: "ready",
      persistence: { driver: "json", status: "ready" },
      service: "ata-repair-backend",
      time: new Date().toISOString(),
      telegram: await service.health(),
    }),
  };
  const server = createServer({ runtime });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  openServers.add(server);
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function stopServer(server) {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  openServers.delete(server);
}

afterEach(async () => {
  for (const server of [...openServers]) await stopServer(server);
});

describe("Telegram configuration and ID safety", () => {
  it("keeps disabled configuration inert and omits secrets from projections", () => {
    const disabled = resolveTelegramAdminConfig({ env: { NODE_ENV: "test" } });
    assert.equal(disabled.enabled, false);
    assert.equal(JSON.stringify(disabled).includes("token"), false);
    const enabled = config();
    const projection = JSON.stringify(enabled);
    assert.equal(projection.includes(TOKEN), false);
    assert.equal(projection.includes(SECRET), false);
    assert.equal(projection.includes(USER_ID), false);
  });

  it("fails closed for missing credentials, allow-lists, test chat, and production HTTP", () => {
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_ADMIN_BOT_TOKEN: "" }) }), /TELEGRAM_ADMIN_BOT_TOKEN/);
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_ADMIN_BOT_TOKEN: "token/with-path-separator" }) }), /invalid characters/);
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_WEBHOOK_SECRET_TOKEN: "" }) }), /TELEGRAM_WEBHOOK_SECRET_TOKEN/);
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_ALLOWED_USER_IDS: "" }) }), /TELEGRAM_ALLOWED_USER_IDS/);
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_ALLOWED_CHAT_IDS: "" }) }), /TELEGRAM_ALLOWED_CHAT_IDS/);
    assert.throws(() => resolveTelegramAdminConfig({ env: env({ TELEGRAM_TEST_CHAT_ID: "77" }) }), /included/);
    assert.throws(() => resolveTelegramAdminConfig({
      env: env({ NODE_ENV: "production", TELEGRAM_WEBHOOK_PUBLIC_URL: "http://admin.example.invalid/hook", TELEGRAM_WEBHOOK_ALLOW_LOCAL_HTTP: "true" }),
    }), /HTTPS/);
  });

  it("canonicalizes exact decimal IDs without unsafe Number conversion", () => {
    assert.equal(canonicalTelegramId("  -9007199254740991 ", "chat"), CHAT_ID);
    assert.equal(canonicalTelegramId(Number(USER_ID), "user", { user: true }), USER_ID);
    assert.throws(() => canonicalTelegramId(9007199254740992, "user"), /exact|decimal/);
    assert.throws(() => canonicalTelegramId("+12", "user"), /decimal/);
    assert.throws(() => canonicalTelegramId("1.5", "user"), /decimal/);
    assert.throws(() => canonicalTelegramId("0", "user", { user: true }), /range/);
  });
});

describe("Telegram Bot API client", () => {
  it("maps getMe, getWebhookInfo, setWebhook, and sendMessage with bounded requests", async () => {
    const fixtureResponses = [
      response({ ok: true, result: { id: Number(USER_ID), is_bot: true, username: "ifixnow_fixture_bot" } }),
      response({ ok: true, result: { url: "https://admin.example.invalid/hook", pending_update_count: 2, max_connections: 40, allowed_updates: ["message"] } }),
      response({ ok: true, result: true }),
      response({ ok: true, result: { message_id: 7, chat: { id: Number(CHAT_ID) } } }),
    ];
    const { fetchImpl, calls } = fetchDouble(fixtureResponses);
    const client = new TelegramBotApiClient({ config: config(), fetchImpl });
    assert.deepEqual(await client.getMe(), { id: USER_ID, isBot: true, username: "ifixnow_fixture_bot" });
    assert.deepEqual(await client.getWebhookInfo(), {
      url: "https://admin.example.invalid/hook",
      pendingUpdateCount: 2,
      maxConnections: 40,
      allowedUpdates: ["message"],
    });
    assert.deepEqual(await client.setWebhook({
      url: "https://admin.example.invalid/hook",
      secretToken: SECRET,
      allowedUpdates: ["message"],
    }), { registered: true, droppedPendingUpdates: false });
    assert.deepEqual(await client.sendMessage({ chatId: CHAT_ID, text: TELEGRAM_TEST_MESSAGE }), {
      provider: "telegram", messageId: "7", chatId: CHAT_ID, accepted: true,
    });
    assert.equal(calls[0].url.origin, "https://api.telegram.org");
    assert.equal(calls[0].url.pathname, `/bot${TOKEN}/getMe`);
    assert.equal(calls[0].options.redirect, "error");
    assert.equal(calls[3].options.method, "POST");
    assert.deepEqual(JSON.parse(calls[3].options.body), { chat_id: CHAT_ID, text: TELEGRAM_TEST_MESSAGE });
    client.close();
    client.close();
  });

  it("classifies provider errors, bounds health retries, and never retries sendMessage", async () => {
    const retry = fetchDouble([new Error("fixture network failure"), response({ ok: true, result: { id: Number(USER_ID), is_bot: true } })]);
    const client = new TelegramBotApiClient({ config: config(), fetchImpl: retry.fetchImpl, sleeper: async () => undefined });
    assert.deepEqual((await client.getMe()).id, USER_ID);
    assert.equal(retry.calls.length, 2);

    const rate = new TelegramBotApiClient({
      config: config(),
      fetchImpl: fetchDouble([
        response({ ok: false, error_code: 429, description: "slow down", parameters: { retry_after: 4 } }, 429),
        response({ ok: false, error_code: 429, description: "slow down", parameters: { retry_after: 4 } }, 429),
      ]).fetchImpl,
    });
    await assert.rejects(() => rate.getMe(), (error) => error.code === "provider_rate_limited" && error.providerErrorCode === 429 && error.retryAfterSeconds === 4);

    const sendFixture = fetchDouble([new Error("network failed after provider submission")]);
    const sendClient = new TelegramBotApiClient({ config: config(), fetchImpl: sendFixture.fetchImpl });
    await assert.rejects(() => sendClient.sendMessage({ chatId: CHAT_ID, text: TELEGRAM_TEST_MESSAGE }), (error) => error.code === "provider_unavailable" && !error.message.includes(TOKEN));
    assert.equal(sendFixture.calls.length, 1);
    client.close();
    rate.close();
    sendClient.close();
  });
});

describe("Telegram adapter and admin service", () => {
  it("normalizes supported text messages and safely rejects unsupported or unsafe updates", () => {
    const adapter = new TelegramAdminAdapter({ config: config(), client: new FixtureTelegramClient() });
    const normalized = adapter.normalizeUpdate(update());
    assert.deepEqual(normalized, {
      updateId: USER_ID,
      userId: USER_ID,
      chatId: CHAT_ID,
      chatType: "private",
      messageId: MESSAGE_ID,
      text: "/health",
      timestamp: "2023-11-14T22:13:20.000Z",
      isBot: false,
      usernameSafe: "approved_fixture",
    });
    const reply = adapter.normalizeUpdate(update({
      message: { ...update().message, reply_to_message: { message_id: 9001 } },
    }));
    assert.equal(reply.replyToMessageId, "9001");
    assert.throws(() => adapter.normalizeUpdate({ update_id: 9007199254740992, message: update().message }), /exact|invalid/);
    assert.throws(() => adapter.normalizeUpdate({ update_id: USER_ID, callback_query: {} }), (error) => error.code === "unsupported_update");
    assert.throws(() => adapter.normalizeUpdate(update({ message: { ...update().message, photo: [{ file_id: "fixture" }], text: undefined } })), (error) => error.code === "unsupported_update");
    assert.throws(() => adapter.normalizeUpdate(update({ message: { ...update().message, text: "unsafe\u0001answer" } })), (error) => error.code === "unsupported_update");
    assert.throws(() => adapter.normalizeUpdate(update({ message: { ...update().message, reply_to_message: { message_id: "not-an-id" } } })), (error) => error.code === "invalid_input");
    adapter.close();
  });

  it("hands reply updates to durable handling before process-local duplicate suppression", async () => {
    const adapter = new TelegramAdminAdapter({ config: config(), client: new FixtureTelegramClient() });
    let calls = 0;
    const service = createTelegramAdminService({
      adapter,
      config: config(),
      replyHandler: {
        async handleAuthorizedUpdate() {
          calls += 1;
          return { handled: true, outcome: calls === 1 ? "accepted" : "duplicate" };
        },
      },
    });
    const payload = update({ message: { ...update().message, reply_to_message: { message_id: 9001 } } });
    assert.deepEqual((await service.handleWebhook({ payload, request: requestWithSecret() })).body, { accepted: true, handled: true });
    assert.deepEqual((await service.handleWebhook({ payload, request: requestWithSecret() })).body, { accepted: true, duplicate: true });
    assert.equal(calls, 2);
    await service.close();
  });

  it("requires both allow-lists, handles duplicates once, and sends no webhook response", async () => {
    const client = new FixtureTelegramClient();
    const adapter = new TelegramAdminAdapter({ config: config(), client });
    const service = createTelegramAdminService({ adapter, config: config() });
    const first = await service.handleWebhook({ payload: update(), request: requestWithSecret() });
    const duplicate = await service.handleWebhook({ payload: update(), request: requestWithSecret() });
    assert.deepEqual(first.body, { accepted: true, handled: true });
    assert.deepEqual(duplicate.body, { accepted: true, duplicate: true });
    assert.equal(client.calls.some((entry) => entry.method === "sendMessage"), false);

    const wrongChat = await service.handleWebhook({
      payload: update({ message: { ...update().message, chat: { id: 77, type: "private" } } }),
      request: requestWithSecret(),
    });
    const wrongUser = await service.handleWebhook({
      payload: update({ message: { ...update().message, from: { id: 88, is_bot: false } } }),
      request: requestWithSecret(),
    });
    assert.deepEqual(wrongChat.body, { accepted: true, ignored: true });
    assert.deepEqual(wrongUser.body, { accepted: true, ignored: true });
    await assert.rejects(
      () => service.handleWebhook({ payload: update(), request: requestWithSecret("wrong") }),
      (error) => error instanceof TelegramAdminServiceError && error.code === "webhook_secret_invalid" && error.status === 401,
    );
    await assert.rejects(
      () => service.handleWebhook({ payload: update(), request: requestWithSecret(SECRET, true) }),
      (error) => error.code === "webhook_secret_invalid",
    );
    await assert.rejects(
      () => service.handleWebhook({ payload: update(), request: requestWithSecret(` ${SECRET}`) }),
      (error) => error.code === "webhook_secret_invalid",
    );
    const unsupported = await service.handleWebhook({ payload: { update_id: 88, callback_query: {} }, request: requestWithSecret() });
    assert.deepEqual(unsupported.body, { accepted: true, ignored: true });
    assert.equal(service.dedupeSize, 1);
    await service.close();
    assert.equal(client.closed, true);
  });

  it("checks health and restricts the explicit test message to the configured chat", async () => {
    const client = new FixtureTelegramClient({ webhook: { url: "http://127.0.0.1:8787/api/integrations/telegram/admin/webhook", pendingUpdateCount: 3 } });
    const adapter = new TelegramAdminAdapter({ config: config(), client });
    const health = await adapter.health();
    assert.equal(health.authenticated, true);
    assert.equal(health.webhook.expectedUrlMatches, true);
    assert.equal(health.webhook.pendingUpdateCount, 3);
    assert.equal((await adapter.sendTestMessage()).chatId, CHAT_ID);
    await assert.rejects(() => adapter.sendTestMessage({ chatId: "77" }), (error) => error.code === "chat_not_allowed");
    assert.equal(client.calls.filter((entry) => entry.method === "sendMessage").length, 1);
    await adapter.close();
  });
});

describe("Telegram webhook HTTP boundary", () => {
  it("enforces JSON, method, secret, body, rate, and safe ready-health behavior", async () => {
    const runtimeConfig = resolveRuntimeConfig({ env: env({ TELEGRAM_WEBHOOK_BODY_LIMIT_BYTES: "1024" }) });
    const client = new FixtureTelegramClient({ webhook: { url: runtimeConfig.telegram.webhookPublicUrl } });
    const adapter = new TelegramAdminAdapter({ config: runtimeConfig.telegram, client });
    const service = createTelegramAdminService({ adapter, config: runtimeConfig.telegram });
    const { baseUrl, server } = await startTelegramServer(service, runtimeConfig);

    const accepted = await fetch(`${baseUrl}/api/integrations/telegram/admin/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": SECRET },
      body: JSON.stringify(update()),
    });
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), { accepted: true, handled: true });

    const badSecret = await fetch(`${baseUrl}/api/integrations/telegram/admin/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "wrong" },
      body: JSON.stringify({ ...update(), update_id: "101" }),
    });
    assert.equal(badSecret.status, 401);
    assert.equal((await badSecret.json()).error.code, "webhook_secret_invalid");

    const wrongContent = await fetch(`${baseUrl}/api/integrations/telegram/admin/webhook`, {
      method: "POST",
      headers: { "content-type": "text/plain", "x-telegram-bot-api-secret-token": SECRET },
      body: JSON.stringify({ ...update(), update_id: "102" }),
    });
    assert.equal(wrongContent.status, 415);

    const tooLarge = await fetch(`${baseUrl}/api/integrations/telegram/admin/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": SECRET },
      body: JSON.stringify({ ...update(), update_id: "103", message: { ...update().message, text: "x".repeat(2_000) } }),
    });
    assert.equal(tooLarge.status, 413);

    const wrongMethod = await fetch(`${baseUrl}/api/integrations/telegram/admin/webhook`, { method: "GET" });
    assert.equal(wrongMethod.status, 405);

    const ready = await fetch(`${baseUrl}/api/health/ready`);
    const readyBody = await ready.json();
    assert.equal(readyBody.telegram.status, "healthy");
    assert.equal("botIdSafe" in readyBody.telegram, false);
    assert.equal(client.calls.filter((entry) => entry.method === "sendMessage").length, 0);
    await service.close();
    await stopServer(server);
  });
});
