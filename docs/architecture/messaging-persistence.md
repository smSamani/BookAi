# Messaging Persistence Foundation

P4-T02 implements the PostgreSQL persistence foundation, P4-T05 adds the authenticated WhatsApp ingress
write path, P4-T06A adds protected direct-recipient storage plus Outbox delivery-safety prerequisites, P4-T06
adds the PostgreSQL-authoritative Outbox dispatcher, and P4-T08 adds the conversation-ordering boundary.
The Phase 4 corrective gate adds a disabled-by-default acceptance observer that uses these existing
boundaries without introducing a new persistence model. These are additive database, repository, HTTP,
queue, and Worker changes; they do not implement Telegram, Agent orchestration, ACK processing, or general
automatic customer replies.

## Implemented schema

Migration `0006_messaging_persistence.sql` adds the messaging tables and
`0007_unlinked_messaging_identity.sql` adds the nullable ownership prerequisite:

- `channel_identities` for customer-scoped channel identity hashes and protected connector identifiers.
- `conversations` for one active or human-paused conversation per channel identity.
- `inbound_events` for durable inbound-event deduplication and processing state.
- `outbox_messages` for durable outbound content, idempotency, attempts, delivery state, and retry timing.
- Migration `0008_outbound_delivery_prerequisites.sql` adds encrypted recipient-target envelope metadata,
  explicit lease ownership/expiry, send phases, canonical outbound-message enforcement, terminal-state
  checks, and stale-lease recovery indexes/triggers.
- Migration `0009_conversation_processing.sql` adds durable conversation-processing batches and ordered
  message membership. It keeps source inbound messages authoritative and enforces one batch membership per
  message.
- Migration `0010_phase4_acceptance_claim.sql` adds the one-shot Phase 4 acceptance run claim. It stores only
  internal channel-identity, conversation, and Outbox UUIDs and enforces one armed/claimed response run.
- `channel_identities.customer_id` and `conversations.customer_id` may be null for an unlinked direct
  WhatsApp contact; linked rows retain the existing foreign-key behavior.
- `conversations.channel_identity_id` has a direct restrictive foreign key in addition to the retained
  composite ownership foreign key, and partial lookup indexes support unlinked rows.

The existing `messages` table is extended rather than replaced. Its website Repair Chat shape remains
compatible while it gains channel-neutral content type, sender type, protected/sanitized text, metadata,
identity references, failure state, conversation foreign keys, and delivery-oriented status values. The
existing `message_type`, `body`, and website channel fields remain for the legacy Repair Chat bridge.
Message delivery timestamps (`sent_at`, `delivered_at`) are backfilled for existing sent/delivered/read
rows and constrained for new delivery transitions.

PostgreSQL constraints enforce channel/status/content enumerations, identity and conversation ownership,
conversation-local replies, protected-value length limits, object-shaped metadata, idempotency uniqueness,
outbox recipient ownership, and bounded attempt counts. The database stores timestamps as timezone-aware
values and repository projections return ISO UTC strings.

## Accepted first-contact identity policy

[ADR-012](decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md) accepts an
unlinked-first policy for direct WhatsApp contacts. `0007_unlinked_messaging_identity.sql` allows a direct
channel identity and its conversation to exist with a null customer link while preserving all existing
linked rows. A direct channel identity remains unique by channel and external identity hash, and the
existing one-open-conversation-per-identity rule remains in force for both linked and unlinked identities.
The direct identity foreign key proves identity existence; the retained composite identity/customer foreign
key continues to enforce linked-row consistency.

No provisional customer is created from a display name, phone-like provider identifier, tracking reference,
message content, or model inference. Customer linkage is a separate Core API operation requiring an
approved authenticated website handoff or an authorized, audited staff-assisted link. HMAC/connector
authentication is not proof of customer ownership, and `verified_at` must remain unset until the explicit
link evidence is accepted. Customer-sensitive booking, tracking, Repair Chat, and status operations remain
blocked while the conversation is unlinked.

Authenticated group events are outside the initial customer workflow. P4-T05 retains a processed inbound
event for deduplication/audit, but creates no customer, direct conversation, customer-scoped message,
booking, Outbox record, Redis job, or Agent business job from a group chat.

## Identity normalization and protection

External channel user IDs are normalized with Unicode NFKC normalization and trimming before hashing. The
stored lookup key is a lowercase SHA-256 digest of `channel + ":" + normalizedExternalUserId`, so the same
identity resolves deterministically only within its channel. The raw connector identifier is never indexed
or returned by a mapper. A direct WhatsApp `externalChatId` is separately protected with the versioned
AES-256-GCM envelope implemented by `server/security/recipientTargetProtector.js`; the deterministic hash
and recoverable delivery target remain separate values and purposes. The legacy
`external_user_id_protected` column is not reused for this envelope.

## Repository boundary

The PostgreSQL repository bundle now exposes:

- `channelIdentityRepository`
- `conversationRepository`
- `messageRepository`
- `inboundEventRepository`
- `outboxRepository`
- `conversationProcessingRepository`

The repository methods validate identifiers, status transitions, bounded list sizes, JSON metadata, and
idempotency keys before parameterized SQL. Inbound event and message creation are idempotent when an
external identifier or dedupe key is supplied. Outbox claims use a transaction, row locks, `SKIP LOCKED`,
an explicit lease token/expiry, and `send_phase`; each claim increments the attempt count atomically.
Canonical outbound messages, submission-start, provider acceptance, transient reschedule, unknown-outcome,
and stale-lease recovery operations are exposed as narrow repository methods. Caller-owned transactions
can compose all repository writes through `createPostgresRepositories({ client })`.

The JSON compatibility bundle exposes the same interface shape but fails closed for channel-neutral
messaging operations. It does not create a memory store or perform PostgreSQL/JSON dual writes. Existing
website Repair Chat remains available through its legacy JSON bridge when JSON mode is explicitly selected.

Nullable-aware repository behavior now accepts `customerId: null` for channel identity creation/resolution and
conversation creation/resolution, returns null ownership safely, and keeps explicit customer linking behind
the existing repository boundary. Automatic relinking is rejected; ingress derives an existing linked
customer from the stored identity and never accepts customer ownership from the webhook payload. The
PostgreSQL message repository requires a conversation rather than a customer, so an unlinked inbound
message can be persisted while customer-scoped reads and writes remain a linked service/API concern.

The WhatsApp ingress service verifies the connector signature, hashes the exact raw body, persists an
`inbound_events` row, resolves an identity and active conversation, persists the inbound message, and marks
the event processed in one PostgreSQL transaction. JSON mode remains fail-closed. Event IDs are unique in the
existing inbox constraint; message delivery deduplication uses the existing external-message lookup plus a
transaction-scoped PostgreSQL advisory lock and content-conflict check without changing migration `0006`.
The transaction itself does not depend on Redis. When P4-T08 is enabled, ingress requests an opaque
conversation-processing wake-up only after the transaction commits; enqueue failure is logged as a safe
category and does not roll back the accepted event or message.

## Sensitive data

Raw connector identifiers, recipient ciphertext, inbound payloads, and protected message text are not
returned by general domain mappers; projections expose only presence flags and sanitized values. The
explicit delivery-context projection contains ciphertext metadata only and never plaintext. Metadata
rejects secret-shaped keys. Failure codes are redacted and bounded. The repository does not print database
URLs, payloads, customer records, recipient targets, or provider credentials.

## Outbox dispatch boundary

P4-T06 uses the approved `outbound-dispatch` queue with a stable `outbox-<UUID>` job ID and the exact
payload `{ outboxId }`. The scanner lists bounded PostgreSQL-authoritative work, recovers expired leases,
and leaves rows unchanged when Redis enqueue fails. The Worker claims through the repository lease
protocol, loads the canonical outbound message and protected recipient projection, commits
`submission_started` before calling the Adapter, and then records accepted, retryable, dead-letter, or
ambiguous outcomes. Redis is operational only; the Outbox and canonical message remain the durable record.
See [outbox-dispatcher.md](outbox-dispatcher.md) for the state machine, recovery, health, and redaction
boundary. The code and isolated PostgreSQL path are implemented, and the dedicated Redis/BullMQ Dispatcher
suite passed against a disposable localhost-only Redis target. The live gate verified two-Worker competition,
PostgreSQL-owned retry/exhaustion, stale recovery, namespace cleanup, and stop/start recovery. The current
transient retry state is `failed/not_started` with a future `available_at`, as provided by the existing
repository contract. WAHA production registration, ACK processing, Telegram, Agent orchestration, and
production cutover remain pending. `server/db/schema.sql` remains a legacy pointer; versioned migrations
are authoritative.

P4-T05 does not create Outbox records, enqueue work, or call WAHA. P4-T06 does not add automatic customer
replies or Agent-generated content. P4-T08 may enqueue a post-commit conversation wake-up, but it does not
create an Outbox record, call a channel, or invoke an Agent.

## Conversation-ordering boundary

P4-T08 uses the approved `conversation-processing` queue with job name `process-conversation`, stable job ID
`conversation-<UUID>`, BullMQ attempts `1`, and the exact payload `{ conversationId }`. The payload contains no
message text, phone-like identifier, channel identifier, external identity, customer data, or provider data.
The scanner discovers unbatched inbound messages and eligible failed/stale batches from PostgreSQL; Redis is
operational only.

The service acquires a random-token Redis lock with compare-and-release/renew semantics, claims a durable
PostgreSQL batch, waits through bounded debounce/max-wait timing, and records ordered membership using
`created_at ASC, id ASC`. A unique message membership constraint prevents a source message from entering two
batches. The default processor is a `ready_for_agent` placeholder: source messages remain in their current
received/pending state and no Agent, booking, Outbox, WhatsApp, Telegram, or customer-response side effect is
performed. A fail-closed Phase 4 acceptance mode can let the first eligible direct sender claim one durable
run, then create one fixed canonical response and one idempotent Outbox row while preserving
`ready_for_agent`; the claim stores only internal UUIDs and is not a product sender allow-list. The existing
Outbox Dispatcher remains the only sender. It is an acceptance observer, not general Agent behavior. See
[conversation-ordering.md](conversation-ordering.md) and [phase4-messaging-acceptance.md](phase4-messaging-acceptance.md)
for the state, lifecycle, and verification boundary.

## Operations and deferred lifecycle decisions

For pending work, inspect `inbound_events.processing_status` and `outbox_messages.status/send_phase`
together with `received_at` or `available_at`. Conversation-processing operators also inspect
`conversation_processing_batches.status`, `available_at`, and lease fields through the repository rather
than manually changing rows. Migration status is checked with
`npm run db:migrate:status`, and focused verification uses the messaging, ingress, recipient-protector,
Outbox dispatcher, and conversation-ordering suites against an explicit isolated `TEST_DATABASE_URL`.
Production migration, backup/recovery rehearsal, key rotation, retention, archival, deletion, manual
reconciliation, Redis provisioning, and operational alert thresholds remain undecided. The live acceptance
run used a real WAHA session and one controlled message; it is not a production cutover or a general
customer-response claim.

## Verification

The focused integration suites are `server/tests/db-messaging.test.js`,
`server/tests/outbox-delivery-safety.test.js`, `server/tests/outbox-dispatcher-postgres.test.js`, and
`server/tests/whatsapp-ingress.test.js`; unit coverage is in `server/tests/recipient-target-protector.test.js`
and `server/tests/outbox-dispatcher.test.js`. They require an explicit safe `TEST_DATABASE_URL`, create a
generated schema, apply all migrations, and remove only that schema. They cover nullable ownership,
constraints and indexes, concurrent identity/conversation/message/event/outbox deduplication, message
projection safety, HMAC/raw-body validation, persist-first event processing, group/session-status behavior,
event hash conflicts, protected recipient persistence, canonical-message enforcement, lease ownership,
phase transitions, stale recovery, JSON fail-closed behavior, and multi-repository rollback. The dispatcher
suite additionally verifies canonical acceptance, duplicate no-op, opaque job production, Redis-failure
preservation, and ambiguous quarantine with a synthetic Adapter. The dedicated
`server/tests/outbox-dispatcher-redis.integration.test.js` suite passed 11/11 with zero skips against a
disposable Redis database and synthetic Adapter, including real queue processing, competing Workers,
retry scheduling, exhaustion, stale recovery, and Redis stop/start recovery. The hard-stop scenario
requires a fresh queue runtime and dispatcher restart. No WAHA send, real WhatsApp traffic, or production
migration was used. `server/tests/conversation-ordering.test.js` passed 9/9 with zero skips against
disposable PostgreSQL and Redis targets, covering deterministic ordering, debounce/max-wait, two-Worker
serialization and cross-conversation concurrency, lock ownership/renewal, Worker restart, namespace cleanup,
and Redis stop/start recovery. No `FLUSHALL` or `FLUSHDB` was used.

`server/tests/phase4-acceptance.test.js` passed 19/19 with zero skips, including the durable internal
first-sender claim and concurrent claim boundary. The live corrective run then verified one inbound acceptance
batch, one canonical acceptance Outbox action, and one fixed WAHA response. WAHA container restart and
session stop/start both recovered the WEBJS session without another response. The safe duplicate replay used a
reconstructed provider-shaped payload because raw provider envelopes are not retained; it proved no additional
message, batch, Outbox row, or response for the repeated event, but is not an exact replay of the original
provider bytes.
