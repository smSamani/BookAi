import { randomUUID } from "node:crypto";
import { redactSensitiveText } from "../security/redaction.js";
import { telegramSendResultSchema } from "../integrations/telegram/contracts.js";
import { isTelegramAdapterError } from "../integrations/telegram/errors.js";
import { enqueueTelegramNotificationJob } from "../queues/telegramNotificationJobs.js";
import {
  TELEGRAM_NOTIFICATION_VERSION,
  validateTelegramEscalationNotificationResult,
} from "../../shared/contracts/telegramEscalationNotification.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TRANSIENT_TELEGRAM_CODES = new Set(["provider_timeout", "provider_unavailable", "provider_rate_limited"]);
const MAX_MESSAGE_LENGTH = 4_096;
const MAX_QUESTION_LENGTH = 1_800;

function uuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_INPUT_INVALID", `${field} is invalid.`, { retryable: false });
  return value.toLowerCase();
}

function nowIso(clock, value) {
  const candidate = value === undefined ? clock() : value;
  const date = candidate instanceof Date ? candidate : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_INPUT_INVALID", "The notification timestamp is invalid.", { retryable: false });
  return date.toISOString();
}

function errorCode(error, fallback = "notification_failed") {
  const raw = String(error?.code || fallback).trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,99}$/.test(raw) ? raw : fallback;
}

function errorCategory(error, fallback = "permanent") {
  const raw = String(error?.category || fallback).trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,49}$/.test(raw) ? raw : fallback;
}

function safeErrorCode(error, fallback = "TELEGRAM_ESCALATION_NOTIFICATION_FAILED") {
  const code = String(error?.code || fallback).trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  return /^[A-Z][A-Z0-9_]{1,79}$/.test(code) ? code : fallback;
}

function retryableTelegramError(error) {
  return Boolean(error?.retryable) || TRANSIENT_TELEGRAM_CODES.has(error?.code);
}

function boundedQuestion(value) {
  const redacted = redactSensitiveText(String(value || ""))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu, "[redacted email]")
    .replace(/(?<![A-Za-z0-9])\+?[0-9][0-9 ().-]{6,}[0-9](?![A-Za-z0-9])/g, "[redacted phone]")
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!redacted) return "[question text unavailable]";
  return redacted.slice(0, MAX_QUESTION_LENGTH);
}

function customerQuestion(context) {
  const messages = Array.isArray(context?.messages) ? context.messages : [];
  const customerMessages = messages
    .filter((entry) => entry?.message?.direction === "inbound" && entry?.message?.senderType === "customer")
    .sort((left, right) => Number(left.position || 0) - Number(right.position || 0));
  const text = customerMessages
    .map((entry) => entry?.message?.body)
    .filter((value) => typeof value === "string" && value.trim())
    .join("\n");
  return boundedQuestion(text);
}

function notificationText(ticket, context) {
  const question = customerQuestion(context);
  const quotedQuestion = question.split("\n").map((line) => `> ${line}`).join("\n");
  const category = ticket.category.replace(/_/g, " ");
  const language = ticket.safeContext?.language || "unknown";
  const text = [
    "New BookAi escalation",
    "",
    `Ticket: ${ticket.ticketId}`,
    `Category: ${category}`,
    `Language: ${language}`,
    `Created: ${ticket.createdAt}`,
    "",
    "Customer question (untrusted text):",
    quotedQuestion,
  ].join("\n");
  return text.slice(0, MAX_MESSAGE_LENGTH);
}

function reminderText(ticket, reminderOrdinal) {
  const category = ticket.category.replace(/_/g, " ");
  return [
    "BookAi escalation reminder",
    "",
    `Ticket: ${ticket.ticketId}`,
    `Category: ${category}`,
    `Waiting since: ${ticket.notifiedAt || ticket.createdAt}`,
    `Reminder: ${reminderOrdinal}`,
  ].join("\n").slice(0, MAX_MESSAGE_LENGTH);
}

function mapRepositoryError(error) {
  if (error instanceof TelegramEscalationNotificationError) return error;
  const retryable = ["repository_connection_error", "repository_unavailable"].includes(error?.code);
  return new TelegramEscalationNotificationError(
    retryable ? "TELEGRAM_ESCALATION_NOTIFICATION_PERSISTENCE_UNAVAILABLE" : "TELEGRAM_ESCALATION_NOTIFICATION_PERSISTENCE_FAILED",
    "Telegram escalation notification persistence failed.",
    { retryable, cause: error },
  );
}

export class TelegramEscalationNotificationError extends Error {
  constructor(code, message = "The Telegram escalation notification failed.", { retryable = false, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "TelegramEscalationNotificationError";
    this.code = /^TELEGRAM_ESCALATION_NOTIFICATION_[A-Z0-9_]{2,79}$/.test(code)
      ? code
      : "TELEGRAM_ESCALATION_NOTIFICATION_FAILED";
    this.retryable = Boolean(retryable);
    this.category = this.retryable ? "transient" : "permanent";
  }
}

class TelegramEscalationNotificationRetryableError extends TelegramEscalationNotificationError {
  constructor(message, options = {}) {
    super("TELEGRAM_ESCALATION_NOTIFICATION_RETRYABLE", message, { ...options, retryable: true });
    this.name = "TelegramEscalationNotificationRetryableError";
  }
}

function result({ notification, ticketId, conversationId, outcome, ticketStatus = null, providerMessageId = null, errorCodeValue = null }) {
  return validateTelegramEscalationNotificationResult({
    notificationVersion: TELEGRAM_NOTIFICATION_VERSION,
    notificationId: notification?.notificationId || null,
    ticketId,
    conversationId,
    outcome,
    notificationStatus: notification?.status || null,
    ticketStatus,
    providerMessageId,
    errorCode: errorCodeValue,
  });
}

export function createTelegramEscalationNotificationService({
  config,
  notificationRepository,
  escalationService,
  telegramNotifier,
  normalizedTurnRepository,
  authorizeSource = async () => true,
  queueRuntime,
  logger,
  clock = () => new Date(),
  workerOwner = `telegram-notifier-${process.pid}`,
} = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Telegram configuration is required.");
  if (!notificationRepository || typeof notificationRepository.createOrGetNotification !== "function") throw new TypeError("A Telegram notification repository is required.");
  if (!escalationService || typeof escalationService.getTicket !== "function" || typeof escalationService.transitionTicket !== "function") throw new TypeError("The escalation service is required.");
  if (!telegramNotifier || typeof telegramNotifier.sendEscalationNotification !== "function") throw new TypeError("A Telegram escalation notifier is required.");
  if (!normalizedTurnRepository || typeof normalizedTurnRepository.loadContext !== "function") throw new TypeError("A normalized turn repository is required.");
  if (!queueRuntime || typeof queueRuntime.addJob !== "function" || typeof queueRuntime.getQueue !== "function") throw new TypeError("A queue runtime is required.");

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function loadTicket(notification) {
    const ticket = await escalationService.getTicket({ ticketId: notification.ticketId, conversationId: notification.conversationId });
    if (!ticket) throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_TICKET_NOT_FOUND", "The escalation ticket was not found.", { retryable: false });
    if (ticket.conversationId !== notification.conversationId) throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_OWNERSHIP_MISMATCH", "The escalation ticket ownership is invalid.", { retryable: false });
    return ticket;
  }

  async function ensureTicketNotified(notification, ticket) {
    if (ticket.status !== "pending") return ticket;
    try {
      await escalationService.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        expectedStateVersion: ticket.stateVersion,
        action: "mark_notified",
        operationId: randomUUID(),
        requestedAt: nowIso(clock),
      });
    } catch (cause) {
      const current = await escalationService.getTicket({ ticketId: ticket.ticketId, conversationId: ticket.conversationId }).catch(() => null);
      if (current?.status === "notified") return current;
      throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_TICKET_TRANSITION_FAILED", "The escalation ticket could not be marked notified.", { retryable: true, cause });
    }
    return escalationService.getTicket({ ticketId: notification.ticketId, conversationId: notification.conversationId });
  }

  async function schedule({ ticketId, conversationId, createdAt } = {}) {
    const ticket = uuid(ticketId, "ticketId");
    const conversation = uuid(conversationId, "conversationId");
    if (config.escalationNotificationsEnabled !== true) {
      return result({ ticketId: ticket, conversationId: conversation, outcome: "disabled", errorCodeValue: "TELEGRAM_ESCALATION_NOTIFICATION_DISABLED" });
    }
    let created;
    try {
      created = await notificationRepository.createOrGetNotification({
        ticketId: ticket,
        conversationId: conversation,
        destinationChatId: config.escalationChatId,
        createdAt: nowIso(clock, createdAt),
      });
    } catch (cause) {
      const mapped = mapRepositoryError(cause);
      log("warn", "telegram_escalation_notification_persistence_failed", { ticketId: ticket, conversationId: conversation, errorCode: mapped.code });
      return result({ ticketId: ticket, conversationId: conversation, outcome: "failed", errorCodeValue: safeErrorCode(mapped) });
    }
    if (!created.notification) {
      return result({ ticketId: ticket, conversationId: conversation, outcome: "ignored", ticketStatus: created.ticketStatus });
    }
    const notification = created.notification;
    if (notification.status === "sent") {
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "already_sent", ticketStatus: created.ticketStatus, providerMessageId: notification.externalMessageId });
    }
    if (notification.status === "failed") {
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "failed", ticketStatus: created.ticketStatus, errorCodeValue: "TELEGRAM_ESCALATION_NOTIFICATION_PREVIOUSLY_FAILED" });
    }
    try {
      await enqueueTelegramNotificationJob({
        queueRuntime,
        notificationId: notification.notificationId,
        maxAttempts: config.notificationMaxAttempts,
        retryBaseDelayMs: config.notificationRetryBaseDelayMs,
      });
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: created.outcome === "created" ? "scheduled" : "duplicate", ticketStatus: created.ticketStatus });
    } catch (cause) {
      const mapped = mapRepositoryError(cause);
      log("warn", "telegram_escalation_notification_queue_failed", { ticketId: ticket, conversationId: conversation, notificationId: notification.notificationId, errorCode: safeErrorCode(mapped) });
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "failed", ticketStatus: created.ticketStatus, errorCodeValue: "TELEGRAM_ESCALATION_NOTIFICATION_QUEUE_FAILED" });
    }
  }

  async function scheduleReminder({ ticketId, conversationId, reminderOrdinal, createdAt } = {}) {
    const ticket = uuid(ticketId, "ticketId");
    const conversation = uuid(conversationId, "conversationId");
    if (config.escalationNotificationsEnabled !== true) {
      return result({ ticketId: ticket, conversationId: conversation, outcome: "disabled", errorCodeValue: "TELEGRAM_ESCALATION_NOTIFICATION_DISABLED" });
    }
    if (typeof notificationRepository.createOrGetReminder !== "function") {
      return result({ ticketId: ticket, conversationId: conversation, outcome: "failed", errorCodeValue: "TELEGRAM_ESCALATION_REMINDER_PERSISTENCE_UNAVAILABLE" });
    }
    let created;
    try {
      created = await notificationRepository.createOrGetReminder({
        ticketId: ticket,
        conversationId: conversation,
        destinationChatId: config.escalationChatId,
        reminderOrdinal,
        createdAt: nowIso(clock, createdAt),
      });
    } catch (cause) {
      const mapped = mapRepositoryError(cause);
      log("warn", "telegram_escalation_reminder_persistence_failed", { ticketId: ticket, conversationId: conversation, errorCode: mapped.code });
      return result({ ticketId: ticket, conversationId: conversation, outcome: "failed", errorCodeValue: safeErrorCode(mapped, "TELEGRAM_ESCALATION_REMINDER_PERSISTENCE_FAILED") });
    }
    if (!created.notification) {
      return result({ ticketId: ticket, conversationId: conversation, outcome: "ignored", ticketStatus: created.ticketStatus });
    }
    const notification = created.notification;
    if (notification.status === "sent") {
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "already_sent", ticketStatus: created.ticketStatus, providerMessageId: notification.externalMessageId });
    }
    if (notification.status === "failed") {
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "failed", ticketStatus: created.ticketStatus, errorCodeValue: "TELEGRAM_ESCALATION_REMINDER_PREVIOUSLY_FAILED" });
    }
    try {
      await enqueueTelegramNotificationJob({
        queueRuntime,
        notificationId: notification.notificationId,
        maxAttempts: config.notificationMaxAttempts,
        retryBaseDelayMs: config.notificationRetryBaseDelayMs,
      });
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: created.outcome === "created" ? "scheduled" : "duplicate", ticketStatus: created.ticketStatus });
    } catch (cause) {
      log("warn", "telegram_escalation_reminder_queue_failed", { ticketId: ticket, conversationId: conversation, notificationId: notification.notificationId, errorCode: safeErrorCode(cause, "TELEGRAM_ESCALATION_REMINDER_QUEUE_FAILED") });
      return result({ notification, ticketId: ticket, conversationId: conversation, outcome: "failed", ticketStatus: created.ticketStatus, errorCodeValue: "TELEGRAM_ESCALATION_REMINDER_QUEUE_FAILED" });
    }
  }

  async function process(notificationId) {
    const id = uuid(notificationId, "notificationId");
    let current;
    try {
      current = await notificationRepository.findById(id);
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
    if (!current) throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_NOT_FOUND", "The Telegram notification was not found.", { retryable: false });
    if (config.escalationNotificationsEnabled !== true) {
      return result({ notification: current, ticketId: current.ticketId, conversationId: current.conversationId, outcome: "disabled" });
    }
    const kind = current.kind || "initial";
    if (current.status === "sent") {
      const ticket = await loadTicket(current);
      const notified = kind === "initial" ? await ensureTicketNotified(current, ticket) : ticket;
      return result({ notification: current, ticketId: current.ticketId, conversationId: current.conversationId, outcome: "already_sent", ticketStatus: notified?.status || ticket.status, providerMessageId: current.externalMessageId });
    }
    if (current.status === "failed") {
      const ticket = await loadTicket(current);
      return result({ notification: current, ticketId: current.ticketId, conversationId: current.conversationId, outcome: "failed", ticketStatus: ticket.status, errorCodeValue: "TELEGRAM_ESCALATION_NOTIFICATION_PREVIOUSLY_FAILED" });
    }

    let claimed;
    try {
      claimed = await notificationRepository.claimNotification({
        notificationId: id,
        workerOwner,
        now: nowIso(clock),
        leaseDurationMs: config.notificationLeaseDurationMs,
        maxAttempts: config.notificationMaxAttempts,
      });
    } catch (cause) {
      throw mapRepositoryError(cause);
    }
    if (["busy", "not_due", "failed", "exhausted", "ineligible"].includes(claimed.outcome)) {
      const ticket = await loadTicket(claimed.notification);
      const outcome = claimed.outcome === "exhausted"
        ? "failed"
        : claimed.outcome === "ineligible" ? "ignored" : claimed.outcome;
      return result({ notification: claimed.notification, ticketId: claimed.notification.ticketId, conversationId: claimed.notification.conversationId, outcome, ticketStatus: claimed.ticketStatus || ticket.status, errorCodeValue: claimed.outcome === "exhausted" ? "TELEGRAM_ESCALATION_NOTIFICATION_ATTEMPTS_EXHAUSTED" : null });
    }
    if (claimed.outcome === "already_sent") {
      const ticket = await loadTicket(claimed.notification);
      const notified = (claimed.notification.kind || "initial") === "initial" ? await ensureTicketNotified(claimed.notification, ticket) : ticket;
      return result({ notification: claimed.notification, ticketId: claimed.notification.ticketId, conversationId: claimed.notification.conversationId, outcome: "already_sent", ticketStatus: notified?.status || ticket.status, providerMessageId: claimed.notification.externalMessageId });
    }

    const notification = claimed.notification;
    let ticket;
    try {
      ticket = await loadTicket(notification);
      const scope = {conversationId:ticket.conversationId,normalizedTurnId:ticket.sourceTurnId};
      if (!await authorizeSource(scope)) {
        throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_SOURCE_UNAVAILABLE","The trusted source is unavailable.",{retryable:false});
      }
      let text;
      if ((notification.kind || "initial") === "reminder") {
        text = reminderText(ticket, notification.reminderOrdinal);
      } else {
        const context = await normalizedTurnRepository.loadContext(ticket.sourceTurnId);
        if (!context?.turn || context.turn.id !== ticket.sourceTurnId || context.turn.conversationId !== ticket.conversationId) {
          throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_SOURCE_UNAVAILABLE", "The trusted source turn is unavailable.", { retryable: false });
        }
        text = notificationText(ticket, context);
      }
      if (!await authorizeSource(scope)) {
        throw new TelegramEscalationNotificationError("TELEGRAM_ESCALATION_NOTIFICATION_SOURCE_UNAVAILABLE","The trusted source is unavailable.",{retryable:false});
      }
      const providerResult = telegramSendResultSchema.parse(await telegramNotifier.sendEscalationNotification({ text }));
      const stored = await notificationRepository.markSent({
        notificationId: notification.notificationId,
        leaseToken: notification.leaseToken,
        externalChatId: providerResult.chatId,
        externalMessageId: providerResult.messageId,
        sentAt: nowIso(clock),
      });
      const notified = (notification.kind || "initial") === "initial" ? await ensureTicketNotified(stored.notification, ticket) : ticket;
      log("info", "telegram_escalation_notification_sent", {
        notificationId: notification.notificationId,
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        notificationKind: notification.kind || "initial",
        ticketStatus: notified?.status || "notified",
      });
      return result({ notification: stored.notification, ticketId: ticket.ticketId, conversationId: ticket.conversationId, outcome: "sent", ticketStatus: notified?.status || "notified", providerMessageId: stored.notification.externalMessageId });
    } catch (cause) {
      const transient = retryableTelegramError(cause);
      const safeCode = errorCode(cause, "notification_failed");
      const safeCategory = errorCategory(cause, transient ? "transient" : "permanent");
      const attempt = notification.attemptCount;
      if (transient && attempt < config.notificationMaxAttempts) {
        const delay = Math.min(60_000, config.notificationRetryBaseDelayMs * (2 ** Math.max(attempt - 1, 0)));
        const next = new Date(new Date(nowIso(clock)).getTime() + delay).toISOString();
        await notificationRepository.releaseForRetry({
          notificationId: notification.notificationId,
          leaseToken: notification.leaseToken,
          nextAttemptAt: next,
          errorCode: safeCode,
          errorCategory: safeCategory,
          now: nowIso(clock),
        });
        throw new TelegramEscalationNotificationRetryableError("Telegram notification delivery will be retried within the configured bound.", { cause });
      }
      const exhausted = transient && attempt >= config.notificationMaxAttempts;
      const terminal = exhausted
        ? await notificationRepository.releaseForRetry({
          notificationId: notification.notificationId,
          leaseToken: notification.leaseToken,
          errorCode: safeCode,
          errorCategory: "permanent",
          exhausted: true,
          now: nowIso(clock),
        })
        : await notificationRepository.markFailed({
          notificationId: notification.notificationId,
          leaseToken: notification.leaseToken,
          errorCode: safeCode,
          errorCategory: safeCategory,
          now: nowIso(clock),
        });
      log("warn", "telegram_escalation_notification_failed", {
        notificationId: notification.notificationId,
        ticketId: ticket?.ticketId || notification.ticketId,
        conversationId: notification.conversationId,
        errorCode: safeCode,
        terminal: true,
      });
      return result({ notification: terminal.notification, ticketId: notification.ticketId, conversationId: notification.conversationId, outcome: "failed", ticketStatus: ticket?.status || null, errorCodeValue: safeErrorCode(cause) });
    }
  }

  return Object.freeze({
    schedule,
    scheduleReminder,
    process,
    notificationVersion: TELEGRAM_NOTIFICATION_VERSION,
    buildNotificationText: notificationText,
    buildReminderText: reminderText,
    isTelegramAdapterError,
  });
}
