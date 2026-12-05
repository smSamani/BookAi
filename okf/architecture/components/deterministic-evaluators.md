---
type: Architecture Component
title: Deterministic Agent Evaluators
description: P8-T06 observation-only evaluators for Agent safety, authority, privacy, tool, booking, and escalation invariants.
resource: ../../../agent/src/evaluation/deterministic.js
tags: [architecture, component, evaluation, privacy, safety, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 evaluator responsibility and evidence boundary
  - id: evaluator-contract
    resource: ../../../shared/contracts/agentEvaluation.js
    title: Strict observation, result, and aggregate-report contract
  - id: evaluator-implementation
    resource: ../../../agent/src/evaluation/deterministic.js
    title: Pure deterministic rule evaluators and dataset runner
  - id: evaluator-tests
    resource: ../../../agent/tests/deterministic-evaluators.test.js
    title: P8-T06 contract, rule, privacy, mutation, and aggregate tests
  - id: golden-dataset
    resource: ../../../shared/contracts/agentGoldenDataset.js
    title: P8-T05 dataset authority and version identity
  - id: trace-redaction
    resource: ../../../server/security/tracePiiRedaction.js
    title: P8-T03 trace privacy authority reused by the evaluator
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 deterministic evaluator scope
  - id: cost-latency-budgets
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 separate budget evaluation and monitoring observation boundary
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 release-profile evaluator evidence contract
---

## Current status

P8-T06 is complete as a pure, observation-only evaluation layer. It consumes the validated synthetic
P8-T05 dataset (`agent-golden-dataset-v1`, `ifixnow-agent-behavior`, `p8-t05-v1`) and returns strict
per-rule results plus an aggregate report. It is not loaded by production routing and does not write
to PostgreSQL, Redis, LangSmith, or provider channels.

## Authority and privacy

Required fields, confirmation ordering, booking authority, status authority, and escalation identity
are supplied as structured evidence from their existing boundaries. The evaluator never infers
authority from prose. Trace privacy delegates to `trace-redaction-policy-v1`; result evidence is
bounded to safe codes, field names, counts, event sequences, categories, policy versions, and safe
paths.

## Rules and later boundaries

The stable rules cover required fields before booking, no write before explicit confirmation, correct
tool selection, forbidden tools, approved tracking artifacts, invented estimate/reference/status
values, trace PII, and escalation-ticket deduplication. Missing evidence is `unavailable`, not a pass.
The aggregate report exposes critical findings but does not implement monitoring alerts, budget evaluation,
deployment decisions, or dashboards. P8-T07 and P8-T08 consume separate safe observations; P8-T09 consumes
a schema-validated aggregate report for release profiles and fails closed when required case or critical-rule
evidence is missing.

## Evidence

Focused tests cover strict contracts, malformed and unavailable observations, each rule's positive and
negative behavior, false-positive prevention, safe evidence, mutation isolation, all 22 P8-T05 cases,
deterministic ordering, and preservation of the earlier intent and structured-extraction datasets.
