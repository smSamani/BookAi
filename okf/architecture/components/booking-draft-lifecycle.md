---
type: Component
title: P6-T05 Booking Draft Lifecycle
description: PostgreSQL-authoritative pause, resume, cancel, and restart controls for conversation-owned booking drafts.
resource: ../../../server/services/bookingDraftLifecycleService.js
tags: [architecture, agent, phase-6, booking, lifecycle, postgres]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T08:17:36Z
sources:
  - id: lifecycle-doc
    resource: ../../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 booking draft lifecycle architecture and boundaries
  - id: lifecycle-contract
    resource: ../../../shared/contracts/bookingDraftLifecycle.js
    title: Strict lifecycle command, transition, and audit contracts
  - id: lifecycle-service
    resource: ../../../server/services/bookingDraftLifecycleService.js
    title: Lifecycle command validation, persistence orchestration, and P6-T01 evaluation
  - id: lifecycle-fingerprint
    resource: ../../../server/services/bookingDraftLifecycleFingerprint.js
    title: Server-only lifecycle command fingerprinting
  - id: lifecycle-repository
    resource: ../../../server/repositories/postgres/postgresBookingDraftRepository.js
    title: Transactional lifecycle transitions and restart lineage persistence
  - id: lifecycle-migration
    resource: ../../../server/db/migrations/0015_booking_draft_lifecycle.sql
    title: Additive paused status and restart-lineage migration
  - id: lifecycle-contract-tests
    resource: ../../../server/tests/booking-draft-lifecycle-contract.test.js
    title: Lifecycle contract and transition tests
  - id: lifecycle-postgres-tests
    resource: ../../../server/tests/booking-draft-lifecycle.test.js
    title: Isolated PostgreSQL lifecycle, idempotency, expiry, and concurrency tests
  - id: required-field-engine
    resource: ../../../agent/src/required-fields/engine.js
    title: P6-T01 lifecycle-aware required-field evaluation
  - id: booking-workflow
    resource: ../../../agent/src/booking/workflow.js
    title: P5-T04 persisted-lifecycle booking-creation guard
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 lifecycle scope
---

# P6-T05 Booking Draft Lifecycle

## Current status

P6-T05 is implemented as a PostgreSQL-authoritative, disabled-by-default lifecycle foundation. It exposes
strict pause, resume, cancel, and restart operations, but does not register production Agent routing or
generate customer responses.

## Boundary and transitions

The persisted lifecycle statuses are `active`, `paused`, `expired`, `completed`, and `cancelled`. The
versioned transition registry allows pause/resume between `active` and `paused`, cancellation from either
resumable state, and restart from an eligible historical row into a new active draft. Completed drafts are
immutable. Restart never reactivates an old row in place: it records a terminal source state and creates a
fresh workflow/draft identity with no copied fields, authority, review, or confirmation.

## Persistence guarantees

Commands are strict, conversation-scoped, expected-version operations. PostgreSQL row locking and one
transaction cover transition, lifecycle audit, version advancement, and restart lineage. A partial unique
index permits at most one active or paused draft per conversation and one restart child per source. Opaque
command fingerprints make exact replays no-ops without refreshing expiry or creating a second child.

The normal inactivity TTL continues while paused and is refreshed by pause/resume in technical v1. Paused
drafts can therefore expire without reactivation; product-approved retention, reminders, and customer copy
remain open.

## Integration boundaries

P6-T01 receives lifecycle status and returns no next action for paused, expired, cancelled, or completed
drafts; resume re-evaluates the existing required-field registry. P5-T04 accepts a persisted lifecycle
status at its booking-creation boundary and permits creation only for `active` drafts. P6-T04 corrections
are rejected while paused. No lifecycle operation executes a Tool Gateway operation, writes Outbox data,
or calls WAHA or Telegram.

P6-T06 temporary status switching now uses a separate bounded context and does not convert a switch into
an explicit pause. P6-T07 supplies conversation-level locale metadata; runtime graph routing and
customer-facing lifecycle wording remain deferred.

The lifecycle service returns a strict metadata projection rather than draft JSON: status/ID/version
transitions, change and duplicate flags, replacement creation, and safe P6-T01 evaluation metadata.
Persisted state remains behind the existing draft service/repository boundary.

## Verification

Contract and isolated PostgreSQL suites cover transition allow-lists, pause/resume preservation, terminal
cancellation, clean restart children, restart replay/idempotency, expiry, paused expiry, optimistic
concurrency, one-resumable-draft enforcement, P6-T01 evaluation, correction blocking, and the P5-T04
create-booking guard.
