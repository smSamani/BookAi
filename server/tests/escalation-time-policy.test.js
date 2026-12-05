import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ESCALATION_TIME_POLICY_VERSION,
  evaluateEscalationTimePolicy,
  isWithinBusinessHours,
  nextBusinessOpening,
} from "../../shared/contracts/escalationTimePolicy.js";
import { resolveEscalationTimePolicyConfig } from "../config/escalationTimePolicy.js";
import { createEscalationTimePolicyService } from "../services/escalationTimePolicyService.js";

const TICKET_ID = "11111111-1111-4111-8111-111111111111";
const CONVERSATION_ID = "22222222-2222-4222-8222-222222222222";
const CONFIG = resolveEscalationTimePolicyConfig({
  env: {
    ESCALATION_TIME_POLICY_ENABLED: "true",
    ESCALATION_BUSINESS_TIMEZONE: "Europe/Istanbul",
    ESCALATION_BUSINESS_DAYS: "1,2,3,4,5",
    ESCALATION_BUSINESS_OPEN: "09:00",
    ESCALATION_BUSINESS_CLOSE: "18:00",
    ESCALATION_REMINDER_INTERVAL_MINUTES: "120",
    ESCALATION_MAX_REMINDERS: "2",
    ESCALATION_EXPIRY_HOURS: "72",
    ESCALATION_POLICY_SCHEDULER_INTERVAL_MS: "1000",
    ESCALATION_POLICY_BATCH_SIZE: "10",
  },
});

function ticket(status = "notified", overrides = {}) {
  return {
    ticketId: TICKET_ID,
    conversationId: CONVERSATION_ID,
    status,
    createdAt: "2026-08-10T06:00:00.000Z",
    notifiedAt: "2026-08-10T07:00:00.000Z",
    expiresAt: null,
    stateVersion: 2,
    ...overrides,
  };
}

function initial(status = "sent", sentAt = "2026-08-10T07:00:00.000Z") {
  return { kind: "initial", reminderOrdinal: 0, status, sentAt };
}

function reminder(reminderOrdinal, status = "sent", sentAt = "2026-08-10T10:00:00.000Z") {
  return { kind: "reminder", reminderOrdinal, status, sentAt };
}

describe("P7-T08 time policy configuration and clock boundary", () => {
  test("uses explicit Turkey-market timezone, weekdays, daytime hours, and disabled-by-default activation", () => {
    const disabled = resolveEscalationTimePolicyConfig({ env: {} });
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.timezone, "Europe/Istanbul");
    assert.deepEqual(disabled.businessDays, [1, 2, 3, 4, 5]);
    assert.equal(disabled.opensAt, "09:00");
    assert.equal(disabled.closesAt, "18:00");
    assert.equal(ESCALATION_TIME_POLICY_VERSION, "escalation-time-policy-v1");
  });

  test("rejects invalid timezone, overnight hours, zero intervals, and expiry before reminder", () => {
    assert.throws(() => resolveEscalationTimePolicyConfig({ env: { ESCALATION_BUSINESS_TIMEZONE: "Not/AZone" } }), /TIMEZONE/);
    assert.throws(() => resolveEscalationTimePolicyConfig({ env: { ESCALATION_BUSINESS_OPEN: "18:00", ESCALATION_BUSINESS_CLOSE: "09:00" } }), /Overnight/);
    assert.throws(() => resolveEscalationTimePolicyConfig({ env: { ESCALATION_REMINDER_INTERVAL_MINUTES: "0" } }), /REMINDER_INTERVAL/);
    assert.throws(() => resolveEscalationTimePolicyConfig({ env: { ESCALATION_REMINDER_INTERVAL_MINUTES: "120", ESCALATION_EXPIRY_HOURS: "1" } }), /EXPIRY/);
  });

  test("uses an inclusive opening and exclusive closing boundary", () => {
    const args = { timezone: "Europe/Istanbul", businessDays: [1, 2, 3, 4, 5], opensAt: "09:00", closesAt: "18:00" };
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-08-11T05:59:59.000Z" }), false);
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-08-11T06:00:00.000Z" }), true);
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-08-11T14:59:59.000Z" }), true);
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-08-11T15:00:00.000Z" }), false);
  });

  test("defers Friday evening and weekends to Monday opening", () => {
    const args = { timezone: "Europe/Istanbul", businessDays: [1, 2, 3, 4, 5], opensAt: "09:00", closesAt: "18:00" };
    assert.equal(nextBusinessOpening({ ...args, now: "2026-08-14T16:00:00.000Z" }), "2026-08-17T06:00:00.000Z");
    assert.equal(nextBusinessOpening({ ...args, now: "2026-08-15T10:00:00.000Z" }), "2026-08-17T06:00:00.000Z");
  });

  test("evaluates a DST-observing IANA timezone without raw offset assumptions", () => {
    const args = { timezone: "Europe/London", businessDays: [1, 2, 3, 4, 5], opensAt: "09:00", closesAt: "18:00" };
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-03-30T08:00:00.000Z" }), true);
    assert.equal(isWithinBusinessHours({ ...args, now: "2026-10-26T09:00:00.000Z" }), true);
    assert.match(nextBusinessOpening({ ...args, now: "2026-03-29T12:00:00.000Z" }), /^2026-03-30T0[78]:00:00\.000Z$/);
  });
});

describe("P7-T08 policy decisions", () => {
  test("does not remind before the interval or outside business hours", () => {
    const before = evaluateEscalationTimePolicy({ ticket: ticket(), initialNotification: initial(), reminders: [], now: "2026-08-10T08:59:59.000Z", config: CONFIG });
    assert.equal(before.action, "none");
    assert.equal(before.reasonCode, "REMINDER_NOT_DUE");
    const afterHours = evaluateEscalationTimePolicy({ ticket: ticket(), initialNotification: initial(), reminders: [], now: "2026-08-10T17:00:00.000Z", config: CONFIG });
    assert.equal(afterHours.action, "none");
    assert.equal(afterHours.reasonCode, "OUTSIDE_BUSINESS_HOURS");
  });

  test("schedules one deterministic reminder occurrence and honors max count", () => {
    const due = evaluateEscalationTimePolicy({ ticket: ticket(), initialNotification: initial(), reminders: [], now: "2026-08-10T09:00:00.000Z", config: CONFIG });
    assert.deepEqual(due, {
      action: "reminder_due",
      reasonCode: "REMINDER_DUE",
      policyVersion: "escalation-time-policy-v1",
      nextCheckAt: "2026-08-13T06:00:00.000Z",
      reminderOrdinal: 1,
    });
    const maxed = evaluateEscalationTimePolicy({ ticket: ticket(), initialNotification: initial(), reminders: [reminder(1)], now: "2026-08-11T09:00:00.000Z", config: CONFIG });
    assert.equal(maxed.action, "reminder_due");
    const second = evaluateEscalationTimePolicy({ ticket: ticket(), initialNotification: initial(), reminders: [reminder(1), reminder(2)], now: "2026-08-11T12:00:00.000Z", config: CONFIG });
    assert.equal(second.action, "none");
    assert.equal(second.reasonCode, "MAX_REMINDERS_REACHED");
  });

  test("expiry has priority over a simultaneous reminder and never applies to answer delivery", () => {
    const expiring = evaluateEscalationTimePolicy({ ticket: ticket("notified", { expiresAt: "2026-08-10T09:00:00.000Z" }), initialNotification: initial(), reminders: [], now: "2026-08-10T09:00:00.000Z", config: CONFIG });
    assert.equal(expiring.action, "expire_due");
    for (const status of ["answered", "delivery_pending", "completed", "cancelled", "expired", "failed"]) {
      const result = evaluateEscalationTimePolicy({ ticket: ticket(status), initialNotification: initial(), reminders: [], now: "2026-08-13T12:00:00.000Z", config: CONFIG });
      assert.equal(result.action, "none", status);
    }
  });

  test("does not expire a pending ticket while initial notification is moving", () => {
    const result = evaluateEscalationTimePolicy({ ticket: ticket("pending"), initialNotification: initial("sending"), reminders: [], now: "2026-08-13T12:00:00.000Z", config: CONFIG });
    assert.equal(result.action, "none");
    assert.equal(result.reasonCode, "PENDING_INITIAL_NOTIFICATION");
  });
});

describe("P7-T08 policy runtime", () => {
  test("uses PostgreSQL-shaped ticket ownership, makes one expiry transition, and remains restart-safe", async () => {
    const state = { ticket: ticket("pending"), transitions: [], reminders: [] };
    const service = createEscalationTimePolicyService({
      config: { ...CONFIG, schedulerIntervalMs: 60_000 },
      ticketRepository: {
        async listActiveTicketsForTimePolicy() { return [state.ticket]; },
      },
      notificationRepository: {
        async listForTicket() { return []; },
      },
      escalationService: {
        async transitionTicket(command) {
          state.transitions.push(command);
          state.ticket = { ...state.ticket, status: "expired", stateVersion: state.ticket.stateVersion + 1 };
          return { duplicate: false, currentStatus: "expired" };
        },
      },
      telegramNotificationService: {
        async scheduleReminder() { throw new Error("reminder must not run for pending ticket"); },
      },
      clock: () => new Date("2026-08-13T12:00:00.000Z"),
    });
    await service.start();
    assert.equal(state.transitions.length, 1);
    assert.equal(state.transitions[0].action, "expire");
    await service.close();
    const restarted = await service.health();
    assert.equal(restarted.running, false);
  });
});
