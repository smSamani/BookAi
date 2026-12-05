---
type: Component
title: P6-T04 Booking Correction and Recalculation
description: PostgreSQL-authoritative deterministic correction application, dependency invalidation, stale review and confirmation handling, and P6-T01 re-evaluation.
resource: ../../../agent/src/booking-corrections/service.js
tags: [architecture, agent, phase-6, booking, corrections, persistence]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T08:17:36Z
sources:
  - id: correction-doc
    resource: ../../../docs/architecture/booking-correction-recalculation.md
    title: P6-T04 correction and recalculation architecture
  - id: correction-service
    resource: ../../../agent/src/booking-corrections/service.js
    title: Validated correction application and P6-T01 re-evaluation service
  - id: correction-contract
    resource: ../../../shared/contracts/bookingCorrection.js
    title: Versioned correction command and immutable invalidation matrix
  - id: draft-contract
    resource: ../../../shared/contracts/bookingDraft.js
    title: Bounded persisted draft and correction-state contract
  - id: draft-service
    resource: ../../../server/services/bookingDraftService.js
    title: PostgreSQL draft transaction and optimistic concurrency boundary
  - id: draft-repository
    resource: ../../../server/repositories/postgres/postgresBookingDraftRepository.js
    title: Conversation-scoped locked draft repository
  - id: required-field-engine
    resource: ../../../agent/src/required-fields/engine.js
    title: P6-T01 required-field and next-action authority
  - id: required-field-registry
    resource: ../../../agent/src/required-fields/registry.js
    title: Audited field dependencies and invalidation metadata
  - id: structured-extraction
    resource: ../../../shared/contracts/structuredExtraction.js
    title: P6-T02 validated correction evidence envelope
  - id: booking-workflow
    resource: ../../../agent/src/booking/workflow.js
    title: P5-T04 review, confirmation, fingerprint, and booking guards
  - id: unit-tests
    resource: ../../../agent/tests/booking-corrections.test.js
    title: P6-T04 correction, invalidation, idempotency, and boundary tests
  - id: postgres-tests
    resource: ../../../agent/tests/booking-corrections-postgres.integration.test.js
    title: Isolated PostgreSQL restart, concurrency, race, and isolation tests
  - id: migration
    resource: ../../../server/db/migrations/0014_booking_draft_persistence.sql
    title: Existing additive JSONB booking draft persistence migration
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 correction and recalculation scope
  - id: lifecycle-doc
    resource: ../../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 lifecycle boundary that rejects corrections while paused
---

# P6-T04 Booking Correction and Recalculation

## Current status

Implemented as a deterministic, PostgreSQL-authoritative foundation. P6-T04 consumes validated P6-T02
correction evidence, applies semantic changes through the P6-T03 draft service, invalidates only audited
dependent results, clears stale review/confirmation, and returns a fresh P6-T01 evaluation. Runtime graph
routing and customer-facing activation remain disabled.

## Accepted behavior

The immutable `booking-invalidation-v1` matrix records the actual dependencies: device affects issues and
estimate but not service area; issues affect estimate; service mode affects service area and estimate;
postcode affects service area but not estimate; contact and schedule affect review only; address is a
non-authoritative candidate. A normalized no-op does not bump version or expiry. Duplicate turn/fingerprint
replay is idempotent. Review-changing corrections clear confirmation, and P5-T04's review-version and
authority guards prevent stale booking creation.

`correctionState` is bounded and stores safe invalidation history plus an optional address candidate that
is deliberately not a booking/Core API field. PostgreSQL row locking and expected-version updates provide
atomic multi-field application, conflict detection, restart reload, and conversation isolation.

## Boundaries

P6-T01 owns applicability and next system action; P6-T02 owns extraction; P6-T03 owns persistence;
P5-T04 owns business tools and booking authority. The correction mutator calls no Tool Gateway operation,
does not create Outbox data, and does not send through WAHA or Telegram. Corrections against a paused draft
are rejected until explicit resume. P6-T05 is implemented separately; P6-T06 preserves this lifecycle
boundary during temporary status tracking. P6-T07 owns only conversation-level language metadata and does
not alter correction semantics.
