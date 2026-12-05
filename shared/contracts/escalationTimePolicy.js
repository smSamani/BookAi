import { z } from "zod";
import { isoTimestamp } from "./common.js";

export const ESCALATION_TIME_POLICY_VERSION = "escalation-time-policy-v1";
export const ESCALATION_TIME_POLICY_ACTIONS = Object.freeze(["none", "reminder_due", "expire_due"]);
export const ESCALATION_TIME_POLICY_REASON_CODES = Object.freeze([
  "POLICY_DISABLED",
  "NOT_REMINDER_ELIGIBLE_STATE",
  "NOT_EXPIRY_ELIGIBLE_STATE",
  "TICKET_ALREADY_TERMINAL",
  "TICKET_ALREADY_ANSWERED",
  "PENDING_INITIAL_NOTIFICATION",
  "INITIAL_NOTIFICATION_UNAVAILABLE",
  "REMINDER_NOT_DUE",
  "OUTSIDE_BUSINESS_HOURS",
  "MAX_REMINDERS_REACHED",
  "REMINDER_DUE",
  "EXPIRY_NOT_DUE",
  "EXPIRY_DUE",
]);

const TIME_PATTERN = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;
const WEEKDAY_NAMES = Object.freeze({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 });
const LOCAL_PARTS_FORMATTERS = new Map();

export const escalationTimePolicyResultSchema = z.strictObject({
  action: z.enum(ESCALATION_TIME_POLICY_ACTIONS),
  reasonCode: z.enum(ESCALATION_TIME_POLICY_REASON_CODES),
  policyVersion: z.literal(ESCALATION_TIME_POLICY_VERSION),
  nextCheckAt: isoTimestamp.nullable().default(null),
  reminderOrdinal: z.number().int().positive().nullable().default(null),
});

function formatter(timezone) {
  if (!LOCAL_PARTS_FORMATTERS.has(timezone)) {
    LOCAL_PARTS_FORMATTERS.set(timezone, new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }));
  }
  return LOCAL_PARTS_FORMATTERS.get(timezone);
}

export function validateTimeZone(timezone) {
  if (typeof timezone !== "string" || !timezone.trim() || timezone.length > 128) {
    throw new TypeError("An IANA timezone is required.");
  }
  const normalized = timezone.trim();
  try {
    formatter(normalized).format(new Date(0));
  } catch (error) {
    throw new TypeError("The escalation business timezone is invalid.", { cause: error });
  }
  return normalized;
}

export function parseClockTime(value, field = "time") {
  if (typeof value !== "string" || !TIME_PATTERN.test(value)) {
    throw new TypeError(`${field} must use HH:MM format.`);
  }
  const [, hour, minute] = TIME_PATTERN.exec(value);
  return Object.freeze({ value, minutes: Number(hour) * 60 + Number(minute) });
}

export function normalizeBusinessDays(value) {
  const days = Array.isArray(value) ? value : String(value || "").split(",").map((entry) => entry.trim()).filter(Boolean);
  if (!days.length) throw new TypeError("At least one business day is required.");
  const normalized = [...new Set(days.map((entry) => {
    const day = Number(entry);
    if (!Number.isInteger(day) || day < 1 || day > 7) throw new TypeError("Business days must contain integers from 1 to 7.");
    return day;
  }))].sort((left, right) => left - right);
  return Object.freeze(normalized);
}

export function validateBusinessHours({ timezone, businessDays, opensAt, closesAt } = {}) {
  const normalizedTimezone = validateTimeZone(timezone);
  const normalizedDays = normalizeBusinessDays(businessDays);
  const open = parseClockTime(opensAt, "ESCALATION_BUSINESS_OPEN");
  const close = parseClockTime(closesAt, "ESCALATION_BUSINESS_CLOSE");
  if (open.minutes >= close.minutes) throw new TypeError("Overnight or zero-length business hours are not supported.");
  return Object.freeze({
    timezone: normalizedTimezone,
    businessDays: normalizedDays,
    opensAt: open.value,
    closesAt: close.value,
    openMinutes: open.minutes,
    closeMinutes: close.minutes,
  });
}

function validDate(value, field = "time") {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${field} must be a valid timestamp.`);
  return date;
}

function localParts(date, timezone) {
  const parts = Object.fromEntries(formatter(timezone).formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: WEEKDAY_NAMES[parts.weekday],
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function timezoneOffsetMs(date, timezone) {
  const local = localParts(date, timezone);
  const representedAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
  return representedAsUtc - date.getTime();
}

function localDateTimeToUtc({ year, month, day, hour, minute, second = 0 }, timezone) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstOffset = timezoneOffsetMs(new Date(utcGuess), timezone);
  const first = new Date(utcGuess - firstOffset);
  const secondOffset = timezoneOffsetMs(first, timezone);
  return new Date(utcGuess - secondOffset);
}

export function isWithinBusinessHours({ now, timezone, businessDays, opensAt, closesAt } = {}) {
  const hours = validateBusinessHours({ timezone, businessDays, opensAt, closesAt });
  const date = validDate(now);
  const local = localParts(date, hours.timezone);
  const minutes = local.hour * 60 + local.minute;
  const seconds = local.second;
  const localSeconds = minutes * 60 + seconds;
  return hours.businessDays.includes(local.weekday)
    && localSeconds >= hours.openMinutes * 60
    && localSeconds < hours.closeMinutes * 60;
}

export function nextBusinessOpening({ now, timezone, businessDays, opensAt, closesAt } = {}) {
  const hours = validateBusinessHours({ timezone, businessDays, opensAt, closesAt });
  const date = validDate(now);
  const local = localParts(date, hours.timezone);
  const currentMinutes = local.hour * 60 + local.minute;
  const currentSeconds = currentMinutes * 60 + local.second;
  const localDate = Date.UTC(local.year, local.month - 1, local.day);
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidateDate = new Date(localDate + offset * 86_400_000);
    const weekday = candidateDate.getUTCDay() || 7;
    if (!hours.businessDays.includes(weekday)) continue;
    if (offset === 0 && currentSeconds >= hours.closeMinutes * 60) continue;
    if (offset === 0 && currentSeconds >= hours.openMinutes * 60) return date.toISOString();
    const candidate = localDateTimeToUtc({
      year: candidateDate.getUTCFullYear(),
      month: candidateDate.getUTCMonth() + 1,
      day: candidateDate.getUTCDate(),
      hour: Math.floor(hours.openMinutes / 60),
      minute: hours.openMinutes % 60,
    }, hours.timezone);
    if (candidate > date) return candidate.toISOString();
  }
  throw new TypeError("The business-hours configuration has no reachable opening time.");
}

function noAction(reasonCode, nextCheckAt = null) {
  return escalationTimePolicyResultSchema.parse({
    action: "none",
    reasonCode,
    policyVersion: ESCALATION_TIME_POLICY_VERSION,
    nextCheckAt,
    reminderOrdinal: null,
  });
}

function reminderSentAt(reminders) {
  return reminders
    .filter((notification) => notification?.status === "sent" && notification.sentAt)
    .sort((left, right) => new Date(right.sentAt).getTime() - new Date(left.sentAt).getTime())[0]?.sentAt || null;
}

export function evaluateEscalationTimePolicy({ ticket, initialNotification, reminders = [], now, config } = {}) {
  if (!config?.enabled) return noAction("POLICY_DISABLED");
  const at = validDate(now, "policy time");
  const status = ticket?.status;
  if (["answered", "delivery_pending"].includes(status)) return noAction("TICKET_ALREADY_ANSWERED");
  if (["completed", "cancelled", "expired", "failed"].includes(status)) return noAction("TICKET_ALREADY_TERMINAL");
  if (!["pending", "notified"].includes(status)) return noAction("NOT_EXPIRY_ELIGIBLE_STATE");
  if (status === "pending" && initialNotification && ["pending", "sending", "sent"].includes(initialNotification.status)) {
    return noAction("PENDING_INITIAL_NOTIFICATION");
  }

  const expiryAt = ticket.expiresAt
    ? validDate(ticket.expiresAt, "ticket expiry").getTime()
    : validDate(ticket.createdAt, "ticket creation").getTime() + config.expiryHours * 60 * 60 * 1_000;
  if (at.getTime() >= expiryAt) {
    return escalationTimePolicyResultSchema.parse({
      action: "expire_due",
      reasonCode: "EXPIRY_DUE",
      policyVersion: ESCALATION_TIME_POLICY_VERSION,
      nextCheckAt: null,
      reminderOrdinal: null,
    });
  }
  if (status !== "notified") return noAction("PENDING_INITIAL_NOTIFICATION", new Date(expiryAt).toISOString());
  if (!initialNotification || initialNotification.status !== "sent" || !initialNotification.sentAt) {
    return noAction("INITIAL_NOTIFICATION_UNAVAILABLE", new Date(expiryAt).toISOString());
  }

  const sortedReminders = [...reminders].sort((left, right) => (left.reminderOrdinal || 0) - (right.reminderOrdinal || 0));
  const highestOrdinal = sortedReminders.reduce((highest, notification) => Math.max(highest, notification.reminderOrdinal || 0), 0);
  const inFlight = sortedReminders.find((notification) => ["pending", "sending"].includes(notification.status));
  const reminderOrdinal = inFlight?.reminderOrdinal || highestOrdinal + 1;
  if (!inFlight && highestOrdinal >= config.maxReminders) return noAction("MAX_REMINDERS_REACHED", new Date(expiryAt).toISOString());
  const baseline = reminderSentAt(sortedReminders) || initialNotification.sentAt;
  const dueAt = new Date(validDate(baseline, "reminder baseline").getTime() + config.reminderIntervalMinutes * 60 * 1_000);
  if (!inFlight && at < dueAt) return noAction("REMINDER_NOT_DUE", dueAt.toISOString());
  if (!isWithinBusinessHours({ now: at, ...config })) {
    return noAction("OUTSIDE_BUSINESS_HOURS", nextBusinessOpening({ now: at, ...config }));
  }
  return escalationTimePolicyResultSchema.parse({
    action: "reminder_due",
    reasonCode: "REMINDER_DUE",
    policyVersion: ESCALATION_TIME_POLICY_VERSION,
    nextCheckAt: new Date(expiryAt).toISOString(),
    reminderOrdinal,
  });
}

export function addWallClockHours(value, hours) {
  return new Date(validDate(value).getTime() + hours * 60 * 60 * 1_000).toISOString();
}
