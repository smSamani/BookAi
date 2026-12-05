import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTelegramCustomerConfig } from "../config/telegramCustomer.js";
import { createTelegramCustomerAdapter } from "../integrations/telegram/customerAdapter.js";

const fixtureToken = "100001:" + "f".repeat(35);
const fixtureSecret = "fixture_customer_" + "x".repeat(32);
const env = {
  TELEGRAM_CUSTOMER_BOT_ENABLED: "true",
  TELEGRAM_CUSTOMER_BOT_TOKEN: fixtureToken,
  TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN: fixtureSecret,
};
const headers = { "x-telegram-bot-api-secret-token": fixtureSecret };
const update = (userId, messageId = 7, updateId = 1, text = "Synthetic booking inquiry") => ({
  update_id: updateId,
  message: { message_id: messageId, from: { id: userId, is_bot: false }, chat: { id: userId, type: "private" }, date: 1_800_000_000, text },
});
function create(fetchImpl = async () => { throw new Error("No network"); }) {
  return createTelegramCustomerAdapter({ config: resolveTelegramCustomerConfig({ env }), fetchImpl });
}
test("customer transport defaults disabled and refuses shared operator credentials", () => {
  assert.equal(resolveTelegramCustomerConfig({ env: {} }).enabled, false);
  assert.throws(() => resolveTelegramCustomerConfig({ env: { ...env, TELEGRAM_ADMIN_BOT_TOKEN: "100001:" + "a".repeat(35) } }), /different/);
  assert.throws(() => resolveTelegramCustomerConfig({ env: { ...env, TELEGRAM_WEBHOOK_SECRET_TOKEN: fixtureSecret } }), /different/);
  assert.throws(() => createTelegramCustomerAdapter({ config: resolveTelegramCustomerConfig({ env }) }), /explicitly configured/);
  assert.ok(!JSON.stringify(resolveTelegramCustomerConfig({ env })).includes(fixtureToken));
  assert.ok(!JSON.stringify(resolveTelegramCustomerConfig({ env })).includes(fixtureSecret));
});
test("private customer update is authenticated; stable message identities are chat-scoped", () => {
  const adapter = create();
  try {
    const a = adapter.acceptWebhook({ payload: update(200001), request: { headers } });
    const aReplay = adapter.acceptWebhook({ payload: update(200001), request: { headers } });
    const b = adapter.acceptWebhook({ payload: update(200002, 7, 2), request: { headers } });
    assert.equal(a.ignored, false);
    assert.equal(a.command, "text");
    assert.equal(a.eventId, aReplay.eventId);
    assert.equal(a.externalMessageId, aReplay.externalMessageId);
    assert.notEqual(a.externalMessageId, b.externalMessageId);
    assert.notEqual(a.senderExternalId, b.senderExternalId);
    assert.ok(!a.externalMessageId.includes("200001"));
    assert.throws(() => adapter.acceptWebhook({ payload: update(200001), request: { headers: {} } }), /authentication failed/);
    assert.throws(() => adapter.acceptWebhook({ payload: update(200001), request: { rawHeaders: ["X-Telegram-Bot-Api-Secret-Token", fixtureSecret, "X-Telegram-Bot-Api-Secret-Token", fixtureSecret] } }), /authentication failed/);
  } finally { adapter.close(); }
});
test("ignores groups, bot messages, forwards, and unsupported media; recognizes consent commands distinctly", () => {
  const adapter = create();
  try {
    const group = update(200001); group.message.chat.type = "group";
    const bot = update(200001); bot.message.from.is_bot = true;
    const forward = update(200001); forward.message.forward_origin = { type: "user" };
    const media = update(200001); delete media.message.text;
    for (const payload of [group, bot, forward, media]) assert.equal(adapter.acceptWebhook({ payload, request: { headers } }).ignored, true);
    for (const command of ["start", "consent", "stop"]) {
      assert.equal(adapter.acceptWebhook({ payload: update(200001, 8, 3, "/" + command), request: { headers } }).command, command);
    }
  } finally { adapter.close(); }
});
test("mock official sendMessage validates exact private recipient and does not retry", async () => {
  const calls = [];
  const adapter = create(async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 5, chat: { id: 200001 } } }), { status: 200, headers: { "content-type": "application/json" } });
  });
  try {
    const result = await adapter.sendText({ recipientTarget: "200001", text: "Synthetic response" });
    assert.equal(result.accepted, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.hostname, "api.telegram.org");
    assert.equal(calls[0].body.chat_id, "200001");
    await assert.rejects(() => adapter.sendText({ recipientTarget: "200002", text: "Synthetic response" }), (error) => error.code === "provider_invalid_response");
    assert.equal(calls.length, 2);
  } finally { adapter.close(); }
});

test("reply references are scoped to the same private chat and isolated between bots", () => {
  const adapter = create();
  const otherBot = createTelegramCustomerAdapter({
    config: resolveTelegramCustomerConfig({ env: { ...env, TELEGRAM_CUSTOMER_BOT_TOKEN: "100002:" + "g".repeat(35) } }),
    fetchImpl: async () => { throw new Error("No network"); },
  });
  try {
    const payload = update(200001, 8, 9);
    payload.message.reply_to_message = { message_id: 7, chat: { id: 200001, type: "private" } };
    const result = adapter.acceptWebhook({ payload, request: { headers } });
    const first = adapter.acceptWebhook({ payload: update(200001), request: { headers } });
    assert.equal(result.replyToExternalMessageId, first.externalMessageId);
    assert.notEqual(otherBot.acceptWebhook({ payload, request: { headers } }).senderExternalId, result.senderExternalId);
    payload.message.reply_to_message.chat.id = 200002;
    assert.equal(adapter.acceptWebhook({ payload, request: { headers } }).replyToExternalMessageId, undefined);
    assert.throws(() => adapter.acceptWebhook({ payload, request: { headers: { "x-telegram-bot-api-secret-token": "fixture_wrong" } } }), /authentication failed/);
  } finally { adapter.close(); otherBot.close(); }
});

test("provider failure is sanitized, ambiguous and not retried", async () => {
  let calls = 0;
  const adapter = create(async () => { calls += 1; throw new Error("synthetic provider failure"); });
  try {
    await assert.rejects(adapter.sendText({ recipientTarget: "200001", text: "Synthetic response" }), (error) => {
      assert.equal(error.code, "provider_unavailable");
      assert.equal(error.retryable, false);
      assert.ok(!JSON.stringify(error).includes(fixtureToken));
      return true;
    });
    assert.equal(calls, 1);
    await assert.rejects(adapter.sendText({ recipientTarget: "9007199254740992", text: "Fixture" }), /invalid/);
    assert.equal(calls, 1);
  } finally { adapter.close(); }
});
