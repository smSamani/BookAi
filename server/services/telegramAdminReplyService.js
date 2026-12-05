import { createHash } from "node:crypto";
import { telegramAdminUpdateSchema } from "../integrations/telegram/contracts.js";

const ANSWER_MAX_LENGTH = 4_000;
const FORBIDDEN_TEXT_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;

function normalizeAnswer(value) {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFC").replace(/\r\n?/gu, "\n").trim();
  if (!normalized || normalized.length > ANSWER_MAX_LENGTH || FORBIDDEN_TEXT_CONTROL.test(normalized)) return null;
  return normalized;
}

function fingerprint(value) {
  return createHash("sha256").update(`telegram-admin-answer-v1\0${value}`, "utf8").digest("hex");
}

function safeHash(value) {
  return `sha256:${createHash("sha256").update(`telegram-admin-id:${value}`, "utf8").digest("hex").slice(0, 16)}`;
}

function isExpectedConflict(error) {
  return error?.code === "repository_conflict"
    && ["answer_update_conflict", "answer_message_conflict", "answer_ticket_conflict"].includes(error.details?.reason);
}

export function createTelegramAdminReplyService({ config, adapter, repository, clock = () => new Date(), logger, onAnswerAccepted } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Telegram configuration is required.");
  if (!adapter || typeof adapter.isUserAllowed !== "function" || typeof adapter.isChatAllowed !== "function") {
    throw new TypeError("A Telegram authorization adapter is required.");
  }
  if (!repository || typeof repository.acceptAdminAnswer !== "function") {
    throw new TypeError("An escalation ticket answer repository is required.");
  }

  async function handleAuthorizedUpdate(rawUpdate) {
    const update = telegramAdminUpdateSchema.parse(rawUpdate);
    if (!update.replyToMessageId) return Object.freeze({ handled: false, outcome: "not_a_reply" });
    if (config.escalationNotificationsEnabled !== true || !config.escalationChatId) {
      return Object.freeze({ handled: true, outcome: "disabled" });
    }
    if (update.isBot || !adapter.isUserAllowed(update.userId) || !adapter.isChatAllowed(update.chatId) || update.chatId !== config.escalationChatId) {
      logger?.info?.({
        event: "telegram_admin_reply_ignored",
        reason: "authorization",
        userHash: safeHash(update.userId),
        chatHash: safeHash(update.chatId),
      });
      return Object.freeze({ handled: true, outcome: "unauthorized" });
    }
    const answerText = normalizeAnswer(update.text);
    if (!answerText) return Object.freeze({ handled: true, outcome: "invalid_answer" });
    const now = clock();
    const createdAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
    try {
      const result = await repository.acceptAdminAnswer({
        replyToMessageId: update.replyToMessageId,
        externalUpdateId: update.updateId,
        externalChatId: update.chatId,
        externalMessageId: update.messageId,
        externalUserId: update.userId,
        answerText,
        answerFingerprint: fingerprint(answerText),
        createdAt,
      });
      logger?.info?.({
        event: "telegram_admin_reply_processed",
        outcome: result.outcome,
        userHash: safeHash(update.userId),
        chatHash: safeHash(update.chatId),
      });
      if (typeof onAnswerAccepted === "function" && result.answer) {
        try {
          await onAnswerAccepted({ answer: result.answer, outcome: result.outcome });
        } catch (error) {
          logger?.warn?.({
            event: "telegram_admin_reply_delivery_schedule_deferred",
            outcome: result.outcome,
            failureCategory: typeof error?.code === "string" ? error.code.toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 100) : "delivery_schedule_failed",
          });
        }
      }
      return Object.freeze({ handled: true, outcome: result.outcome });
    } catch (error) {
      if (isExpectedConflict(error)) {
        logger?.info?.({
          event: "telegram_admin_reply_conflict",
          reason: error.details.reason,
          userHash: safeHash(update.userId),
          chatHash: safeHash(update.chatId),
        });
        return Object.freeze({ handled: true, outcome: "conflict" });
      }
      throw error;
    }
  }

  return Object.freeze({ handleAuthorizedUpdate });
}

export { normalizeAnswer as normalizeTelegramAdminAnswer };
