# Phase 4 Messaging Acceptance

Status: Corrective acceptance boundary verified; production messaging remains pending

This document records the corrective gate for the Phase 4 messaging path. It is an acceptance observer, not
the Agent, a customer-support workflow, or a new P4/P5 task.

## Acceptance-only runtime mode

The normal conversation processor remains the `ready_for_agent` placeholder. A separately configured,
fail-closed mode may observe one direct WhatsApp conversation and create one deterministic response. The only
arming input is:

```text
PHASE4_LIVE_ACCEPTANCE_ENABLED=true
```

The mode does not require, read, or match a configured sender number. The first eligible direct WhatsApp
sender claims the acceptance run atomically in PostgreSQL. This is a temporary operator-run acceptance
boundary, not a product sender allow-list and not a customer identity decision. After the live run the local
flag was disabled.

Enabling the mode requires PostgreSQL, the Redis/BullMQ queue, authenticated WhatsApp ingress, the Outbox
Dispatcher, and conversation processing. It fails closed for JSON or production-like runtime configuration.

## Processing boundary

The acceptance processor runs after persist-first ingress and conversation ordering. It accepts only an active
direct WhatsApp conversation whose batch contains inbound customer text from that conversation. Group chats,
self-sent messages, non-WhatsApp identities, and batches containing another message type cannot claim the run.

The durable `phase4_acceptance_runs` record is keyed by an internal run key and stores only internal UUIDs for
the claimed channel identity, conversation, and response Outbox row. Its PostgreSQL state moves through
`armed`, `claimed`, `response_created`, and `completed`; a partial unique index allows only one active run.
The claim and canonical response creation share a transaction, so concurrency and restart do not create a
second acceptance action. External channel IDs, phone-like values, message text, and provider identifiers are
not stored in the claim or queue payload.

For the eligible batch the processor creates one canonical outbound `messages` row and one PostgreSQL Outbox
row with this fixed non-sensitive text:

> iFixNow messaging acceptance test received successfully.

The processor still returns `ready_for_agent`. It does not replace the normal product workflow, call WAHA
directly, invoke an Agent, create a booking, link a customer, or send a Telegram message. The existing Outbox
Dispatcher remains the only sender.

## Focused verification

The focused acceptance suite passed 19/19 with zero skips against disposable localhost-only PostgreSQL and
Redis targets. It verifies disabled/default configuration, fail-closed dependencies, generated migration
state, durable first-sender claiming, concurrent claim contention, group/self rejection, opaque conversation
queue payloads, one Outbox action, and preservation of `ready_for_agent`.

The live run accepted one direct message containing the fixed acceptance input, persisted it through the
authenticated WAHA ingress, created one eligible `ready_for_agent` batch, and completed one PostgreSQL
acceptance run. The acceptance idempotency key identifies exactly one canonical outbound message and one Outbox
row, both now `sent`/`provider_accepted`. WAHA chat history contains exactly one fixed response from the
authenticated session. No second provider submission was made after the provider response was initially
ambiguous; the existing Outbox state was reconciled from the observed provider history.

The live WAHA service was healthy and the WEBJS session reached `WORKING`/`CONNECTED`. A container restart,
then an explicit session stop/start, restored the same session from its named volume without another message.
The backend runtime was restarted while the acceptance queue was active and resumed the durable work without a
duplicate response. Acceptance mode was disabled after verification.

Because the original WAHA envelope is not retained by the current inbox schema, an exact original-event replay
could not be reconstructed byte-for-byte. A safe provider-shaped payload reconstructed from the persisted
acceptance message was sent twice with the same event ID; both requests returned `duplicate: true`, no new
message, batch, or Outbox row was created, and no response was requested. Existing synthetic ingress tests
cover exact raw-body replay and event-hash conflict behavior. The distinction is retained as a verification
limit rather than an exactly-once claim.

During the live run WAHA returned a raw WEBJS Message identifier object from `sendText`; the adapter initially
classified that response as invalid after the provider had already accepted the send. The adapter now accepts
the provider's bounded serialized identifier shape, a regression test covers it, and the already observed send
was reconciled without resending. This does not claim exactly-once provider delivery.

## Security and operational limits

The acceptance flag must be armed only for a controlled local run and must be disabled afterward. No raw
external identity, provider credential, encryption key, message payload, or customer PII belongs in source,
queue data, logs, documentation, or OKF. Group and self-message protections remain active. PostgreSQL is the
authority; Redis carries only opaque conversation work and is not a record of acceptance state.

The acceptance observer does not implement general customer replies, Agent orchestration, delivery ACK
processing, identity linking, manual reconciliation UI, production deployment, or Phase 5. Production
credential rotation, durable encryption-key management, public monitoring, and exact provider delivery
semantics remain operational work.

## Evidence

- [Conversation ordering](conversation-ordering.md)
- [Messaging persistence](messaging-persistence.md)
- [WhatsApp adapter boundary](whatsapp-adapter.md)
- [P4-T06 Outbox dispatcher](outbox-dispatcher.md)
- [ADR-005: WAHA pilot behind a replaceable adapter](decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
- [ADR-010: Inbox, Outbox, and idempotency](decisions/ADR-010-inbox-outbox-idempotency.md)
- [Phase 4 acceptance claim migration](../../server/db/migrations/0010_phase4_acceptance_claim.sql)
