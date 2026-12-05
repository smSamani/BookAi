# ADR-010: Durable Inbox, Outbox, and Idempotency Model

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-01, R-03, R-04, R-08, R-09, R-11, R-12, R-13, R-15, R-18, R-19, R-23, R-24, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-001: PostgreSQL as durable production persistence](ADR-001-postgresql-durable-persistence.md)
  - [ADR-004: Redis and BullMQ for durable asynchronous processing](ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-005: WAHA pilot behind a replaceable WhatsApp adapter](ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-006: Telegram escalation as a durable asynchronous ticket workflow](ADR-006-telegram-escalation-ticket-workflow.md)
  - [ADR-007: Explicit LangGraph StateGraph for customer orchestration](ADR-007-explicit-langgraph-stategraph.md)
  - [OKF booking lifecycle](../../../okf/architecture/data-flows/booking-lifecycle.md)
  - [OKF REST API](../../../okf/interfaces/apis/rest-api.md)
- Supersedes: None
- Superseded by: None

## Context

Future WhatsApp and Telegram integrations may deliver duplicates because of webhook retries, queue
retries, worker crashes, connector reconnects, timeouts after successful side effects, Telegram duplicate
updates, and customer rapid-message bursts. The current repository has no inbox records, outbox records,
durable message deduplication, database idempotency constraints, reliable delivery state, dead-letter
workflow, Agent runtime, or queue workers.

ADR-001 makes PostgreSQL the future authoritative store. ADR-004 selects Redis/BullMQ for operational
queueing but keeps Redis non-authoritative. ADR-005 and ADR-006 require adapter/outbox behavior for
WhatsApp and Telegram. ADR-007 requires graph nodes to queue outbound messages rather than send directly.

## Decision drivers

- External webhooks and queues are at-least-once in practice.
- Worker restarts must not lose accepted work.
- Retrying uncertain outcomes must not duplicate bookings, replies, or tickets.
- Outbound delivery state must be separate from business state.
- Redis queue data must be recoverable from authoritative database records.
- Each original customer message must be retained even when rapid messages are combined for one turn.

## Decision

All inbound channel events and outbound customer messages will use durable inbox/outbox processing with
database-enforced idempotency. External webhooks, queue retries, worker restarts, and uncertain network
outcomes must not create duplicate bookings, messages, or escalation tickets.

This ADR does not add inbox/outbox tables, migrations, queue workers, adapter code, API changes, or
idempotency implementation. Implementation is pending.

## Detailed rules

1. Every inbound event must be persisted before processing.
2. The inbound HTTP endpoint must return only after durable acceptance.
3. Full Agent processing must not occur inside the webhook request.
4. External event IDs must be deduplicated.
5. External message IDs must be deduplicated.
6. Payload hashes may be used for forensic support.
7. Every outbound message must first be written to an outbox.
8. Graph nodes must not call WhatsApp or Telegram directly.
9. Outbox dispatchers must claim work safely.
10. Delivery attempts must be recorded.
11. Transient failures must retry with backoff.
12. Permanent failures must become dead-letter items.
13. Uncertain outcomes must be reconciled before retrying side effects.
14. Every business side effect must use a stable idempotency key.
15. Database unique constraints must enforce idempotency.
16. Application-only duplicate checks are insufficient.
17. Queue-level deduplication is helpful but not authoritative.
18. Booking creation must use a stable key based on the confirmed draft version.
19. One confirmed draft version may create at most one booking.
20. One logical Agent response may create at most one outbound message.
21. One source customer question may create at most one active escalation ticket within the configured
    deduplication window.
22. One accepted admin answer version may create at most one customer delivery.
23. Telegram update IDs must be deduplicated.
24. Delivery status must be tracked separately from business state.
25. Connector receipt capabilities must not be fabricated when unavailable.
26. Message processing for one conversation must remain ordered.
27. Rapid messages may be combined for one Agent turn, but each original message must remain stored.
28. Customer identity, conversation ID, message ID, and booking ID must remain distinct concepts.
29. The inbox/outbox database records remain authoritative even when Redis is unavailable.
30. Redis queue data is operational state only.
31. Recovery after restart must resume pending work.
32. Dead-letter items must remain inspectable and auditable.
33. Manual replay must preserve the original idempotency key.
34. Retention and archival rules remain deferred.
35. Sensitive payloads must be protected or minimized.

Conceptual idempotency keys:

```text
inbound:{channel}:{external_message_id}
agent-run:{conversation_id}:{trigger_message_id}
create-booking:{booking_draft_id}:{confirmed_version}
outbound:{conversation_id}:{logical_response_id}
escalation:{conversation_id}:{source_message_id}
admin-answer:{ticket_id}:{answer_version}
telegram-update:{update_id}
```

These are examples, not implementation.

Conceptual pipeline:

```text
Channel webhook
-> verify authenticity
-> persist inbound event
-> deduplicate
-> resolve identity and conversation
-> persist inbound message
-> enqueue processing
-> Agent worker
-> persist run result
-> create outbox record
-> outbound worker
-> channel adapter
-> update delivery state
```

## Alternatives considered

### Direct synchronous send

Rejected. Direct sending from webhook handlers or graph nodes cannot reliably survive connector outages,
network uncertainty, or process restarts.

### Queue-only without database inbox/outbox

Rejected. Queues are operational state and may deliver more than once. They cannot be the sole durable
record for business-critical inbound/outbound work.

### Application-level duplicate checks only

Rejected. Application checks can race. Database unique constraints are required for idempotent side
effects.

### Connector-specific deduplication

Rejected as the sole mechanism. Connector IDs and behavior vary by channel and engine, and internal
business idempotency must remain channel-neutral.

### Database inbox/outbox plus queue workers

Selected. PostgreSQL holds authoritative records and idempotency constraints, while BullMQ/Redis handles
operational scheduling, retries, and worker coordination.

### Distributed transaction across connector and database

Rejected as impractical. External messaging providers generally cannot participate in database
transactions; reconciliation and idempotency are the correct patterns.

## Consequences

### Positive consequences

- Duplicate prevention.
- Restart recovery.
- Reliable delivery.
- Auditability.
- Safer retries.
- Better failure handling.

### Negative consequences

- More tables.
- More state transitions.
- Cleanup requirements.
- Reconciliation complexity.
- Manual dead-letter tooling.
- More integration tests.

### Risks

- Incorrect idempotency keys could collapse distinct actions or allow duplicates.
- Outbox backlog could grow if dispatchers fail.
- Retention policies could keep sensitive payloads too long.
- Manual replay could create duplicates if it changes keys.
- Receipt states may differ by connector and be misrepresented.

### Mitigations

- Define stable idempotency keys per side effect.
- Enforce uniqueness in PostgreSQL.
- Keep business state and delivery state separate.
- Preserve original idempotency keys on replay.
- Track attempts, errors, and dead-letter state.
- Normalize connector receipt states without fabricating unavailable signals.
- Add recovery jobs from authoritative inbox/outbox tables.

## Implementation implications

Future implementation must add inbound event records, message records, outbox records, delivery attempts,
idempotency columns/constraints, claiming rules, retry/dead-letter state, reconciliation jobs, and
manual replay workflows before customer messaging or Agent writes are production-enabled.

## Validation and enforcement

- Duplicate webhook tests must produce one inbound message and one Agent run.
- Duplicate confirmation tests must produce at most one booking.
- Duplicate Agent response tests must produce at most one outbox record.
- Duplicate escalation and admin-answer tests must produce one ticket/delivery.
- Restart tests must resume pending inbox/outbox work.
- Reviews must reject direct channel sends from graph nodes.
- Reviews must reject queue-only business records.

## Deferred decisions

- Exact table schemas.
- Retention.
- Payload encryption.
- Claiming strategy.
- Transaction isolation.
- Retry counts.
- Backoff.
- Dead-letter replay UI.
- Receipt-state mapping.
- Reconciliation jobs.
- Payload size limits.
- Media outbox design.
- Archival.

## Follow-up tasks

- P4-T02 -- Messaging database tables.
- P4-T05 -- Ingress deduplication.
- P4-T06 -- Outbox dispatcher.
- P4-T08 -- Conversation ordering.
- Booking idempotency.
- Telegram update deduplication.
- Phase 7 admin-answer delivery.
- AI Operations dead-letter views.

## Evidence

- P0-T01 records no durable asynchronous processing, inbox, outbox, queue, worker, or Agent runtime in
  the current repository.
- `package.json` has no queue, inbox/outbox, or Agent dependencies and no worker startup scripts.
- Current `POST /api/bookings` has no idempotency key support and writes to JSON through
  `bookingStore.js`.
- ADR-004 states that Redis queue data is operational state only and PostgreSQL remains authoritative for
  business records and idempotency.
