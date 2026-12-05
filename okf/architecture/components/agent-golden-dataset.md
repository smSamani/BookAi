---
type: Architecture Component
title: Agent Golden Dataset
description: P8-T05 version-controlled synthetic Agent behavior cases with strict coverage, privacy, and integrity validation.
resource: ../../../shared/contracts/agentGoldenDataset.js
tags: [architecture, component, agent, evaluation, dataset, privacy, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/agent-golden-dataset.md
    title: P8-T05 dataset authority, synthetic-data policy, and evaluator boundary
  - id: contract
    resource: ../../../shared/contracts/agentGoldenDataset.js
    title: Strict dataset, case, coverage, privacy, and deterministic serialization contract
  - id: fixture
    resource: ../../../agent/tests/evaluation/agent-golden-dataset.js
    title: Version-controlled synthetic Phase 8 golden cases
  - id: tests
    resource: ../../../agent/tests/agent-golden-dataset.test.js
    title: P8-T05 integrity, coverage, privacy, determinism, and compatibility tests
  - id: version-metadata
    resource: ../../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 symbolic version metadata semantics
  - id: redaction
    resource: ../../../server/security/tracePiiRedaction.js
    title: P8-T03 outbound trace privacy policy
  - id: deterministic-evaluators
    resource: ../../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 deterministic evaluator consumer boundary
  - id: deterministic-evaluator-contract
    resource: ../../../shared/contracts/agentEvaluation.js
    title: P8-T06 strict observation and result contract
  - id: cost-latency-budgets
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 separate budget evidence boundary
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 checked-in dataset integrity gate
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 evaluation dataset scope
---

## Current status

P8-T05 is complete as a repository-versioned synthetic dataset. The manifest contains one stable case
for each Master Plan section 20.5 scenario. It is not loaded by production routing and does not create
external LangSmith datasets.

## Authority and boundary

The strict `agent-golden-dataset-v1` contract is the authority for case shape, stable IDs, recognized
scenarios, expected assertions, and coverage. P8-T04 release/version expectations remain symbolic so a
deployment change does not invalidate the dataset. P8-T03 remains the privacy boundary for any future
metadata projection; raw case input is not trace metadata.

## Evidence

Tests cover all required scenarios, strict unknown-field and malformed-input rejection, duplicate and
missing coverage, immutability, deterministic serialization/digest, synthetic privacy, redaction-safe
metadata, P8-T04 semantics, and preservation of the existing intent-classifier and structured-extraction
datasets. P8-T06 owns deterministic evaluators; P8-T07 and P8-T08 own separate monitoring and budget
evidence boundaries. P8-T09 validates the checked-in dataset digest in CI and consumes bounded evaluator
evidence without changing dataset ownership; dashboards remain outside the release gate.
