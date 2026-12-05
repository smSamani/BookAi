import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { resolveTelegramAdminConfig } from "../config/telegram.js";
import { TelegramAdminAdapter } from "../integrations/telegram/adapter.js";
import { createTelegramAdminReplyService } from "../services/telegramAdminReplyService.js";

const CHAT_ID = "-1001234567890";
const USER_ID = "9007199254740991";

function config(overrides = {}) {
  return resolveTelegramAdminConfig({
    env: {
      NODE_ENV: "test",
      TELEGRAM_ADMIN_BOT_ENABLED: "true",
      TELEGRAM_ADMIN_BOT_TOKEN: "123456789:fixture-token",
      TELEGRAM_WEBHOOK_SECRET_TOKEN: "fixture-telegram-secret-token",
      TELEGRAM_ALLOWED_USER_IDS: USER_ID,
      TELEGRAM_ALLOWED_CHAT_IDS: CHAT_ID,
      TELEGRAM_TEST_CHAT_ID: CHAT_ID,
      TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED: "true",
      TELEGRAM_ESCALATION_CHAT_ID: CHAT_ID,
      ...overrides,
    },
  });
}

function buildAdapter(telegramConfig) {
  return new TelegramAdminAdapter({
    config: telegramConfig,
    client: {
      async getMe() { return { id: USER_ID, isBot: true }; },
      async getWebhookInfo() { return { url: "", pendingUpdateCount: 0, allowedUpdates: ["message"] }; },
    },
  });
}

function payload({ text = "Approved answer", chatId = CHAT_ID, userId = USER_ID, replyTo = 9001 } = {}) {
  return {
    update_id: "7001",
    message: {
      message_id: 8001,
      date: 1_760_000_000,
      text,
      from: { id: userId, is_bot: false },
      chat: { id: chatId, type: "private" },
      ...(replyTo === null ? {} : { reply_to_message: { message_id: replyTo } }),
    },
  };
}

describe("P7-T05 Telegram admin reply service boundary", () => {
  test("ignores ordinary authorized admin messages and requires reply-to correlation", async () => {
    const telegramConfig = config();
    const telegramAdapter = buildAdapter(telegramConfig);
    let calls = 0;
    const service = createTelegramAdminReplyService({
      config: telegramConfig,
      adapter: telegramAdapter,
      repository: { async acceptAdminAnswer() { calls += 1; return { outcome: "accepted" }; } },
    });
    const normalized = telegramAdapter.normalizeUpdate(payload({ replyTo: null }));
    assert.deepEqual(await service.handleAuthorizedUpdate(normalized), { handled: false, outcome: "not_a_reply" });
    assert.equal(calls, 0);
    telegramAdapter.close();
  });

  test("fails closed when escalation notifications are disabled", async () => {
    const telegramConfig = config({ TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED: "false" });
    const telegramAdapter = buildAdapter(telegramConfig);
    let calls = 0;
    const service = createTelegramAdminReplyService({
      config: telegramConfig,
      adapter: telegramAdapter,
      repository: { async acceptAdminAnswer() { calls += 1; return { outcome: "accepted" }; } },
    });
    const normalized = telegramAdapter.normalizeUpdate(payload());
    assert.deepEqual(await service.handleAuthorizedUpdate(normalized), { handled: true, outcome: "disabled" });
    assert.equal(calls, 0);
    telegramAdapter.close();
  });

  test("normalizes only bounded answer text and never forwards raw provider payload", async () => {
    const telegramConfig = config();
    const telegramAdapter = buildAdapter(telegramConfig);
    let command;
    const service = createTelegramAdminReplyService({
      config: telegramConfig,
      adapter: telegramAdapter,
      repository: {
        async acceptAdminAnswer(value) {
          command = value;
          return { outcome: "accepted" };
        },
      },
      clock: () => new Date("2026-08-11T12:00:00.000Z"),
    });
    const normalized = telegramAdapter.normalizeUpdate(payload({ text: "  It is safe.\r\nPlease proceed.  " }));
    const result = await service.handleAuthorizedUpdate(normalized);
    assert.equal(result.outcome, "accepted");
    assert.equal(command.answerText, "It is safe.\nPlease proceed.");
    assert.equal(command.externalChatId, CHAT_ID);
    assert.equal(command.externalUserId, USER_ID);
    assert.equal("payload" in command, false);
    assert.equal("rawUpdate" in command, false);
    telegramAdapter.close();
  });

  test("does not let usernames, wrong chats, or unknown users authorize an answer", async () => {
    const telegramConfig = config();
    const telegramAdapter = buildAdapter(telegramConfig);
    const service = createTelegramAdminReplyService({
      config: telegramConfig,
      adapter: telegramAdapter,
      repository: { async acceptAdminAnswer() { throw new Error("must not be called"); } },
    });
    const wrongChat = telegramAdapter.normalizeUpdate(payload({ chatId: "77" }));
    assert.equal((await service.handleAuthorizedUpdate(wrongChat)).outcome, "unauthorized");
    const wrongUser = telegramAdapter.normalizeUpdate(payload({ userId: "88" }));
    assert.equal((await service.handleAuthorizedUpdate(wrongUser)).outcome, "unauthorized");
    telegramAdapter.close();
  });

  test("rejects empty, oversized, or control-bearing answer content", async () => {
    const telegramConfig = config();
    const telegramAdapter = buildAdapter(telegramConfig);
    let calls = 0;
    const service = createTelegramAdminReplyService({
      config: telegramConfig,
      adapter: telegramAdapter,
      repository: { async acceptAdminAnswer() { calls += 1; return { outcome: "accepted" }; } },
    });
    const empty = await service.handleAuthorizedUpdate({
      ...telegramAdapter.normalizeUpdate(payload({ text: "x" })),
      text: "   ",
    });
    assert.equal(empty.outcome, "invalid_answer");
    const oversized = await service.handleAuthorizedUpdate({
      ...telegramAdapter.normalizeUpdate(payload({ text: "x" })),
      text: "x".repeat(4_001),
    });
    assert.equal(oversized.outcome, "invalid_answer");
    const control = await service.handleAuthorizedUpdate({
      ...telegramAdapter.normalizeUpdate(payload({ text: "x" })),
      text: "bad\u0001answer",
    });
    assert.equal(control.outcome, "invalid_answer");
    assert.equal(calls, 0);
    telegramAdapter.close();
  });
});
