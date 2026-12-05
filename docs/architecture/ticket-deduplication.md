# P7-T03 Ticket Deduplication

P7-T03 prevents repeated escalation-worthy questions from creating ticket spam while a suitable
conversation-owned escalation ticket is still active. It is a semantic deduplication boundary only. It does
not notify Telegram, accept an administrator answer, deliver a customer response, or change the P7-T02
eligibility policy.

## Boundary

P7-T02 remains responsible for deciding whether a turn is supported, ambiguous, or escalation-worthy. Only an
escalation decision reaches this boundary. Supported booking/status/guidance turns and clarification turns do
not perform ticket lookup or create a ticket.

The deduplication request accepts the existing strict policy metadata plus a server-produced
`normalizedQuestionFingerprint`. It does not accept raw customer text, a caller-selected ticket ID/status,
authority state, Telegram data, provider payload, or an arbitrary patch. The fingerprint is an opaque input to
the persistence boundary; the ticket record stores only a server-derived SHA-256 fingerprint.

## Canonical question fingerprint

The server helper uses `ticket-question-fingerprint-v1` and hashes a bounded canonical tuple containing the
deduplication category, optional `en`/`tr` language, and normalized question text. Normalization applies
Unicode NFKC, removes control and formatting characters, treats punctuation and symbols as separators,
collapses whitespace, trims, applies the bounded locale lower-case rule, and rejects an empty or over-sized
value.

This is exact deterministic normalization, not fuzzy matching, an embedding, an LLM judgment, or a search over
customer history. The raw question is transient input to the trusted server-side helper and is not persisted or
logged. Category and language are part of the tuple so an `unknown` ticket cannot silently absorb a distinct
`human_help` or differently localized escalation.

## Reuse rule

The PostgreSQL repository considers these statuses reusable for the same conversation, category, and persisted
question fingerprint:

```text
pending
notified
answered
delivery_pending
```

`completed`, `cancelled`, and `expired` tickets are terminal and are never reused. `failed` is not treated as an
active deduplication state; its future retry semantics belong to later delivery work. There is no time-window
heuristic in P7-T03. The active-state rule remains bounded until the later reminder/expiry policy is defined.

An active matching ticket is returned as `created: false` and `deduplicated: true`. A terminal matching ticket
does not suppress a new escalation from a new operation. An exact replay of an earlier create operation still
returns that operation's original ticket projection, including its terminal status, without creating a new
ticket. Deduplication is scoped by the trusted conversation ID, so the same fingerprint in two conversations
creates two independent tickets.

## Atomic persistence and concurrency

Migration `0018_escalation_ticket_deduplication.sql` adds a partial unique PostgreSQL index over
`(conversation_id, category, question_fingerprint)` for the reusable statuses. It first fails closed if an
existing database contains active duplicates that require operational reconciliation. The migration is
additive and does not rewrite `0017`.

The repository transaction performs these steps:

1. Validate source-turn ownership against the conversation.
2. Resolve an exact `createOperationId` replay before semantic lookup.
3. Attempt one insert protected by the active partial unique index.
4. On a unique conflict, lock and return the matching active ticket.
5. Append the creation event only for a newly inserted ticket.

Concurrent repeated turns therefore produce one created ticket and one deduplicated result, while a later
turn can create a new ticket after the prior ticket is terminal. PostgreSQL remains authoritative; no in-memory
map, Redis key, queue job, or process-local cache decides ticket identity.

## Result and lifecycle boundary

The service returns the policy result, whether a ticket was created, whether semantic deduplication occurred,
and a bounded ticket projection. The existing P7-T01 state version, transition rules, source ownership, and
exact operation idempotency remain authoritative.

P7-T03 does not add admin allow-list handling, reply correlation, customer delivery, pending follow-up copy,
reminders, expiry policy, business hours, dashboard behavior, or global production routing. When a new
ticket is created, the service may best-effort schedule the disabled-by-default P7-T04 notification intent
without waiting for persistence or provider delivery; a reused ticket never schedules a second notification.
P7-T07 consumes the server-generated reused result and reads the current ticket state for its customer-facing
directive. P7-T05 through P7-T09 remain separate boundaries. A pending or reused ticket remains independent
asynchronous side-state and does not keep the current Agent run open or stop booking/status workflows.

## Security and privacy

Only opaque UUIDs, bounded categories/language metadata, statuses, versions, timestamps, and hashes cross the
persistence/logging boundary. Phone numbers, WhatsApp identifiers, raw questions, message text, secrets,
provider payloads, and customer-selected state are rejected or excluded. Conversation ownership is checked by
PostgreSQL; a customer-provided identifier cannot widen the lookup scope.

## Verification

The focused tests cover canonical normalization, strict opaque-fingerprint input, prototype-pollution and
arbitrary-key rejection, non-escalation behavior, new/reused result mapping, active-state reuse, terminal
non-reuse, concurrent PostgreSQL creation, cross-conversation isolation, and the invariant that only a new
ticket schedules the initial notification. P7-T07 adds separate lifecycle/read-only response tests. The
migration suite verifies ordered application and idempotence of the full chain through `0018`. No Telegram
customer reply or delivery workflow is part of this component.
