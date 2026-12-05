# Conversation Ordering

Status: Implemented infrastructure with a placeholder processor and a disabled-by-default acceptance observer.
Agent behavior, production customer responses, and production deployment remain pending.

P4-T08 adds a PostgreSQL-authoritative conversation-processing boundary for future customer orchestration.
It proves per-conversation serialization and bounded rapid-message batching without implementing an Agent,
LangGraph, booking logic, intent handling, Telegram escalation, or automatic customer replies.

P5-T01D is the separately implemented successor boundary for normalized multimodal turns. It does not run
alongside this collector: runtime configuration rejects simultaneous `TURN_ASSEMBLY_ENABLED` and
`CONVERSATION_PROCESSING_ENABLED`. P4-T08 remains the existing `ready_for_agent` placeholder path; P5-T01D
uses migration 0013 and its own `turn-assembly` queue without editing P4 batch rows.

## Flow

The implemented flow is:

```text
WhatsApp ingress transaction
  -> PostgreSQL commit
  -> best-effort opaque conversation wake-up
  -> PostgreSQL candidate scanner
  -> BullMQ conversation-processing job: { conversationId }
  -> Redis per-conversation lock
  -> PostgreSQL batch and membership claim
  -> bounded debounce or maximum-wait cut
  -> configured turn processor
  -> PostgreSQL ready_for_agent batch
```

The wake-up is an optimization after the ingress transaction. A Redis enqueue failure does not roll back an
accepted inbound event or message; the scanner can discover the still-eligible PostgreSQL work later.

## PostgreSQL authority

Migration `0009_conversation_processing.sql` adds:

- `conversation_processing_batches` for durable batch state, claim ownership, lease expiry, retry timing,
  and the placeholder processor result.
- `conversation_processing_batch_messages` for durable ordered membership.

The existing `messages` rows remain authoritative inbound records and remain in their received/pending state
for this placeholder phase. A unique `message_id` membership constraint prevents the same source message from
being assigned to two batches. Composite foreign keys keep batches and members inside their conversation.
PostgreSQL owns eligibility, ordering, membership, status, attempts, and recovery. Redis holds operational
locks and BullMQ jobs only.

Unbatched inbound messages are selected in deterministic `created_at ASC, id ASC` order. Timestamps are
stored as timezone-aware PostgreSQL values and are returned as UTC values by the repository.

## Queue contract

The approved queue is `conversation-processing`. The job name is `process-conversation`, the stable job ID is
`conversation-<conversation UUID>`, and the payload is exactly:

```json
{"conversationId":"<opaque internal UUID>"}
```

Conversation job attempts are `1`. PostgreSQL owns business retry and recovery decisions. Message text,
phone-like identifiers, channel identifiers, external identities, customer data, recipient data, keys, and
provider responses do not enter Redis.

Stable job IDs make a duplicate wake-up harmless while a job is active. Handled jobs are removed so a later
PostgreSQL-eligible wake-up can reuse the stable ID.

## Scanner and wake-up behavior

The scanner performs bounded stale-batch recovery and candidate discovery. It enqueues only conversations
with unbatched inbound messages or eligible failed/stale batch work. It does not enqueue future, completed,
or otherwise ineligible work.

WhatsApp ingress requests persist the inbox event, identity, conversation, and message in one transaction.
Only after that transaction commits does ingress request an opaque conversation wake-up. The wake-up is
best-effort and is not part of the public response contract. Duplicate wake-ups are deduplicated by the
stable job ID, and scanner recovery preserves work when Redis is unavailable.

## Lock ownership

Each processing attempt obtains a namespaced Redis key using `SET ... NX PX` and a cryptographically random
ownership token. Release and renewal use Lua compare-and-delete and compare-and-expire operations, so a
non-owner cannot release or extend another worker's lock. Renewal runs below the lock TTL; loss of ownership
causes the processor to stop safely rather than continue as the owner.

Contention is bounded. A worker records contention, applies bounded jitter, and uses a delayed BullMQ wake-up
until the configured contention limit is reached. The queue remains operational only; the PostgreSQL batch
claim and lease are the durable authority.

## Debounce and deterministic batching

After claiming a conversation, the service waits for the configured debounce window while checking for newly
arrived inbound messages. The window is bounded by `CONVERSATION_DEBOUNCE_MAX_WAIT_MS`; reaching that limit
cuts the batch even if messages continue to arrive. Messages that arrive after the cut remain unbatched and
eligible for a later wake-up.

Batch membership is written durably before the placeholder processor runs. Membership positions follow
`created_at ASC, id ASC`, and the batch stores the first/last message and received-time boundaries. The
database unique membership constraint, transaction-scoped claim, per-conversation lock, and stable job ID
work together to prevent duplicate processing in the verified two-Worker scenarios.

## Processing boundary

The default processor receives the conversation ID and ordered message IDs, then returns the explicit
`ready_for_agent` placeholder result. It does not read or write model state, call an Agent, create a booking,
create an Outbox row, send WhatsApp or Telegram messages, or emit a customer response. A separately
configured Phase 4 acceptance observer may replace only this processor in a fail-closed local run. While
armed, the first eligible direct WhatsApp sender claims one PostgreSQL run using internal identity and
conversation UUIDs; it creates one deterministic canonical message plus Outbox row under PostgreSQL
idempotency and still returns `ready_for_agent`. This temporary claim is not a product sender allow-list; the
existing Outbox Dispatcher remains the only sender. It does not claim Agent behavior or production readiness. See
[phase4-messaging-acceptance.md](phase4-messaging-acceptance.md).

A future Agent may consume the durable batch through a separately reviewed contract; this task does not
choose that contract.

## Failure and recovery

Processing failures are recorded in PostgreSQL with a bounded failure code and future availability time.
BullMQ does not independently retry the business operation. A stale pre-processing claim is recovered by the
scanner, while a lock loss or processing failure does not silently mark a batch complete. The implementation
does not claim exactly-once execution; it relies on durable state, ownership checks, and idempotent future
processors.

The live Redis outage verification uses the fail-closed Model B behavior: stopping Redis leaves PostgreSQL
work eligible, the scanner reports a sanitized enqueue failure, and a fresh queue runtime/service restart
resumes the pending work after Redis is restored. This is not an automatic reconnect claim.

Worker shutdown is bounded. A worker can be stopped before processing and restarted with the same PostgreSQL
state; the scanner and stable job contract resume the pending conversation without losing the source message.

## P5-T01D handoff

When the P5 successor is explicitly enabled, authenticated WhatsApp ingress persists the source message and
then requests an opaque turn wake-up. PostgreSQL owns `normalized_turns`, deterministic message membership,
quiet/max-wait deadlines, optional bounded presence metadata, media readiness, and finalization. The
`turn-assembly` job contains only `{ normalizedTurnId }`; the worker reloads PostgreSQL state and projects a
strict `NormalizedTurn`/`TurnPart` contract. No Agent or customer reply is invoked. See
[presence-aware-turn-assembly.md](presence-aware-turn-assembly.md).

## Runtime and health

Conversation processing is disabled by default and is available only in the PostgreSQL runtime with the
validated Redis queue foundation enabled. JSON mode exposes an unavailable/disabled service and does not
attempt Redis work. Runtime composition starts the scanner and Worker after queue and PostgreSQL readiness,
and closes them before queue shutdown.

Internal health reports enabled/status, scanner activity, Worker state, bounded queue counts, lock
contentions, renewals, ownership losses, batch counts, debounce/max-wait counts, failures, and stale recovery.
It does not expose payloads, message text, external identities, lock tokens, credentials, or Redis URLs.

## Verification evidence

The focused `server/tests/conversation-ordering.test.js` suite passed 9/9 with zero skips against disposable
localhost-only PostgreSQL and Redis targets. It verified deterministic ordering, bounded debounce and
maximum wait, opaque job serialization, two-Worker same-conversation serialization, different-conversation
concurrency, lock renewal and ownership protection, Worker restart, namespace-scoped cleanup with an outside
sentinel, and Redis stop/start recovery. No `FLUSHALL` or `FLUSHDB` was used and no real connector was used.

The focused `server/tests/phase4-acceptance.test.js` suite additionally passed 19/19 with zero skips, covering
the durable first-sender claim, concurrent claim contention, generated-schema PostgreSQL idempotency, and a
real disposable Redis/BullMQ conversation job producing one Outbox action while preserving `ready_for_agent`.
The live corrective gate verified one controlled inbound message and one fixed WAHA response. WAHA restart and
session stop/start did not duplicate the response. Exact byte replay of the original provider envelope remains
unverified because raw webhook payloads are not retained; a safe reconstructed duplicate was used instead.

The full aggregate regression is a separate completion gate and must be reported from the latest serial-safe
run. No exactly-once execution or provider delivery claim is implied by the acceptance observer.

## Remaining limits

Production Redis provisioning, deployment topology, queue monitoring, retention policy, cross-host load
testing, distributed operational limits, and the future Agent consumer remain pending. Exact production
values for scan intervals, worker concurrency, lock timing, debounce, queue hosting, and operational alerts
remain configuration or deployment decisions. No production data or real WhatsApp/Telegram traffic was used.
