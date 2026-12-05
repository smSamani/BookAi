# WhatsApp Outbox Dispatcher

Status: Implemented delivery-dispatch code; isolated PostgreSQL and live Redis/BullMQ verification
passed in a disposable localhost-only environment. Production provisioning and real WhatsApp delivery
remain pending.

P4-T06 adds the PostgreSQL-authoritative Outbox scanner, opaque BullMQ producer, delivery Worker, and
WhatsApp Adapter orchestration. It consumes the delivery-safety prerequisites documented in
[outbox-delivery-safety.md](outbox-delivery-safety.md). The guarantee is:

> At-least-once job execution with durable Outbox authority and guarded Provider submission.

This is not exactly-once delivery. No real WhatsApp account was paired and no real WhatsApp message was
sent.

## Architecture

The implemented flow is:

```text
PostgreSQL outbox_messages
  -> bounded scanner
  -> BullMQ outbound-dispatch job: { outboxId }
  -> delivery Worker
  -> PostgreSQL claim with lease
  -> delivery-context projection and recipient decryption
  -> durable submission_started transition
  -> WhatsAppAdapter.sendText()
  -> PostgreSQL sent, retry, dead-letter, or outcome_unknown transition
```

PostgreSQL remains authoritative for the canonical outbound message, Outbox state, attempts, leases,
failure categories, and idempotency. Redis and BullMQ carry operational work only. A lost Redis job is
recoverable because the PostgreSQL row remains eligible until a durable state transition is made.

The implementation is split across:

- `server/services/outboxScanner.js` — bounded recovery/list/enqueue loop.
- `server/services/outboundDeliveryService.js` — claim, validation, protected-target resolution,
  submission boundary, Adapter call, and outcome transitions.
- `server/workers/outboxDeliveryWorker.js` — one-field job validation and delegation only.
- `server/services/outboxDispatcher.js` — enabled/disabled composition, startup, health, and shutdown.
- `server/config/outboxDispatcher.js` — validated dispatcher settings.
- `server/repositories/postgres/postgresOutboxRepository.js` — authoritative delivery projection,
  metrics, lease transitions, and canonical-message updates.

## Queue contract

The approved queue name is `outbound-dispatch`. A scanner job uses the stable job name
`outbox-delivery`, a stable BullMQ `jobId` of `outbox-<outbox UUID>`, and the exact payload:

```json
{"outboxId":"<opaque internal UUID>"}
```

The payload contains no message text, recipient identifier, ciphertext, customer ID, API key, external
Provider ID, or full Outbox row. BullMQ job attempts are set to `1` for these jobs. PostgreSQL owns
business retry timing so a generic queue retry cannot blindly invoke `sendText()` again after submission
has started.

## Scanner and recovery

The scanner runs immediately on start and then on a bounded configurable interval. Each pass recovers
expired leases before listing bounded available rows. It commits the PostgreSQL read before performing
Redis calls, enqueues only opaque identifiers, and uses stable job IDs so duplicate scans remain harmless.
Redis enqueue errors are logged as safe categories and do not mutate the PostgreSQL row; the next scan can
discover the still-pending work. After a durable handled outcome, the Worker removes the corresponding
BullMQ job record so a later PostgreSQL-owned retry can reuse the stable job ID; while a job is active, the
stable ID still deduplicates duplicate scans.

The repository listing is the first eligibility gate: pending/retryable failed rows must be
`not_started`, have no Provider ID, be available now, and be below the configured attempt limit. The
delivery service is the authoritative final gate for canonical message relationships, supported text,
the protected recipient envelope, and the WhatsApp channel. Invalid or missing delivery context is
dead-lettered without calling the Adapter.

Expired `claimed` leases recover to `pending/not_started`. Expired leases after submission started become
`failed/outcome_unknown` and are excluded from automatic dispatch. Recovery is bounded and idempotent.

## Claim and submission boundary

The Worker never performs SQL directly. It delegates the opaque ID to the delivery service, which claims
through the repository's transaction and `FOR UPDATE SKIP LOCKED` lease protocol. The claim increments the
attempt count, records owner/token/expiry, and changes the phase to `claimed`. A duplicate job that cannot
win the lease, or that finds a final/ambiguous row, safely no-ops.

After the narrow PostgreSQL delivery context is loaded, the service verifies that the Outbox and canonical
message IDs, conversation, channel, and recipient identity agree; the message is outbound text; and the
recipient envelope exists. It decrypts the protected direct WhatsApp target in bounded local memory and
validates the resulting `sendText` input. The plaintext target is never put into Redis or logs.

Immediately before the Provider call, the service durably commits `send_phase = submission_started` with
the matching lease token. The Adapter is called only after that commit. A failure to persist this
boundary prevents the Adapter call and leaves the work for safe recovery rather than risking an untracked
send.

## Outbox state machine

The dispatcher uses the existing states and phases:

| Situation | PostgreSQL result | Automatic replay |
| --- | --- | --- |
| Available work | `pending/not_started` | Scanner may enqueue |
| Claimed before submission | `processing/claimed` | Expired lease may return to pending |
| Provider call in flight or result uncertain | `processing/submission_started` | Never blind-replay |
| Accepted by Provider | `sent/provider_accepted` with external ID | Duplicate jobs no-op |
| Known safe transient failure | `failed/not_started` with future `available_at` | Scanner may retry |
| Deterministic or permanent failure | `dead_letter/not_started` | No automatic retry |
| Ambiguous result | `failed/outcome_unknown` | No automatic retry |

Successful acceptance is transport acceptance only. The repository validates and atomically stores the
external Provider message ID, marks the Outbox `sent`, records `sent_at`, clears the lease, and updates the
canonical outbound message. It does not claim `delivered` or `read`, and it does not persist the Provider
response body. Existing external IDs are immutable.

## Outcome handling

Known pre-acceptance `provider_unavailable` errors may be rescheduled with a bounded exponential delay
while the attempt limit allows. Rescheduling preserves the attempt count, clears the lease, returns the
phase to `not_started`, and records a sanitized failure code. Exhaustion becomes a dead letter.

Permanent categories such as invalid input, disabled or misconfigured Adapter, authorization/permission
failure, missing session, unsupported content, invalid recipient protection, or canonical inconsistency
are dead-lettered without consuming a retry loop. The canonical outbound message remains auditable.

`unknown_outcome`, provider timeout, invalid Provider response, and unexpected Adapter failures are
quarantined as `failed/outcome_unknown`. They are not treated as ordinary transient failures and are never
automatically resent. This task adds no WAHA reconciliation call, replay endpoint, or manual UI.

## Canonical message and recipient safety

Every delivery loads one canonical `messages` row through the repository projection. The message must be
outbound, text, in the WhatsApp channel, attached to the same conversation and recipient identity, and
contain bounded non-empty text. The Outbox cannot create or replace that message.

The repository returns only the protected recipient envelope and optional non-sensitive session metadata.
The delivery service decrypts the envelope immediately before submission, rejects missing/tampered/wrong
key material and group targets through the Adapter contract, and retains plaintext only for the bounded
request. Ciphertext, plaintext, chat IDs, and Provider responses are excluded from logs and queue data.

## Crash, retry, and shutdown behavior

- Before claim, a lost job is recoverable through the next scan.
- After claim and before submission, an expired lease can return safely to pending.
- After durable submission start, an expired lease becomes outcome-unknown instead of being resent.
- After Provider acceptance but before PostgreSQL completion, the result remains ambiguous and is not
  automatically replayed.
- After a sent commit but before BullMQ acknowledgement, the duplicate job loads final state and no-ops.
- Worker retries do not own business delivery retry. The job completes after a durable handled outcome;
  repository errors are deferred for recovery instead of triggering blind Adapter calls.

Shutdown stops the scanner first, then closes the Worker with a bounded grace period, then allows the
existing queue and runtime ownership to close. Startup validates configuration, PostgreSQL readiness,
queue readiness, the Adapter, and the recipient protector before starting the Worker and scanner. The
dispatcher is disabled by default, creates no Worker or timer when disabled, rejects JSON persistence when
enabled, and has idempotent close behavior.

## Configuration and health

The validated variables are `OUTBOX_DISPATCHER_ENABLED`, `OUTBOX_SCAN_INTERVAL_MS`,
`OUTBOX_SCAN_BATCH_SIZE`, `OUTBOX_WORKER_CONCURRENCY`, `OUTBOX_LEASE_DURATION_MS`, `OUTBOX_MAX_ATTEMPTS`,
`OUTBOX_RETRY_BASE_DELAY_MS`, `OUTBOX_RETRY_MAX_DELAY_MS`, and `OUTBOX_SHUTDOWN_GRACE_MS`. Values are
bounded, concurrency is conservative, the scan interval cannot busy-loop, and the lease must exceed the
configured Adapter request timeout. Enabled mode requires PostgreSQL, Redis, the WhatsApp Adapter, and
the messaging identity encryption key.

Internal dispatcher health reports scanner/Worker state, safe failure categories, last successful scan and
send timestamps, bounded PostgreSQL counts, and outbound queue waiting/active/failed counts. The public
HTTP health projection exposes only dispatcher enabled/status booleans and does not expose message text,
recipient data, ciphertext, keys, or Provider responses.

## Logging and verification

Logs may contain an opaque Outbox ID, bounded attempt number, state/failure category, latency, and Worker
lifecycle events. They must not contain message content, recipient plaintext/ciphertext, customer PII,
WAHA keys, encryption keys, or full Provider responses.

Unit tests cover configuration, queue payload shape, duplicate/no-op behavior, submission ordering,
transient/permanent/ambiguous outcomes, missing targets, scanner Redis failure, Worker delegation, and
disabled lifecycle. The isolated PostgreSQL suite covers canonical delivery, duplicate no-op, opaque job
production, Redis-failure preservation, and ambiguous quarantine using generated schema state and a
synthetic Adapter. The dedicated `server/tests/outbox-dispatcher-redis.integration.test.js` suite passed
11/11 with an explicit `TEST_REDIS_URL`, a disposable `redis:7.4.2-alpine` instance on database 15, a
tmpfs-backed `/data` path with no persistent volume, a unique namespace, and no skipped cases. It verified
the opaque queue contract, two competing Workers,
PostgreSQL-owned retry and exhaustion, stale recovery, namespace-scoped cleanup, and real Redis stop/start
recovery. A hard Redis stop required a fresh queue runtime and dispatcher restart; seamless reconnect is
not claimed. No real WhatsApp account or message was used.

ACK processing, delivery/read updates, media/voice delivery, Agent-generated content, automatic customer
replies, Telegram escalation, generic replay, and P4-T07 remain outside this task. P4-T08 adds a separate
inbound conversation-ordering queue and does not change the Outbox state machine.
