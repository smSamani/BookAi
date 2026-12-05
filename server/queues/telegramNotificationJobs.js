import { QUEUE_NAMES } from "./names.js";
import { isUuid } from "../repositories/postgres/messagingValidation.js";

const ACTIVE_STATES = new Set(["waiting", "active", "delayed", "prioritized", "paused"]);
const JOB_NAME = "send-telegram-escalation-notification";

function assertNotificationId(value) {
  if (!isUuid(value)) throw new TypeError("Telegram notification job IDs must be UUIDs.");
  return value.toLowerCase();
}

export function telegramNotificationJobId(notificationId) {
  return `telegram-notification-${assertNotificationId(notificationId)}`;
}

export function parseTelegramNotificationJobData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 1) return undefined;
  if (!isUuid(data.notificationId)) return undefined;
  return data.notificationId.toLowerCase();
}

export async function enqueueTelegramNotificationJob({ queueRuntime, notificationId, maxAttempts = 3, retryBaseDelayMs = 1_000, delay = 0 } = {}) {
  if (!queueRuntime || typeof queueRuntime.addJob !== "function" || typeof queueRuntime.getQueue !== "function") {
    throw new TypeError("A queue runtime is required for Telegram notification jobs.");
  }
  const id = assertNotificationId(notificationId);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new TypeError("Telegram notification attempts are invalid.");
  if (!Number.isInteger(retryBaseDelayMs) || retryBaseDelayMs < 100 || retryBaseDelayMs > 60_000) throw new TypeError("Telegram notification backoff is invalid.");
  if (!Number.isInteger(delay) || delay < 0 || delay > 600_000) throw new TypeError("Telegram notification delay is invalid.");
  const jobId = telegramNotificationJobId(id);
  const queue = queueRuntime.getQueue(QUEUE_NAMES.telegramNotification);
  const existing = await queue.getJob(jobId);
  if (existing) {
    const state = await existing.getState().catch(() => "unknown");
    if (ACTIVE_STATES.has(state)) return { enqueued: false, duplicate: true, state, jobId };
    await existing.remove().catch((error) => {
      if (error?.code === "JobNotInQueue" || /active|locked/i.test(String(error?.message || ""))) return undefined;
      throw error;
    });
  }
  try {
    const job = await queueRuntime.addJob(
      QUEUE_NAMES.telegramNotification,
      JOB_NAME,
      { notificationId: id },
      {
        jobId,
        attempts: maxAttempts,
        backoff: { type: "exponential", delay: retryBaseDelayMs },
        ...(delay > 0 ? { delay } : {}),
      },
    );
    return { enqueued: true, duplicate: false, state: "waiting", jobId, job };
  } catch (error) {
    const raced = await queue.getJob(jobId).catch(() => undefined);
    if (raced) {
      const state = await raced.getState().catch(() => "unknown");
      if (ACTIVE_STATES.has(state)) return { enqueued: false, duplicate: true, state, jobId };
    }
    throw error;
  }
}

export { JOB_NAME as TELEGRAM_NOTIFICATION_JOB_NAME };
