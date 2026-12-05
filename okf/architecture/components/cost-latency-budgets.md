---
type: Architecture Component
title: Cost and Latency Budgets
description: P8-T08 strict latency/cost evidence contracts, pure bounded evaluation, and safe monitoring integration.
resource: ../../../server/services/costLatencyBudgets.js
tags: [architecture, component, budgets, latency, cost, observability, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: budget-contract
    resource: ../../../shared/contracts/costLatencyBudgets.js
    title: Versioned latency, cost, observation, and result contracts
  - id: budget-config
    resource: ../../../server/config/costLatencyBudgets.js
    title: Bounded disabled-by-default budget configuration
  - id: budget-service
    resource: ../../../server/services/costLatencyBudgets.js
    title: Pure clock-injected budget evaluator and monitor handoff
  - id: budget-tests
    resource: ../../../server/tests/cost-latency-budgets.test.js
    title: P8-T08 contract, aggregation, privacy, and side-effect tests
  - id: monitoring-contract
    resource: ../../../shared/contracts/onlineMonitoring.js
    title: P8-T07 bounded metric allow-list extended for budget observations
  - id: monitoring-service
    resource: ../../../server/services/onlineMonitoring.js
    title: P8-T07 safe budget observation recorder
  - id: budget-doc
    resource: ../../../docs/architecture/cost-latency-budgets.md
    title: P8-T08 budget responsibility, authority, and limitations
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 cost/latency budget task boundary
---

## Current status

P8-T08 is complete as a contract, configuration, pure evaluation, and bounded monitoring boundary. It does
not enforce budgets in customer workflows. P8-T09 consumes these contracts in release profiles and fails
closed when required authoritative evidence is unavailable; it does not change the budget policies.

## Evidence and authority

PostgreSQL local-run timing and application-owned Outbox delivery timing are authoritative latency evidence.
LangSmith and the process-local monitor are observability only. The current implementation has no
authoritative normalized provider token/pricing evidence, so cost is explicitly `unavailable` or
`not_applicable` rather than estimated.

## Safety boundary

Contracts reject unknown fields, PII, provider payloads, secrets, prompts, outputs, and private reasoning.
Windows and samples are bounded and UTC-normalized; oversized observation batches fail closed before
normalization. Evaluation is deterministic, in-memory, restart-safe without fabricated history, and
isolated from PostgreSQL, Redis, provider calls, customer responses, and business state. The CI gate
records only bounded statuses, counts, versions, and digests.
