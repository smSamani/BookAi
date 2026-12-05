---
type: Architecture Component
title: Ticket Deduplication
description: P7-T03 deterministic conversation-scoped reuse of active escalation tickets using an opaque server fingerprint and a PostgreSQL partial unique index.
resource: ../../../server/services/ticketDeduplicationService.js
tags: [architecture, component, escalation, deduplication, phase-7, postgres, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/ticket-deduplication.md
    title: P7-T03 deduplication boundary, active states, and persistence rules
  - id: deduplication-contract
    resource: ../../../shared/contracts/ticketDeduplication.js
    title: Strict ticket-deduplication request/result contracts and normalization
  - id: fingerprint-service
    resource: ../../../server/services/ticketQuestionFingerprint.js
    title: Server-only canonical question fingerprint helper
  - id: deduplication-service
    resource: ../../../server/services/ticketDeduplicationService.js
    title: Policy-to-persistence deduplication result boundary
  - id: escalation-service
    resource: ../../../server/services/escalationService.js
    title: Server-owned exact and semantic ticket creation operations
  - id: escalation-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: Transactional conversation-scoped PostgreSQL active-ticket deduplication
  - id: deduplication-migration
    resource: ../../../server/db/migrations/0018_escalation_ticket_deduplication.sql
    title: Additive active-ticket uniqueness constraint
  - id: unit-tests
    resource: ../../../server/tests/ticket-deduplication.test.js
    title: P7-T03 strict contract and service tests
  - id: postgres-tests
    resource: ../../../server/tests/ticket-deduplication-postgres.integration.test.js
    title: P7-T03 isolated PostgreSQL concurrency, lifecycle, and isolation tests
  - id: notification-component
    resource: ./telegram-escalation-notification.md
    title: P7-T04 notification component that consumes deduplicated tickets
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 7 ticket deduplication task and acceptance criteria
  - id: follow-up-component
    resource: ./escalation-pending-follow-up.md
    title: P7-T07 follow-up component that consumes reused results
---

## Current status

P7-T03 is complete as a deterministic PostgreSQL-backed deduplication foundation. P7-T02 decides whether a
turn may escalate; this component reuses an active matching ticket or creates one atomically. Phase 7
acceptance is complete after P7-T09; dashboard UI remains outside this component.

## Authority and boundaries

The trusted conversation ID, category, and server-produced opaque question fingerprint define the lookup
scope. PostgreSQL owns the partial unique index, ticket state, and creation event. Active statuses are
`pending`, `notified`, `answered`, and `delivery_pending`; terminal tickets are not reused. The component has
no admin-reply, customer-delivery, reminder, dashboard, or global-routing behavior. After a new ticket is
created, P7-T03 may best-effort schedule the separately persisted P7-T04 Telegram notification intent;
reused results never schedule a second notification. P7-T07 consumes the result separately.

## Verification

Unit and isolated PostgreSQL tests cover strict input, exact normalization, active reuse, terminal non-reuse,
concurrent duplicate creation, cross-conversation isolation, and migration `0018` application/idempotence.
P7-T04 owns notification intent persistence and provider correlation separately; no Telegram reply or
customer-delivery workflow is part of this component.
