---
type: Architecture Component
title: Escalation State Foundation
description: P7-T01 PostgreSQL-authoritative escalation ticket contract, immutable lifecycle, ownership, concurrency, and idempotency boundary.
resource: ../../../server/services/escalationService.js
tags: [architecture, component, escalation, phase-7, postgres, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/escalation-state-machine.md
    title: P7-T01 escalation state foundation and future-task boundaries
  - id: ticket-contract
    resource: ../../../shared/contracts/escalationTicket.js
    title: Strict versioned ticket, command, result, and transition contracts
  - id: ticket-service
    resource: ../../../server/services/escalationService.js
    title: Server-owned ticket creation, fingerprinting, lifecycle commands, and safe errors
  - id: ticket-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: Conversation-scoped PostgreSQL repository and transactional state transitions
  - id: ticket-migration
    resource: ../../../server/db/migrations/0017_escalation_foundation.sql
    title: Additive ticket and append-only event schema
  - id: ticket-deduplication
    resource: ../../../docs/architecture/ticket-deduplication.md
    title: P7-T03 active-ticket deduplication boundary and migration 0018
  - id: deduplication-migration
    resource: ../../../server/db/migrations/0018_escalation_ticket_deduplication.sql
    title: Active-ticket partial unique index
  - id: admin-reply-doc
    resource: ../../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 exact Telegram admin reply correlation and answer persistence boundary
  - id: admin-reply-migration
    resource: ../../../server/db/migrations/0020_escalation_ticket_answers.sql
    title: P7-T05 additive answer schema
  - id: time-policy-doc
    resource: ../../../docs/architecture/escalation-time-policy.md
    title: P7-T08 versioned reminder and expiry policy using the state machine
  - id: time-policy-migration
    resource: ../../../server/db/migrations/0021_escalation_time_policy.sql
    title: P7-T08 additive reminder occurrence schema
  - id: admin-reply-tests
    resource: ../../../server/tests/telegram-admin-reply-postgres.integration.test.js
    title: P7-T05 isolated answer correlation, replay, and concurrency tests
  - id: follow-up-doc
    resource: ../../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 pending follow-up lifecycle mapping and response boundary
  - id: follow-up-service
    resource: ../../../server/services/escalationPendingFollowUpService.js
    title: Server-owned read-only reused-ticket follow-up directive service
  - id: follow-up-contract
    resource: ../../../shared/contracts/escalationFollowUp.js
    title: Strict escalation-follow-up-v1 lifecycle directive contract
  - id: follow-up-tests
    resource: ../../../server/tests/escalation-pending-follow-up.test.js
    title: P7-T07 lifecycle, ownership, and no-mutation tests
  - id: ticket-tests
    resource: ../../../server/tests/escalation-ticket.test.js
    title: Contract, immutable state-machine, privacy, and no-Telegram tests
  - id: ticket-postgres-tests
    resource: ../../../server/tests/escalation-ticket-postgres.integration.test.js
    title: Isolated PostgreSQL ownership, replay, restart, concurrency, and non-blocking tests
  - id: migration-tests
    resource: ../../../server/tests/db-migrations.test.js
    title: Ordered migration and schema safety verification
  - id: p6-context
    resource: ../../../server/services/conversationWorkflowContextService.js
    title: Existing P6-T06 booking/status context boundary preserved beside tickets
  - id: intent-classifier
    resource: ../../../docs/architecture/intent-classifier.md
    title: P5-T03 unknown/human-help classifier output without escalation routing
  - id: adr-006
    resource: ../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted asynchronous Telegram escalation direction
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 7 P7-T01 scope and acceptance criteria
---

## Current status

P7-T01 is complete as the durable escalation domain foundation. The strict `escalation-ticket-v1` record,
`escalation-state-machine-v1` registry, PostgreSQL migration/repository/service, ownership checks,
operation idempotency, optimistic concurrency, restart durability, and isolated PostgreSQL tests are
implemented. P7-T03 adds active-ticket semantic deduplication without changing the lifecycle registry.
P7-T05 adds a separate answer table and repository operation for one exact authorized Telegram reply; it
uses the existing lifecycle registry only for `notified -> answered`. P7-T08 uses the same registry for
versioned expiry. Phase 7 acceptance is complete after P7-T09; dashboard UI and later governance remain
outside this component.

## Authority and boundaries

PostgreSQL owns ticket state and append-only lifecycle events. A ticket is conversation-owned through the
trusted normalized-turn relationship and does not replace P6-T06 workflow context. Pending tickets do not
block booking or status operations, do not require process memory/Redis/Telegram for recovery, and do not
keep an Agent graph run open. P7-T02 supplies deterministic eligibility and P7-T03 reuses active tickets
using the trusted conversation/category/fingerprint key. P7-T04 owns notification intent persistence and
P7-T05 owns exact admin reply correlation. P7-T06 owns customer delivery; P7-T07 owns only read-only
pending/delivery-in-progress follow-up projection from the reused result. P7-T08 owns the separate versioned
reminder/expiry/business-hours policy; P7-T09 now supplies the read-only queue API foundation, while
dashboard UI and management actions remain unimplemented.

## Privacy and verification

Only opaque UUIDs, bounded categories/statuses, safe context, version values, timestamps, and server hashes
are persisted or logged by the P7-T01 foundation. P7-T05 separately persists bounded normalized admin answer
text and canonical Telegram correlation IDs, while raw questions, customer PII, provider payloads, and
credentials remain excluded. Focused unit, deduplication, migration, and isolated PostgreSQL tests pass;
P7-T05 adds synthetic and isolated PostgreSQL reply tests without a live Telegram call. P7-T07 adds
restart-safe, ownership, lifecycle, and no-mutation follow-up projection tests.
