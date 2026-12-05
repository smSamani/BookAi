import { randomUUID } from "node:crypto";
import {
  ESCALATION_TIME_POLICY_VERSION,
  evaluateEscalationTimePolicy,
} from "../../shared/contracts/escalationTimePolicy.js";

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The escalation time-policy clock must return a valid time.");
  return date;
}

function safeFailureCategory(error, fallback = "escalation_time_policy_failed") {
  const code = String(error?.code || "").trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,99}$/.test(code) ? code : fallback;
}

function disabledService() {
  return Object.freeze({
    enabled: false,
    policyVersion: ESCALATION_TIME_POLICY_VERSION,
    start: async () => false,
    close: async () => undefined,
    sweep: async () => ({ disabled: true, scanned: 0, remindersScheduled: 0, expired: 0 }),
    evaluateTicket: async () => ({ action: "none", reasonCode: "POLICY_DISABLED", policyVersion: ESCALATION_TIME_POLICY_VERSION, nextCheckAt: null, reminderOrdinal: null }),
    health: async () => ({ status: "disabled", enabled: false, policyVersion: ESCALATION_TIME_POLICY_VERSION, running: false }),
  });
}

export function createEscalationTimePolicyService({
  config,
  ticketRepository,
  notificationRepository,
  escalationService,
  telegramNotificationService,
  logger,
  clock = () => new Date(),
  workerOwner = `escalation-time-policy-${process.pid}`,
} = {}) {
  if (!config?.enabled) return disabledService();
  if (!ticketRepository || typeof ticketRepository.listActiveTicketsForTimePolicy !== "function") throw new TypeError("A time-policy ticket repository is required.");
  if (!notificationRepository || typeof notificationRepository.listForTicket !== "function") throw new TypeError("A time-policy notification repository is required.");
  if (!escalationService || typeof escalationService.transitionTicket !== "function") throw new TypeError("An escalation service is required.");
  if (!telegramNotificationService || typeof telegramNotificationService.scheduleReminder !== "function") throw new TypeError("A Telegram reminder service is required.");

  let running = false;
  let closed = false;
  let timer;
  let sweepInFlight;
  let lastSuccessfulSweep = null;
  let lastFailureCategory = null;
  let scanned = 0;
  let remindersScheduled = 0;
  let expirations = 0;
  let conflicts = 0;

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function evaluateTicket(ticket, now = nowDate(clock)) {
    const notifications = await notificationRepository.listForTicket({
      ticketId: ticket.ticketId,
      conversationId: ticket.conversationId,
    });
    const initialNotification = notifications.find((notification) => (notification.kind || "initial") === "initial") || null;
    const reminders = notifications.filter((notification) => notification.kind === "reminder");
    const policy = evaluateEscalationTimePolicy({
      ticket,
      initialNotification,
      reminders,
      now,
      config,
    });
    return Object.freeze({ policy, initialNotification, reminders, ticket });
  }

  async function expire(ticket, now) {
    try {
      const result = await escalationService.transitionTicket({
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        expectedStateVersion: ticket.stateVersion,
        action: "expire",
        operationId: randomUUID(),
        requestedAt: now.toISOString(),
      });
      if (!result.duplicate) expirations += 1;
      log("info", "escalation_ticket_expiry_evaluated", {
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        outcome: result.duplicate ? "duplicate" : "expired",
        policyVersion: ESCALATION_TIME_POLICY_VERSION,
      });
      return result;
    } catch (error) {
      if (error?.code === "ESCALATION_TICKET_VERSION_CONFLICT" || error?.code === "ESCALATION_TICKET_TRANSITION_INVALID") {
        conflicts += 1;
        log("info", "escalation_ticket_expiry_race", {
          ticketId: ticket.ticketId,
          conversationId: ticket.conversationId,
          failureCategory: safeFailureCategory(error, "expiry_race"),
        });
        return { outcome: "conflict" };
      }
      throw error;
    }
  }

  async function processTicket(ticket, now) {
    const evaluated = await evaluateTicket(ticket, now);
    if (evaluated.policy.action === "expire_due") {
      await expire(ticket, now);
      return { outcome: "expired", policy: evaluated.policy };
    }
    if (evaluated.policy.action === "reminder_due") {
      const result = await telegramNotificationService.scheduleReminder({
        ticketId: ticket.ticketId,
        conversationId: ticket.conversationId,
        reminderOrdinal: evaluated.policy.reminderOrdinal,
        createdAt: now.toISOString(),
      });
      if (["scheduled", "duplicate"].includes(result.outcome)) remindersScheduled += result.outcome === "scheduled" ? 1 : 0;
      return { outcome: result.outcome, policy: evaluated.policy, notification: result };
    }
    return { outcome: "none", policy: evaluated.policy };
  }

  async function sweep() {
    if (!running || closed) return { scanned: 0, remindersScheduled: 0, expired: 0, skipped: true };
    if (sweepInFlight) return sweepInFlight;
    sweepInFlight = (async () => {
      const now = nowDate(clock);
      let tickets;
      try {
        tickets = await ticketRepository.listActiveTicketsForTimePolicy({ limit: config.batchSize });
        let scheduled = 0;
        let expired = 0;
        for (const ticket of tickets) {
          try {
            const result = await processTicket(ticket, now);
            if (result.outcome === "scheduled") scheduled += 1;
            if (result.outcome === "expired") expired += 1;
          } catch (error) {
            lastFailureCategory = safeFailureCategory(error);
            log("warn", "escalation_time_policy_ticket_failed", {
              ticketId: ticket.ticketId,
              conversationId: ticket.conversationId,
              failureCategory: lastFailureCategory,
            });
          }
        }
        scanned += tickets.length;
        lastSuccessfulSweep = now.toISOString();
        lastFailureCategory = null;
        const summary = { scanned: tickets.length, remindersScheduled: scheduled, expired };
        log("info", "escalation_time_policy_sweep_complete", summary);
        return summary;
      } catch (error) {
        lastFailureCategory = safeFailureCategory(error);
        log("warn", "escalation_time_policy_sweep_failed", { failureCategory: lastFailureCategory });
        return { scanned: 0, remindersScheduled: 0, expired: 0, failureCategory: lastFailureCategory };
      }
    })().finally(() => {
      sweepInFlight = undefined;
    });
    return sweepInFlight;
  }

  async function start() {
    if (running) return true;
    if (closed) throw new Error("The escalation time-policy service is closed.");
    running = true;
    await sweep();
    timer = setInterval(() => { void sweep(); }, config.schedulerIntervalMs);
    timer.unref?.();
    return true;
  }

  async function close() {
    if (closed) return;
    closed = true;
    running = false;
    if (timer) clearInterval(timer);
    timer = undefined;
    if (sweepInFlight) await sweepInFlight;
  }

  return Object.freeze({
    enabled: true,
    policyVersion: ESCALATION_TIME_POLICY_VERSION,
    workerOwner,
    start,
    close,
    sweep,
    evaluateTicket,
    health: async () => ({
      status: running && !lastFailureCategory ? "healthy" : running ? "degraded" : "stopped",
      enabled: true,
      running,
      policyVersion: ESCALATION_TIME_POLICY_VERSION,
      lastSuccessfulSweep,
      lastFailureCategory,
      metrics: { scanned, remindersScheduled, expirations, conflicts },
    }),
  });
}
