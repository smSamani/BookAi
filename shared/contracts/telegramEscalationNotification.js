import { z } from "zod";
import { isoTimestamp } from "./common.js";

export const TELEGRAM_NOTIFICATION_PROVIDER = "telegram";
export const TELEGRAM_NOTIFICATION_STATUSES = Object.freeze(["pending", "sending", "sent", "failed"]);
export const TELEGRAM_NOTIFICATION_KINDS = Object.freeze(["initial", "reminder"]);
export const TELEGRAM_NOTIFICATION_VERSION = "telegram-escalation-notification-v1";

const UUID = z.string().uuid();
const TELEGRAM_ID = z.string().regex(/^-?[0-9]+$/);
const nullableTimestamp = z.string().datetime({ offset: true }).nullable();
const nullableUuid = UUID.nullable();
const safeCode = z.string().regex(/^[a-z][a-z0-9_.-]{0,99}$/).nullable();

export const telegramEscalationNotificationSchema = z.strictObject({
  notificationId: UUID,
  ticketId: UUID,
  conversationId: UUID,
  provider: z.literal(TELEGRAM_NOTIFICATION_PROVIDER),
  kind: z.enum(TELEGRAM_NOTIFICATION_KINDS).default("initial"),
  reminderOrdinal: z.number().int().min(0).max(10).default(0),
  destinationChatId: TELEGRAM_ID,
  status: z.enum(TELEGRAM_NOTIFICATION_STATUSES),
  attemptCount: z.number().int().min(0).max(10),
  nextAttemptAt: nullableTimestamp,
  leaseToken: nullableUuid,
  leaseOwner: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/).nullable(),
  leaseAcquiredAt: nullableTimestamp,
  leaseExpiresAt: nullableTimestamp,
  externalChatId: TELEGRAM_ID.nullable(),
  externalMessageId: TELEGRAM_ID.nullable(),
  sentAt: nullableTimestamp,
  lastErrorCode: safeCode,
  lastErrorCategory: z.string().regex(/^[a-z][a-z0-9_.-]{0,49}$/).nullable(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
}).superRefine((notification, context) => {
  if ((notification.kind === "initial" && notification.reminderOrdinal !== 0)
    || (notification.kind === "reminder" && notification.reminderOrdinal < 1)) {
    context.addIssue({ code: "custom", path: ["reminderOrdinal"], message: "Notification kind and reminder ordinal do not match." });
  }
  if (notification.status === "sending" && (!notification.leaseToken || !notification.leaseOwner || !notification.leaseExpiresAt)) {
    context.addIssue({ code: "custom", path: ["status"], message: "Sending notifications require an active lease." });
  }
  if (notification.status === "sent" && (!notification.sentAt || !notification.externalChatId || !notification.externalMessageId)) {
    context.addIssue({ code: "custom", path: ["status"], message: "Sent notifications require provider correlation." });
  }
  if (notification.status !== "sending" && (notification.leaseToken || notification.leaseOwner || notification.leaseAcquiredAt || notification.leaseExpiresAt)) {
    context.addIssue({ code: "custom", path: ["status"], message: "Only sending notifications may contain lease state." });
  }
});

export const telegramEscalationNotificationResultSchema = z.strictObject({
  notificationVersion: z.literal(TELEGRAM_NOTIFICATION_VERSION),
  notificationId: UUID.nullable(),
  ticketId: UUID,
  conversationId: UUID,
  outcome: z.enum(["disabled", "scheduled", "duplicate", "busy", "not_due", "sent", "already_sent", "failed", "ignored"]),
  notificationStatus: z.enum(TELEGRAM_NOTIFICATION_STATUSES).nullable(),
  ticketStatus: z.string().regex(/^[a-z][a-z0-9_.-]{0,49}$/).nullable(),
  providerMessageId: TELEGRAM_ID.nullable(),
  errorCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/).nullable(),
});

export function validateTelegramEscalationNotification(value) {
  return telegramEscalationNotificationSchema.parse(value);
}

export function validateTelegramEscalationNotificationResult(value) {
  return telegramEscalationNotificationResultSchema.parse(value);
}

export const TELEGRAM_ADMIN_ANSWER_VERSION = "escalation-admin-answer-v1";

const TELEGRAM_ANSWER_TEXT = z.string()
  .min(1)
  .max(4_000)
  .refine((value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value), "Answer contains forbidden control characters.");
const POSITIVE_TELEGRAM_ID = z.string().regex(/^[0-9]+$/);
const ANSWER_FINGERPRINT = z.string().regex(/^[a-f0-9]{64}$/);

export const telegramAdminAnswerSchema = z.strictObject({
  answerId: UUID,
  ticketId: UUID,
  conversationId: UUID,
  notificationId: UUID,
  source: z.literal("telegram_admin"),
  provider: z.literal(TELEGRAM_NOTIFICATION_PROVIDER),
  telegramUpdateId: POSITIVE_TELEGRAM_ID,
  telegramChatId: TELEGRAM_ID,
  telegramMessageId: POSITIVE_TELEGRAM_ID,
  telegramReplyToMessageId: POSITIVE_TELEGRAM_ID,
  telegramUserId: POSITIVE_TELEGRAM_ID,
  normalizedAnswer: TELEGRAM_ANSWER_TEXT,
  answerVersion: z.literal(TELEGRAM_ADMIN_ANSWER_VERSION),
  answerFingerprint: ANSWER_FINGERPRINT,
  createdAt: isoTimestamp,
});

export function validateTelegramAdminAnswer(value) {
  return telegramAdminAnswerSchema.parse(value);
}
