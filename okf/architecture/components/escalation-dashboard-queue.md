---
type: Architecture Component
title: Escalation Dashboard Queue Foundation
description: P7-T09 PostgreSQL-authoritative, read-only staff queue projection for escalation operations.
resource: ../../../server/services/escalationQueueService.js
tags: [architecture, component, escalation, staff, queue, postgres, phase-7]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:48:58Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 queue projection, authorization, privacy, and scope boundary
  - id: queue-contract
    resource: ../../../shared/contracts/escalationQueue.js
    title: Strict queue query and staff-safe projection contracts
  - id: queue-service
    resource: ../../../server/services/escalationQueueService.js
    title: Cursor-bound queue query and safe projection service
  - id: queue-repository
    resource: ../../../server/repositories/postgres/postgresEscalationQueueRepository.js
    title: PostgreSQL queue read model and bounded keyset pagination
  - id: staff-route
    resource: ../../../server/app.js
    title: Existing staff session/RBAC route boundary
  - id: queue-tests
    resource: ../../../server/tests/escalation-queue.test.js
    title: Queue contract, HTTP authorization, read-only, and redaction tests
  - id: queue-postgres-tests
    resource: ../../../server/tests/escalation-queue-postgres.integration.test.js
    title: Isolated PostgreSQL queue projection and pagination tests
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: P7-T09 scope and Phase 7 acceptance criteria
---

## Current status

P7-T09 is complete as a read-only staff API foundation. The Core API exposes
`GET /api/staff/ai/escalations`, protected by the existing PostgreSQL-backed staff session and
`ai_operations.read` permission. It is independently usable by a future dashboard, but it does not add
React pages or staff management actions.

## Authority and projection

PostgreSQL remains the only queue authority. The read-only repository aggregates escalation tickets,
Telegram notification metadata, accepted-answer presence, and delivery state without returning customer
question text, answer text, contact data, channel identifiers, provider payloads, lease fields, or model
reasoning. Redis/BullMQ, Telegram, and WAHA are not consulted to answer a queue read.

The versioned projection is `escalation-queue-v1`. Items contain only opaque internal ticket and conversation
UUIDs, bounded category/status/locale values, UTC timestamps, notification/reminder metadata, answer
presence/timestamp, delivery state, and a coarse age bucket.

## Query and security boundary

The strict query supports bounded limits, opaque filter-bound cursors, status/category/locale/date filters,
answer presence, delivery state, and stable oldest/newest ordering. The default queue includes
`pending`, `notified`, `answered`, `delivery_pending`, and `failed`; terminal history requires an explicit
status filter. The response has no unbounded summary query in version 1.

The route accepts `GET` only, uses the existing staff RBAC boundary, and fails closed when staff auth is not
available. No customer-controlled identifier changes authorization, and no queue operation can answer,
remind, expire, reopen, reassign, or deliver a ticket.

## Persistence and performance

No migration was required. The repository uses the existing time-policy index and a bounded keyset query,
fetching at most `limit + 1` records to determine `hasMore`. Cursor contents contain only a contract version,
query fingerprint, UTC timestamp, and opaque ticket UUID; a cursor is rejected when its filters or sort order
do not match.

## Verification and later boundaries

Focused unit/HTTP tests cover strict parsing, unknown-key rejection, authorization, read-only method safety,
cursor binding and integrity validation, projection validation, one-query page loading, and sensitive-field
exclusion. Isolated PostgreSQL tests cover the complete migration chain, default and explicit queues,
filtering, stable pagination under a later insert, fresh-instance recovery, reminder/answer/delivery metadata,
and terminal history. P7-T09 does not implement dashboard UI, manual controls, human takeover, Phase 8,
Phase 9, or changes to P7-T01 through P7-T08 ownership.
