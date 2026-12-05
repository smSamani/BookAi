---
type: Component
title: P6-T02 Structured Booking Extraction
description: Deterministic bounded candidate extraction from finalized normalized turns with strict provenance and no workflow authority.
resource: ../../../agent/src/structured-extraction/
tags: [architecture, agent, phase-6, booking, extraction, multimodal]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-08T08:33:01Z
sources:
  - id: extraction-doc
    resource: ../../../docs/architecture/structured-booking-extraction.md
    title: P6-T02 structured booking extraction boundary
  - id: extraction-contract
    resource: ../../../shared/contracts/structuredExtraction.js
    title: Strict bounded extraction input and result contracts
  - id: extraction-projection
    resource: ../../../agent/src/structured-extraction/projection.js
    title: NormalizedTurn to safe extraction-input projection
  - id: extraction-parser
    resource: ../../../agent/src/structured-extraction/extractor.js
    title: Deterministic candidate parser and evidence precedence
  - id: extraction-provider
    resource: ../../../agent/src/structured-extraction/provider.js
    title: Disabled production provider boundary and deterministic fake
  - id: extraction-evaluation
    resource: ../../../agent/src/structured-extraction/evaluation.js
    title: Synthetic structured-extraction metrics
  - id: extraction-tests
    resource: ../../../agent/tests/structured-extraction.test.js
    title: P6-T02 contracts, domain, multimodal, injection, and regression tests
  - id: extraction-dataset
    resource: ../../../agent/tests/evaluation/structured-extraction-dataset.js
    title: 90-case synthetic extraction dataset
  - id: normalized-turn
    resource: ../../../shared/contracts/multimodal.js
    title: P5-T01B NormalizedTurn source contract
  - id: required-field-engine
    resource: ../../../agent/src/required-fields/
    title: P6-T01 required-field authority boundary
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 structured extraction scope
  - id: correction-service
    resource: ../../../agent/src/booking-corrections/service.js
    title: P6-T04 validated correction application boundary
  - id: correction-doc
    resource: ../../../docs/architecture/booking-correction-recalculation.md
    title: P6-T04 correction and recalculation architecture
---

# P6-T02 Structured Booking Extraction

## Current status

Implemented and independently tested. The boundary is deterministic and disabled from production routing.
It emits candidate values only; P6-T04 separately validates and applies its correction envelope through the
PostgreSQL draft boundary. Business validation, model providers, customer responses, and channel delivery
remain pending.

## Ownership

The extractor owns strict input projection, bounded domain parsing for device/issues/contact/address/
schedule, explicit correction evidence, provenance, confidence labels, ambiguity, and safe error mapping.
P6-T01 remains the authority for required-field state, next field, system action, and completeness.

## Security boundary

Only opaque internal IDs and safe bounded content enter the extraction contract. Strict schemas reject
unknown keys and unsafe structures. Generated multimodal evidence is marked separately and cannot override
customer-authored evidence or create corrections.

## Compatibility

The address result is candidate-only because the current P5-T04/Core API contract supports postcode but not
full address. Schedule remains optional. No booking state, Core API payload, migration, or P5 behavior was
changed.

## Deferred work

P6-T03 now provides a separate PostgreSQL draft persistence/resume foundation, and P6-T04 applies validated
corrections without storing raw extraction output or calling a tool. Provider selection, production Agent
routing, and customer-facing delivery remain later work.
