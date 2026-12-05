# Architecture Decision Records

Architecture Decision Records (ADRs) capture durable architectural choices for iFixNow. They explain the
problem, selected direction, rejected alternatives, consequences, and implementation work that follows.

## Naming

Accepted ADRs use zero-padded identifiers and stable filenames:

```text
ADR-001-short-title.md
ADR-002-short-title.md
```

Do not rename an accepted ADR without creating a superseding ADR.

## Status Lifecycle

- Proposed: under discussion and not yet binding.
- Accepted: the architectural direction is selected. Implementation may still be pending.
- Superseded: replaced by a later ADR.
- Deprecated: no longer recommended, but retained for historical context.

Accepted ADRs are immutable historical records except for typographical fixes, additional evidence links,
and explicit status changes. Material changes require a new superseding ADR. Completing implementation is
separate from accepting the decision.

## Decision Index

| ADR | Title | Status | Date | Summary |
| --- | ----- | ------ | ---- | ------- |
| [ADR-001](ADR-001-postgresql-durable-persistence.md) | PostgreSQL as durable production persistence | Accepted | 2026-08-02 | PostgreSQL is the future durable source of truth for transactional production data; JSON files remain temporary prototype/local persistence until migration. |
| [ADR-002](ADR-002-core-api-source-of-truth.md) | Core API as authoritative business-data boundary | Accepted | 2026-08-02 | The Core API and its authoritative persistence own catalog, pricing, booking references, status, and customer-safe booking projections. |
| [ADR-003](ADR-003-agent-runtime-boundary.md) | Agent as a separate runtime service within the monorepo | Accepted | 2026-08-02 | The conversational Agent will run as an independently started service or worker inside this monorepo, communicating with the Core API through typed authenticated interfaces. |
| [ADR-004](ADR-004-redis-bullmq-asynchronous-processing.md) | Redis and BullMQ for durable asynchronous processing | Accepted | 2026-08-02 | Redis and BullMQ are selected for operational queues, retries, delayed work, worker coordination, and dead-letter workflows while PostgreSQL remains authoritative. |
| [ADR-005](ADR-005-waha-whatsapp-adapter-pilot.md) | WAHA pilot behind a replaceable WhatsApp adapter | Superseded by ADR-014 for BookAi | 2026-08-02 | WAHA Core with WEBJS is selected for the initial WhatsApp pilot behind a channel-neutral adapter boundary. |
| [ADR-006](ADR-006-telegram-escalation-ticket-workflow.md) | Telegram escalation as a durable asynchronous ticket workflow | Accepted | 2026-08-02 | Unknown questions escalate through durable application tickets, with Telegram as the initial non-authoritative admin notification and reply channel. |
| [ADR-007](ADR-007-explicit-langgraph-stategraph.md) | Explicit LangGraph StateGraph for customer orchestration | Superseded by ADR-013 for primary framework | 2026-08-02 | The core customer Agent workflow will use an explicit typed LangGraph StateGraph with deterministic routing and controlled tool access. |
| [ADR-008](ADR-008-langsmith-privacy-redaction.md) | LangSmith observability with privacy and PII redaction | Accepted | 2026-08-02 | LangSmith is selected for Agent observability and evaluation only after application-side privacy filtering, with local audit records remaining authoritative. |
| [ADR-009](ADR-009-staff-auth-service-identities.md) | Individual staff authentication and scoped service identities | Accepted | 2026-08-02 | Production staff access will use individual RBAC identities, while internal services use separate revocable least-privilege credentials. |
| [ADR-010](ADR-010-inbox-outbox-idempotency.md) | Durable inbox, outbox, and idempotency model | Accepted | 2026-08-02 | Inbound channel events and outbound customer messages will use durable inbox/outbox records with database-enforced idempotency. |
| [ADR-011](ADR-011-postgresql-access-and-migration-approach.md) | PostgreSQL access and migration approach | Accepted | 2026-08-02 | Direct `pg` behind repository interfaces with SQL-first versioned migrations and explicit transaction boundaries is selected for Phase 2. |
| [ADR-012](ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md) | WhatsApp customer identity and conversation bootstrap | Superseded transport by ADR-014 | 2026-08-03 | New direct WhatsApp contacts may be persisted as unlinked identities and conversations; customer linkage requires explicit verified evidence and audit. |

| [ADR-013](ADR-013-openai-agents-sdk-orchestration.md) | Official OpenAI Agents SDK primary orchestration | Accepted | 2026-12-05 | Incrementally replace legacy orchestration while preserving deterministic business and persistence boundaries. |
| [ADR-014](ADR-014-telegram-customer-transport.md) | Separate Telegram customer bot | Accepted | 2026-12-05 | Replace WAHA as the target customer channel, preserving the operator escalation bot and protected persistence boundaries. |
