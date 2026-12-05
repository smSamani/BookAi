# ADR-004: Redis and BullMQ for Durable Asynchronous Processing

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-01, R-03, R-04, R-08, R-09, R-10, R-11, R-12, R-13, R-15, R-16, R-18, R-19, R-20, R-23, R-24, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-001: PostgreSQL as durable production persistence](ADR-001-postgresql-durable-persistence.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [OKF system overview](../../../okf/architecture/system-overview.md)
  - [OKF backend API server](../../../okf/architecture/components/backend-api-server.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow currently has no queue, worker process, retry orchestration, dead-letter workflow, durable
asynchronous messaging pipeline, or per-conversation execution ordering. The live system is a React SPA
and a raw Node Core API communicating by request/response HTTP. Long-running work currently depends on a
request remaining alive, and accepted work is not protected by a queue/outbox pipeline.

The future WhatsApp, Agent, Telegram escalation, and outbox workflows require durable asynchronous
processing. Customer messages must be accepted quickly, persisted, processed in order, retried safely,
and delivered without losing work during worker restarts or connector outages.

ADR-001 already selects PostgreSQL as authoritative production persistence. ADR-003 already requires the
Agent to run as a separately started runtime and to avoid long-running webhook requests. This ADR chooses
the operational queue technology while preserving PostgreSQL as the business source of truth.

## Decision drivers

- Webhook delivery and queues may deliver work more than once.
- Customer messages must be persisted before processing.
- Outbound messages must be retained if WhatsApp or Telegram is disconnected.
- Workers must be restartable without losing accepted work.
- Messages from one conversation must be processed serially.
- Retries must not create duplicate bookings, replies, or escalation tickets.
- Dead-letter handling must support manual inspection and recovery.
- Redis must not become an accidental business database.

## Decision

Redis and BullMQ will be used for operational queues, retries, delayed work, backoff, worker
coordination, and dead-letter workflows. PostgreSQL remains the authoritative business record and
idempotency enforcement layer.

This ADR does not add Redis, BullMQ, workers, configuration, queues, migrations, or runtime code.
Implementation is pending.

## Detailed rules

1. BullMQ is selected as the queue abstraction.
2. Redis is operational infrastructure, not the business source of truth.
3. PostgreSQL remains authoritative for messages, inbound events, outbox records, escalation tickets,
   Agent runs, booking drafts, and idempotency constraints.
4. A job must reference durable database records rather than contain the only copy of business data.
5. Customer messages must be persisted before queueing.
6. Outbound responses must be stored before delivery.
7. Queue retries must not create duplicate bookings, replies, or escalation tickets.
8. Database-level idempotency keys are required for side effects.
9. Message processing for one conversation must be serialized.
10. Per-conversation locking must use ownership tokens and safe release.
11. Rapid fragmented messages may use a bounded debounce window.
12. Dead-letter handling must preserve failure context and allow manual inspection.
13. Retry policy must distinguish transient errors, permanent errors, and uncertain side-effect outcomes.
14. Queue workers must be independently restartable.
15. Worker restart must not lose accepted work.
16. Queue outages must not corrupt authoritative data.
17. Queue metrics and health must be exposed later.
18. BullMQ Pro-only features must not be assumed.
19. Redis data must not be treated as permanent archival storage.
20. Exact queue names, concurrency values, retry counts, and Redis hosting remain deferred.

## Alternatives considered

### Synchronous HTTP-only processing

Rejected. Synchronous request/response processing is simple, but it cannot safely hold long-running Agent
runs, WhatsApp sends, Telegram notification, retries, or admin waits. It also gives poor recovery when a
request fails after accepting work.

### In-memory queues

Rejected. In-memory queues lose work on process restart and cannot coordinate independent workers. They
are not suitable for customer messages, outbox delivery, or escalation workflows.

### Database polling only

Rejected as the primary queue mechanism. PostgreSQL polling can be useful for reconciliation and
recovery, but relying only on polling adds latency and operational load. PostgreSQL remains the durable
record; BullMQ handles operational scheduling and retries.

### Redis with custom workers

Rejected. Custom Redis worker protocols would recreate queue semantics, retry handling, stalled-job
recovery, delayed jobs, and dead-letter behavior that BullMQ already provides.

### BullMQ with Redis

Selected. BullMQ provides a mature Redis-backed queue abstraction for jobs, retries, delayed work,
backoff, worker coordination, and failure handling while still requiring idempotent application design.

### Managed cloud queue immediately

Rejected for this phase. A managed queue may be attractive later, but the Master Plan's early monorepo
and local/staging flow benefits from BullMQ. Queue usage should still be wrapped behind internal
interfaces so a later replacement is possible.

## Consequences

### Positive consequences

- Retry support.
- Better failure isolation.
- Independent workers.
- Delayed work.
- Dead-letter workflows.
- Conversation ordering.
- Safer outbound messaging.

### Negative consequences

- New infrastructure dependency.
- More operational complexity.
- Redis monitoring and persistence configuration.
- Distributed failure modes.
- Need for idempotent workers.
- Need for queue observability.

### Risks

- Redis outage could delay processing and delivery.
- At-least-once job delivery could duplicate side effects without database idempotency.
- Lock bugs could block a conversation or allow overlapping runs.
- Dead-letter queues could become invisible backlog without operational ownership.
- Developers may accidentally place business data only in job payloads.

### Mitigations

- Persist business records in PostgreSQL before enqueueing jobs.
- Enforce side-effect idempotency with database unique constraints.
- Use per-conversation locks with ownership tokens and safe release.
- Expose queue health, backlog, retry, and dead-letter metrics.
- Store only record references and safe summaries in jobs.
- Add recovery paths that can re-enqueue from authoritative database state.

## Implementation implications

Future messaging work must create durable PostgreSQL tables for inbound events, messages, outbox
messages, Agent runs, booking drafts, and escalation tickets before queue workers treat jobs as accepted
work. BullMQ workers should operate by loading durable records, claiming work safely, and writing status
transitions back to PostgreSQL.

## Validation and enforcement

- Tests must prove duplicate jobs do not duplicate bookings, replies, or escalation tickets.
- Worker restart tests must prove accepted work is not lost.
- Queue outage tests must prove authoritative records are not corrupted.
- Review must reject jobs that contain the only copy of business-critical payloads.
- Queue health and dead-letter counts must become visible in AI Operations work.

## Deferred decisions

- Redis deployment topology.
- Managed versus self-hosted Redis.
- Queue naming.
- Worker concurrency.
- Retry counts.
- Backoff strategy.
- Dead-letter retention.
- Lock implementation.
- Debounce duration.
- Queue monitoring stack.
- Whether queue interfaces require a shared package.

## Follow-up tasks

- P4-T01 -- Redis and BullMQ setup.
- P4-T02 -- Messaging database tables.
- P4-T05 -- Ingress deduplication.
- P4-T06 -- Outbox dispatcher.
- P4-T08 -- Conversation ordering.
- P9-T05 -- Queue/dead-letter views.
- AI Operations queue monitoring.

## Evidence

- P0-T01 records no queue, worker, dead-letter handling, durable asynchronous processing, or Agent
  observability in the current repository.
- `package.json` has no Redis or BullMQ dependencies and no worker startup scripts.
- No `agent/`, `packages/`, or `infra/` runtime directories exist in the current repository.
- `okf/architecture/system-overview.md` describes request/response JSON over HTTP as the only current
  integration surface.
- The Master Plan requires PostgreSQL for durable records, Redis and BullMQ for operational queues, and
  an outbox pattern for reliable message delivery.
