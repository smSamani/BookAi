---
type: Component
title: P6-T01 Required-Field Engine
description: Deterministic versioned booking-field registry, safe context projection, and machine-readable completeness evaluation.
resource: ../../../agent/src/required-fields/
tags: [architecture, agent, phase-6, booking, contracts]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-08T08:33:01Z
sources:
  - id: required-field-doc
    resource: ../../../docs/architecture/required-field-engine.md
    title: P6-T01 required-field engine architecture and boundary
  - id: required-field-contract
    resource: ../../../shared/contracts/requiredField.js
    title: Strict required-field context and result contracts
  - id: required-field-registry
    resource: ../../../agent/src/required-fields/registry.js
    title: Frozen booking required-field registry and dependency metadata
  - id: required-field-engine
    resource: ../../../agent/src/required-fields/engine.js
    title: Deterministic required-field evaluation and priority algorithm
  - id: required-field-adapter
    resource: ../../../agent/src/required-fields/adapter.js
    title: Repository-safe P5-T04 booking-state projection adapter
  - id: booking-draft-adapter
    resource: ../../../agent/src/required-fields/adapter.js
    title: P6-T03 restored booking-draft projection adapter
  - id: required-field-tests
    resource: ../../../agent/tests/required-fields.test.js
    title: P6-T01 focused registry, contract, state, dependency, and parity tests
  - id: booking-flow
    resource: ../../../agent/src/booking/workflow.js
    title: Existing P5-T04 booking workflow used as parity authority
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 required-field engine task and acceptance boundary
  - id: correction-service
    resource: ../../../agent/src/booking-corrections/service.js
    title: P6-T04 correction write boundary and post-change evaluation
  - id: correction-doc
    resource: ../../../docs/architecture/booking-correction-recalculation.md
    title: P6-T04 dependency matrix and stale-state rules
---

# P6-T01 Required-Field Engine

## Current status

The pure deterministic engine and strict contracts are implemented and tested. It is not registered in
the production graph, does not activate customer booking, and does not replace P5-T04 behavior.

## Ownership

The engine owns only field applicability, state projection, dependency blocking, fixed priority, authority
status handling, invalidation targets, completeness, and stable reason codes. P5-T04 remains the current
booking-flow owner. Core API remains authoritative for catalog, pricing, service area, booking, and
confirmation facts.

## Security boundary

The context and result contain safe metadata and opaque fingerprints only. They exclude raw customer
values, channel identifiers, provider payloads, secrets, and tool arguments. Strict Zod contracts and
reserved-key checks reject unknown or prototype-polluting input.

## Deferred work

Structured extraction, durable draft persistence/resume, and correction/recalculation are implemented as
separate foundations. The adapter can project a validated restored draft and P6-T04 re-evaluates it after
invalidation, but cancellation/pause, intent switching, language policy, graph routing, customer responses,
and production activation remain later tasks. No required-field engine migration, dependency, queue, network
call, model, or Core API integration was added.
