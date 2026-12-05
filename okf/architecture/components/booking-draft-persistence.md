---
type: Component
title: P6-T03 Booking Draft Persistence
description: PostgreSQL-authoritative, conversation-scoped booking draft persistence with versioned resume, deterministic inactivity expiry, and the P6-T05 lifecycle handoff.
resource: ../../../server/services/bookingDraftService.js
tags: [architecture, agent, phase-6, booking, persistence, postgres]
status: stable
generated:
  by: openai-codex/gpt-6.2
  at: 2026-12-05T10:58:00Z
sources:
  - id: draft-doc
    resource: ../../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 booking draft persistence architecture and boundaries
  - id: draft-contract
    resource: ../../../shared/contracts/bookingDraft.js
    title: Strict booking-draft-v1 state and record contracts
  - id: draft-service
    resource: ../../../server/services/bookingDraftService.js
    title: Draft creation, resume, expiry, idempotency, and error mapping service
  - id: draft-repository
    resource: ../../../server/repositories/postgres/postgresBookingDraftRepository.js
    title: PostgreSQL conversation-scoped versioned draft repository
  - id: draft-migration
    resource: ../../../server/db/migrations/0014_booking_draft_persistence.sql
    title: Additive booking draft persistence migration
  - id: draft-tests
    resource: ../../../server/tests/booking-draft-postgres.test.js
    title: Isolated PostgreSQL draft lifecycle, concurrency, and side-effect tests
  - id: draft-contract-tests
    resource: ../../../server/tests/booking-draft-contract.test.js
    title: Draft contract, bounded state, security, and configuration tests
  - id: required-field-adapter
    resource: ../../../agent/src/required-fields/adapter.js
    title: Restored draft projection into P6-T01 context
  - id: booking-state
    resource: ../../../agent/src/booking/state.js
    title: P5-T04 workflow state representation used by the draft record
  - id: checkpoint
    resource: ../../../agent/src/checkpoint/createCheckpointer.js
    title: Separate PostgreSQL LangGraph checkpoint lifecycle
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 draft persistence and resume scope
  - id: correction-component
    resource: ../../../agent/src/booking-corrections/service.js
    title: P6-T04 correction application through the draft boundary
  - id: correction-doc
    resource: ../../../docs/architecture/booking-correction-recalculation.md
    title: P6-T04 dependency invalidation and recalculation boundary
  - id: lifecycle-doc
    resource: ../../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 explicit booking draft lifecycle boundary
  - id: lifecycle-contract
    resource: ../../../shared/contracts/bookingDraftLifecycle.js
    title: P6-T05 lifecycle command and transition contract
  - id: lifecycle-service
    resource: ../../../server/services/bookingDraftLifecycleService.js
    title: P6-T05 lifecycle orchestration service
  - id: lifecycle-migration
    resource: ../../../server/db/migrations/0015_booking_draft_lifecycle.sql
    title: P6-T05 additive lifecycle migration
  - id: lifecycle-tests
    resource: ../../../server/tests/booking-draft-lifecycle.test.js
    title: P6-T05 isolated lifecycle integration tests
---

# P6-T03 Booking Draft Persistence

## Current status

The legacy PostgreSQL draft service remains supported for non-Telegram historical channels only.
BookAi Telegram uses the official Agents SDK router and its scoped durable workflow state as
the single authority, not the legacy table or LangGraph checkpoint. Migration 0030 expires
historical active/paused Telegram drafts in place without importing their unverified state into
the SDK, and rejects new legacy inserts/updates/deletes for Telegram. Existing completed/cancelled
records and legacy non-Telegram behavior remain intact. Existing data is not erased.

The metadata-only `bookai_booking_draft_summary` projection provides workflow ID, status,
scope identifiers, current scope comparison, notice version, last turn and inactivity deadline.
Scope comparison is not an authorization or resume decision: the processor still validates
notice, exact source memberships, consent, generation, 24-hour expiry and review delivery
proof, including the durable Core authorization exception. Any real-data migration requires
explicit approval and a reviewed mapping; never import historical confirmations or personal
information automatically.

## Boundary

`BookingDraftService` validates a complete `booking-flow-v1` state and delegates persistence to the
conversation-scoped PostgreSQL repository. The explicit `booking_drafts` record complements, but does not
replace, the separate LangGraph checkpoint. Redis, queues, Outbox, channels, and process memory are not
draft recovery authorities.

## Guarantees

- opaque UUID draft/workflow/conversation identity;
- one active or paused draft per conversation in v1;
- strict `booking-draft-v1` schema and bounded JSONB state;
- create idempotency from internal conversation/workflow/turn/version values;
- expected-version updates with atomic increment and no silent overwrite;
- duplicate normalized turns are no-ops;
- restart and delayed-return resume from PostgreSQL;
- deterministic inactivity expiry at the persisted `expiresAt` boundary;
- immutable expired/completed/cancelled records, with explicit lifecycle transitions and restart lineage;
- no phone/email/channel identifiers in lookup or idempotency keys;
- no booking, response, Outbox, WhatsApp, Telegram, or tool side effects.

P6-T01 recomputes required fields from restored workflow state. P6-T02 contributes validated correction
evidence but no authority. P6-T04 applies that evidence through this service, persists bounded correction
state, invalidates dependent results, and reloads safely after restart. P6-T05 adds the explicit lifecycle
service and migration documented in [booking-draft-lifecycle.md](booking-draft-lifecycle.md). P6-T06 adds
a separate PostgreSQL context that points at this draft without mutating it during temporary status tracking.
P6-T07 stores locale at conversation scope; draft persistence remains locale-neutral.
