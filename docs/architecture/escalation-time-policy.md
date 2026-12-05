# P7-T08 Escalation Reminder, Expiry, and Business-Hours Policy

P7-T08 adds a deterministic time-policy boundary for the durable Phase 7 escalation ticket. It evaluates
the PostgreSQL ticket state, notification history, configured business schedule, and an injected current
time. The result is either no action, one reminder occurrence, or one expiry transition. It does not add a
dashboard, staff queue UI, customer timing promise, or a second ticket workflow.

## Policy version and configuration

The immutable policy version is `escalation-time-policy-v1`. The feature is disabled by default with
`ESCALATION_TIME_POLICY_ENABLED=false`. When enabled, the runtime requires PostgreSQL, the existing
Redis/BullMQ queue runtime, and the existing Telegram escalation-notification boundary.

The default configuration is:

| Setting | Default |
| --- | --- |
| Business timezone | `Europe/Istanbul` |
| Business days | ISO weekdays `1,2,3,4,5` (Monday-Friday) |
| Opening time | `09:00`, inclusive |
| Closing time | `18:00`, exclusive |
| Reminder interval | 120 wall-clock minutes after the initial or previous sent reminder |
| Maximum reminders | 1 |
| Ticket expiry | 24 wall-clock hours after creation unless an explicit ticket `expiresAt` exists |
| Scheduler interval | 300000 milliseconds |
| Sweep batch size | 100 tickets |

The timezone is validated as an IANA timezone. Business days and `HH:MM` times are validated at runtime
configuration resolution. Overnight windows, empty schedules, zero/negative durations, unbounded reminder
counts, and invalid timezones fail closed. Public holidays are not modelled in v1; a future policy version
may add an explicit holiday source.

## Clock and timezone semantics

The pure policy functions receive `now`; the service receives an injectable clock. No decision depends on a
scattered `new Date()` call. Timestamps are persisted as UTC PostgreSQL `TIMESTAMPTZ` values and converted
to the configured IANA timezone only for weekday and opening-hours evaluation.

Opening is inclusive and closing is exclusive:

```text
open <= local time < close
```

The implementation uses `Intl.DateTimeFormat` with the configured IANA timezone, including DST-aware local
parts and local-opening conversion. It does not use a raw UTC offset. Spring-forward and fall-back cases are
covered by the timezone tests. Normal daytime windows are supported; cross-midnight windows are rejected in
v1 rather than interpreted ambiguously.

Reminder elapsed time is wall-clock time, not accumulated business minutes. A reminder that becomes due
outside business hours is deferred to the next configured business opening. Expiry is also absolute
wall-clock age and is not extended by weekends, reminders, or process downtime. Business hours constrain
operational reminders; they do not create a customer-facing response promise.

## Policy result

`shared/contracts/escalationTimePolicy.js` exposes a strict result:

```text
action: none | reminder_due | expire_due
reasonCode: bounded policy reason
policyVersion: escalation-time-policy-v1
nextCheckAt: nullable UTC timestamp
reminderOrdinal: nullable positive integer
```

Expiry has priority when both expiry and reminder conditions are true. A repeated evaluation at the same
time is deterministic. The service processes only PostgreSQL candidates in bounded batches and may be run
again without changing the result's meaning.

## Reminder policy

Only `notified` tickets with a successfully sent initial Telegram notification are reminder-eligible. The
initial notification `sentAt` starts the first interval. A sent reminder's `sentAt` starts the next interval.
Pending initial notifications are not reminders: a `pending` ticket whose initial notification is pending,
sending, or sent is protected from the time-policy expiry check while that initial delivery is moving. A
pending ticket with no active initial notification may expire at its configured absolute deadline, but it
never receives a reminder.

Reminders are not evaluated for `answered`, `delivery_pending`, `completed`, `cancelled`, `expired`, or
`failed` tickets. A successful reminder leaves the lifecycle state as `notified`; there is no `reminded`
state. Reaching the configured maximum leaves the ticket notified until an answer or expiry.

The reminder uses the existing P7-T04 Telegram adapter and the same server-configured escalation Chat. The
message is versioned as `telegram-escalation-reminder-v1` in behavior and contains only the opaque ticket
UUID, bounded category, safe waiting timestamp, and reminder ordinal. Customer question text, contact data,
WhatsApp identifiers, answer text, and provider credentials are excluded.

Each occurrence is identified by `(ticket_id, provider, kind, reminder_ordinal)`, where `kind` is `reminder`.
The additive migration `0021_escalation_time_policy.sql` stores this occurrence beside the existing initial
notification rows. The database uniqueness constraint and the existing notification UUID make a repeated
sweep idempotent. The queue still carries only `{ "notificationId": "<opaque UUID>" }`; no customer data is
placed in Redis. Existing P7-T04 lease and retry handling owns provider-attempt safety. A provider failure
does not change the ticket lifecycle or create a new ticket.

Reminder messages are valid reply targets. P7-T05 correlation already searches sent Telegram notification
rows by exact provider Chat/message identity, so an authorized reply to a reminder maps to the same ticket.
The one-answer-per-ticket invariant still applies.

## Expiry policy

`pending` and `notified` are the only expiry-eligible lifecycle states. The expiry deadline is the explicit
ticket `expiresAt` when present, otherwise ticket `createdAt` plus `ESCALATION_EXPIRY_HOURS`. Expiry does not
delete the ticket or its events, notifications, or answer history.

The service applies expiry only through the P7-T01 state-machine transition with action `expire`, the
expected state version, and a generated operation ID. It never writes a status column directly. PostgreSQL
row locking and optimistic state-version checks ensure that an admin answer, cancellation, or another expiry
worker wins one valid transition. An already terminal ticket is a no-op. An expired ticket is terminal and
is excluded from P7-T03 active deduplication, so a later legitimate matching question can create a new
ticket.

`answered` and `delivery_pending` are never expired; P7-T06 owns customer-answer delivery recovery.
`completed`, `cancelled`, and `expired` receive no action. `failed` remains a delivery-workflow failure
state and receives no P7-T08 action; explicit future retry semantics remain outside this task.

## Scheduler and authority

The PostgreSQL-backed `escalationTimePolicyService` is a bounded maintenance sweeper with an injectable
clock, an in-process overlap guard, a configurable interval, and bounded shutdown. It starts with one sweep
when the enabled PostgreSQL runtime starts, then repeats on the configured interval. Correctness does not
depend on an in-memory timer: after a process restart, active tickets and notification occurrences are
rediscovered from PostgreSQL.

Redis/BullMQ remains operational infrastructure. It wakes the existing Telegram notification worker and
provides its delivery retry mechanics, but it is not the source of ticket, expiry, reminder-count, or
idempotency truth. If queue submission fails, the ticket and reminder occurrence remain durable and a later
sweep can rediscover the occurrence. Two sweeper instances rely on PostgreSQL ticket locks, unique reminder
occurrences, and state-versioned transitions; they do not rely on a process-local lock.

## Races, failures, and security

An admin answer racing a reminder may win before scheduling, or the reminder may be persisted first and then
the answer may win. No reminder is scheduled after a committed answer state. An expiry racing an answer has
the same order-dependent result: exactly one valid transition wins, never `answered` and `expired` together.
Delivery-pending tickets are structurally excluded from expiry.

Safe logs contain only ticket/conversation UUIDs, action/reason codes, policy version, reminder ordinal,
bounded state, timing buckets, and sanitized error categories. They do not contain customer questions,
admin answers, phone numbers, email, address, postcode, WhatsApp identifiers, Telegram raw content, tokens,
or secrets. Customers cannot select the reminder destination, timing, policy version, or expiry action.

## Boundaries and deferred work

P7-T08 does not add customer-facing expiry copy, manual controls, dashboard filters, staff reassignment,
SLA display, holidays, or a generic scheduler platform. P7-T01 remains the lifecycle authority; P7-T03 owns
deduplication; P7-T04 owns Telegram provider delivery; P7-T05 owns authorized admin replies; P7-T06 owns
customer answer delivery; and P7-T07 owns pending follow-up copy. P7-T09 owns the future dashboard escalation
queue foundation.

The exact deployment topology, production scheduler hosting, holiday source, reminder copy approval, and
operational alerting remain open. They do not change the deterministic v1 contract documented here.

## Verification

Unit tests cover configuration validation, IANA timezone conversion, DST boundaries, opening/closing
semantics, weekends, policy state eligibility, reminder due/max/off-hours behavior, expiry precedence, and
disabled runtime behavior. The isolated PostgreSQL suite applies the full migration chain through `0021`
and covers reminder persistence, opaque queue scheduling, restart idempotency, reminder reply correlation,
expiry through the state machine, terminal non-reuse, and competing reminder/expiry workers. Existing P7-T01
through P7-T07 and Phase 6 suites remain regression gates. No live Telegram send is required for this policy
task; provider delivery uses the existing synthetic adapter boundary in tests.
