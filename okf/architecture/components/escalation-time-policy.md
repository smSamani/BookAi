---
type: Architecture Component
title: Escalation Time Policy
description: P7-T08 deterministic PostgreSQL-authoritative reminder, expiry, timezone, and business-hours policy for Phase 7 escalation tickets.
resource: ../../../server/services/escalationTimePolicyService.js
tags: [architecture, component, escalation, reminders, expiry, timezone, postgres, phase-7]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/escalation-time-policy.md
    title: P7-T08 policy boundary, time semantics, persistence, and later-task boundary
  - id: policy-contract
    resource: ../../../shared/contracts/escalationTimePolicy.js
    title: Strict versioned policy result, IANA timezone, business-hours, and deterministic evaluation contract
  - id: policy-config
    resource: ../../../server/config/escalationTimePolicy.js
    title: Disabled-by-default validated policy configuration
  - id: policy-service
    resource: ../../../server/services/escalationTimePolicyService.js
    title: PostgreSQL candidate sweep, reminder scheduling, expiry transition, and health boundary
  - id: policy-migration
    resource: ../../../server/db/migrations/0021_escalation_time_policy.sql
    title: Additive reminder kind, ordinal, uniqueness, and time-policy candidate indexes
  - id: policy-unit-tests
    resource: ../../../server/tests/escalation-time-policy.test.js
    title: Timezone, business-hours, policy-state, expiry-priority, and runtime tests
  - id: policy-postgres-tests
    resource: ../../../server/tests/escalation-time-policy-postgres.integration.test.js
    title: Isolated PostgreSQL reminder, expiry, restart, correlation, and concurrency tests
  - id: telegram-notification-service
    resource: ../../../server/services/telegramEscalationNotificationService.js
    title: Existing Telegram notification and reminder scheduling boundary
  - id: ticket-state-machine
    resource: ../../../shared/contracts/escalationTicket.js
    title: P7-T01 authoritative lifecycle transitions used for expiry
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: P7-T08 reminder, expiry, and business-hours task boundary
---

## Current status

P7-T08 is complete as a disabled-by-default deterministic time-policy boundary. The immutable
`escalation-time-policy-v1` contract evaluates `pending`/`notified` ticket state, trusted Telegram
notification history, an injected clock, and validated IANA business-hours configuration. It schedules
bounded reminder occurrences through the existing Telegram notification boundary and applies expiry only
through the P7-T01 state machine. P7-T09 now supplies the read-only queue API foundation; dashboard UI
remains outside this component.

## Authority and persistence

PostgreSQL remains authoritative for ticket state, lifecycle events, notification kind/ordinal, reminder
delivery state, and idempotency. Additive migration `0021` allows one initial notification and uniquely
ordinal reminder occurrences per ticket/provider. Redis/BullMQ carries only the existing opaque notification
UUID and remains operational wake-up/retry infrastructure. No separate in-memory policy state is required
for restart recovery.

## Time semantics

The default business timezone is `Europe/Istanbul`, weekdays are Monday-Friday, and `09:00 <= local time <
18:00`. Reminder elapsed time and expiry are wall-clock UTC durations; reminders due outside business hours
wait for the next configured opening. IANA/DST conversion is explicit, holidays are out of scope, and
overnight schedules fail closed. The feature is disabled by default and requires PostgreSQL, queue
infrastructure, and Telegram escalation notifications when enabled.

## Lifecycle and security

Only notified tickets with a sent initial notification can receive reminders. Answered, delivery-pending,
completed, cancelled, expired, and failed tickets receive no reminder or expiry action. Expiry is versioned,
idempotent, and state-machine mediated; expired tickets are no longer active P7-T03 deduplication candidates.
Reminder success does not add a lifecycle state, and a reminder reply remains correlated to the same ticket
through the existing P7-T05 exact sent-notification lookup.

Safe logs and queue payloads contain no customer question, admin answer, contact data, provider content,
WhatsApp identifier, Telegram token, or secret. No customer-facing timing promise, dashboard UI, manual
policy control, holiday service, or P7-T09 management behavior is included.

## Evidence

Unit tests cover configuration, clock boundaries, weekends, DST, state eligibility, reminder cadence, and
expiry precedence. Isolated PostgreSQL tests apply the full migration chain through `0021` and cover durable
reminder occurrences, opaque queue scheduling, restart idempotency, reminder reply correlation, expiry
transition, terminal non-reuse, and competing workers. Live Telegram delivery is not required for this task.
