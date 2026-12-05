# P7-T01 Escalation State Foundation

P7-T01 implements the durable domain foundation for Phase 7 asynchronous escalation. It accepts an
already-authorized internal escalation command and persists a versioned ticket. It does not decide whether a
customer question deserves escalation; that policy belongs to P7-T02.

## Scope and boundaries

The ticket is an asynchronous side record. Creating a pending ticket does not pause a conversation, replace
the P6-T06 primary booking or temporary status context, or keep an Agent graph run open. The current run can
finish after the ticket is committed. Booking and public-status workflows remain separate and may continue.

P7-T02 now supplies the separate unknown-answer eligibility policy. P7-T03 adds a separate atomic
active-ticket deduplication operation over this foundation. P7-T05 adds a narrow PostgreSQL-transactional
admin-answer operation. P7-T07 reads the server-generated reused-ticket result and maps the current state
to fixed customer follow-up copy without changing this lifecycle or adding a new Tool Gateway operation.

## Domain contract

`shared/contracts/escalationTicket.js` defines the strict `escalation-ticket-v1` contract and the separate
`escalation-state-machine-v1` transition version. A ticket contains only:

- server-generated `ticketId` and trusted `conversationId`;
- mandatory `sourceTurnId`, with optional opaque workflow/run UUIDs;
- the bounded category `unknown`, `human_help`, or `unsupported`;
- lifecycle status and positive `stateVersion`;
- UTC timestamps and nullable future-ready expiry capability;
- a server-generated SHA-256 fingerprint derived from a trusted normalized fingerprint;
- bounded safe context containing only optional intent, workflow type, and `en`/`tr` language.

The create command cannot supply a ticket ID, status, answer, administrator, external message ID, or
completion flag. It carries an internal `createOperationId` so infrastructure retries can be distinguished
from later semantic deduplication. The transition command carries an internal operation ID and expected
state version but never a target status. Results are metadata projections and contain no customer content.

## Identity, ownership, and correlation

The ticket UUID is the primary identity. Phone numbers, WhatsApp identifiers, booking references, Telegram
IDs, and question text are never identities. PostgreSQL binds the ticket to a conversation and uses a
composite foreign key from `(sourceTurnId, conversationId)` to the normalized-turn record. This proves the
source turn belongs to the same conversation at creation time. Customer ownership is therefore inherited
from the trusted conversation/channel identity relationship; there is no customer-selectable owner field.

Workflow and graph-run IDs are opaque correlation metadata only. They are not foreign keys because the
current Agent checkpoint/run infrastructure is not a durable escalation record and P7-T01 does not create a
second run registry.

## State model

The immutable registry in `shared/contracts/escalationTicket.js` is:

```text
pending -> notified -> answered -> delivery_pending -> completed
pending -> cancelled
pending -> expired
notified -> cancelled
notified -> expired
answered -> cancelled
delivery_pending -> failed
failed -> delivery_pending
```

`pending`, `notified`, `answered`, and `delivery_pending` are active lifecycle states. `completed`,
`cancelled`, and `expired` are terminal and cannot be reactivated. `failed` is an explicit delivery-workflow
failure state with only a future explicit retry transition; P7-T01 does not implement retries or a failure
policy. Each transition is named, versioned, persisted, and validated. Generic status mutation is not
available.

`stateVersion` starts at `1`. State-specific timestamps are assigned by the server when a transition first
enters that state and are never moved backwards. `expiresAt` is nullable capability only; P7-T08 supplies
the versioned expiry duration, reminder, and business-hours policy and applies expiry only through this
transition registry.

## PostgreSQL persistence

Migration `0017_escalation_foundation.sql` adds `escalation_tickets` and the append-only
`escalation_ticket_events` table. Additive migration `0018_escalation_ticket_deduplication.sql` adds a
partial unique index for active `(conversation_id, category, question_fingerprint)` values and fails closed
when active duplicates require reconciliation. The ticket row is authoritative. The event table records
creation and transition operation IDs, safe fingerprints, old/new statuses, state versions, and timestamps
for audit and idempotent replay. Answer content and Telegram provider correlation are stored separately in
the P7-T05 `escalation_ticket_answers` table; the ticket/event tables still store no question text, phone,
email, address, postcode, booking state, or raw provider payload.

The repository exposes only bounded operations:

```text
createTicket
createTicketWithPendingDeduplication
getTicketForConversation
listTicketsForConversation
transitionTicket
acceptAdminAnswer
```

There is no unrestricted customer-facing `findById`, generic `updateTicket`, delete, or caller-selected
status method. Source-turn ownership, ticket ownership, schema constraints, and transaction boundaries are
enforced in PostgreSQL. The service validates commands, computes fingerprints, generates ticket IDs,
enforces safe error mapping, and delegates persistence.

## Idempotency and concurrency

Creation uses the internal create operation ID and database uniqueness constraints. Replaying the same
operation returns the original ticket without creating another event or ticket; reusing the operation ID
with different safe inputs is rejected. P7-T03's separate creation operation additionally uses the partial
active-ticket index to reuse a matching ticket from another source turn. The semantic key is scoped to the
trusted conversation and category, and terminal tickets are excluded.

Transitions use a globally unique operation ID and an append-only event. An exact replay returns the original
transition result without advancing state. A different operation must supply the current expected version;
the row lock and compare-and-set update allow one concurrent writer and return a safe version conflict to
the other. Failed database transactions leave the ticket state unchanged.

## Future-task boundaries

- P7-T02 decides which unknown or unsupported turns should create a ticket; its implementation is documented
  in [the unknown-answer policy](unknown-answer-policy.md).
- P7-T03 adds semantic repeated-question deduplication for active tickets. P7-T07 consumes its
  server-generated reused result and adds read-only customer pending-status behavior without another
  lifecycle transition.
- P7-T04 adds Telegram notification and external-correlation records if needed.
- P7-T05 accepts authorized admin replies, persists one bounded versioned answer, and atomically applies
  only `notified -> answered`; it does not deliver the answer to a customer.
- P7-T06 owns asynchronous customer answer delivery and Outbox integration.
- P7-T07 consumes reused-ticket evidence for customer pending-follow-up behavior and copy; it does not
  change this state machine.
- P7-T08 owns the versioned reminder, expiry, and business-hours policy; Telegram notification retry remains
  owned by the P7-T04 notification boundary.
- P7-T09 owns staff dashboard/AI Operations views.

P5-T03 remains the intent classifier, P5-T06 remains the repair-guidance directive boundary, P5-T07 remains
the customer-response boundary, and P6-T06 remains the booking/status workflow-context boundary. None is
automatically coupled to this ticket foundation.

## Security and privacy

The service logs only opaque ticket, conversation, source-turn, operation, category, status, version, and
safe outcome metadata. It does not log raw questions, customer contact/address values, booking or status
references, draft state, provider payloads, or credentials. The strict contract rejects unknown keys,
malformed UUIDs, invalid fingerprints, unsupported states/actions, prototype-pollution keys, and oversized
safe context.

## Verification

The focused contract suite covers strictness, versioning, prototype-pollution rejection, immutable
transitions, server-owned identity, semantic deduplication input, and the no-Telegram/no-wait boundary. The
isolated PostgreSQL suite covers the full migration chain through `0020`, active-ticket reuse, concurrent
duplicate creation, terminal non-reuse, source-turn ownership, cross-conversation isolation, and the
continued booking/status context boundary while a ticket is pending. The P7-T05 suite additionally covers
atomic answer persistence, exact notification correlation, replay, competing replies, authorization, and
restart reload. P7-T07 adds read-only lifecycle mapping, fixed EN/TR directive parity, and restart-safe
follow-up projection without a transition or notification resend.

Phase 7 remains in progress. P7-T07 and P7-T08 are complete; dashboard behavior remains deferred, and this
document does not activate global customer routing.
