# Outbox Delivery-Safety Prerequisites

P4-T06A adds the persistence and security prerequisites consumed by the P4-T06 Outbox dispatcher. P4-T06
now implements the bounded scanner, BullMQ producer, delivery Worker, and Adapter orchestration described
below. It does not implement delivery-ack ingestion, automatic customer response, real WAHA traffic, or
Telegram escalation. The dedicated Redis/BullMQ verification now passes in an isolated local environment;
production provisioning and real connector delivery remain pending.

## Identity hash and recipient target

`channel_identities.external_user_id_hash` remains the deterministic lookup and uniqueness key. It is a
channel-prefixed SHA-256 digest and cannot be reversed into a provider recipient.

Direct WhatsApp ingress separately stores a recoverable delivery target in:

- `recipient_target_ciphertext`
- `recipient_target_key_version`
- `recipient_target_algorithm`
- `recipient_target_updated_at`

Only direct WhatsApp targets matching the adapter's sendable chat-id shape (`digits@c.us` or `digits@lid`)
are accepted. Group targets (`@g.us`) and other provider identifiers never receive a sendable protected
target. Historical identities without these fields remain valid for lookup and inbound history but are
non-sendable until a later authenticated direct event supplies a valid target.

## Encryption

`server/security/recipientTargetProtector.js` uses Node's built-in `aes-256-gcm`. Each encryption uses a
random 12-byte IV and produces a bounded versioned envelope:

```text
rt1.<key-version>.<iv>.<authentication-tag>.<ciphertext>
```

The channel, identity UUID, and envelope version are authenticated additional data. Authentication
failure is returned as a stable sanitized error category. The target is normalized before encryption;
the key is never written to PostgreSQL, returned by a mapper, logged, or included in configuration
serialization. The old `external_user_id_protected` column remains legacy storage and is not reused for
this purpose.

The active key is injected through `MESSAGING_IDENTITY_ENCRYPTION_KEY` and its non-secret version label
through `MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION`. The key must be canonical base64 encoding of exactly
32 bytes. WhatsApp ingress fails closed when the key is missing or malformed. A future key-ring and
rotation procedure must retain old versions until all ciphertext has been re-encrypted; no rotation job
or external KMS integration exists yet.

## Ingress persistence

After raw-body HMAC verification and adapter normalization, direct ingress protects `externalChatId` in
the same PostgreSQL transaction that resolves the identity, conversation, and inbound message. The hash
continues to be computed from `externalUserId`; the target is never derived from the hash. Duplicate event
and message behavior remains unchanged. Group and self-sent events do not create a direct customer
identity, conversation, message, or Outbox row. No Customer is created from a channel identifier.

The protected target is refreshed for a valid direct event, which also permits a later explicit key-version
refresh when the runtime protector is configured for it. Public and general identity mappings expose only
`hasProtectedRecipientTarget`; they do not expose ciphertext. The explicit
`getProtectedRecipientTarget()` operation and `findOutboxDeliveryContext()` result are delivery-scoped
internal projections. They still return an encrypted envelope, never plaintext.

## Canonical outbound message

Migration `0008_outbound_delivery_prerequisites.sql` makes `outbox_messages.message_id` non-null and
adds a database trigger that requires the referenced message to be outbound and to match the Outbox
conversation, channel, and recipient identity. Repository creation applies the same checks before SQL.
An inbound message cannot be used as an Outbox canonical message. A partial unique index permits at most
one active Outbox row per canonical message; a dead-letter row is not an active delivery.

The migration is additive and transactional. It does not backfill plaintext targets or invent message
content. Existing rows with null canonical messages, unreconciled processing state, or duplicate active
records stop migration rather than being silently changed. The migration also normalizes historical
terminal send phases before adding the new constraints. Migration `0006` and `0007` remain immutable.

## Lease model

Outbox claims use explicit `lease_token`, bounded `lease_owner`, `lease_acquired_at`,
`lease_expires_at`, and `processing_started_at` fields. A claim transaction locks eligible rows with
`FOR UPDATE SKIP LOCKED`, increments `attempt_count`, sets `status = processing`, sets
`send_phase = claimed`, and commits before any future provider call. Every state-changing processing
operation requires the matching unguessable lease token; `updated_at` is not lease authority.

The P4-T06 Worker protocol is:

1. Claim an eligible `pending/not_started` row and commit the lease.
2. Verify the lease, set `submission_started`, and commit immediately before the provider call.
3. Call `WhatsAppAdapter.sendText()` outside the database transaction.
4. On known acceptance, verify the lease, persist the provider external message ID, set Outbox
   `sent/provider_accepted`, update the canonical outbound message, clear the lease, and commit.
5. On a known pre-accept transient error, set `failed/not_started`, schedule a bounded retry, store a
   sanitized failure, clear the lease, and commit.
6. On a permanent error, transition to failed or dead-letter with a sanitized failure and clear the
   lease.
7. On an ambiguous result, quarantine the row as `failed/outcome_unknown` and do not resend.

The repository provides claim, submission-start, acceptance, transient-reschedule, permanent-failure,
unknown-outcome, delivery-context, and expired-lease recovery primitives. The P4-T06 delivery service
calls the Adapter only after the submission boundary and the scanner enqueues only opaque Outbox IDs.

## Send phases and recovery

The supported phases are:

| Status | Send phase | Meaning |
| --- | --- | --- |
| `pending` | `not_started` | Eligible when available and below the attempt limit. |
| `processing` | `claimed` | A worker owns an active lease; provider submission has not started. |
| `processing` | `submission_started` | A provider write may be in flight or its result is not yet durable. |
| `sent`, `delivered`, `read` | `provider_accepted` | Provider acceptance and external message ID are durable. |
| `failed` | `outcome_unknown` | Manual reconciliation is required; automatic eligibility is disabled. |

An expired `processing/claimed` lease is safely returned to `pending/not_started` with a sanitized
recovery code. An expired `processing/submission_started` lease becomes
`failed/outcome_unknown`; it is not automatically retried because the provider may already have
accepted the message. Recovery is transactionally locked, clears stale ownership, ignores final and
dead-letter rows, and is idempotent after the first transition.

## State and privacy constraints

Database checks require processing rows to have a complete active lease, non-processing rows to have no
active lease, valid status/phase combinations, terminal timestamps, provider external IDs for accepted
states, bounded failure text, and ordered timestamps. A trigger protects an already-recorded Outbox
external message ID from replacement.

Recipient targets remain personal data despite encryption. Ciphertext backups are sensitive, deletion and
cryptographic inaccessibility remain future retention/erasure work, and no legal approval or retention
period is claimed here. Plaintext targets exist only transiently in the protector and future delivery
boundary. Keys, targets, ciphertext, raw provider responses, and customer PII are excluded from logs,
reports, OKF, and ordinary errors.

## Verification and boundary

Focused unit tests cover authenticated encryption, random IVs, tampering, context binding, key rotation
compatibility, and target validation. Isolated PostgreSQL tests cover protected-target persistence,
delivery-context projection, canonical-message rejection, lease ownership, phase transitions, and
pre-send/post-submission stale recovery. Existing ingress and messaging persistence suites continue to use
synthetic events and generated PostgreSQL schemas.

The P4-T06 unit, isolated PostgreSQL, and dedicated Redis/BullMQ dispatcher suites use synthetic values and
no network Adapter. The Redis suite passed 11/11 with zero skips against a disposable localhost-only
`redis:7.4.2-alpine` target using a tmpfs-backed `/data` path and no persistent volume, verifying real
enqueueing, Worker processing, competing Workers, retries,
exhaustion, stale recovery, namespace cleanup, and stop/start recovery. The hard-stop scenario requires a
fresh queue runtime and dispatcher restart. No real WAHA send, real WhatsApp traffic, production migration,
or data migration was run. ACK processing, automatic replies, and Telegram remain outside this task; P4-T07
is next after the required commit gate.
