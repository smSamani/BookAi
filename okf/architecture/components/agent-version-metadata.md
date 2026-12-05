---
type: Architecture Component
title: Agent Behavior Version Metadata
description: P8-T04 immutable, PostgreSQL-authoritative release and behavior provenance for local Agent runs and metadata-only traces.
resource: ../../../shared/contracts/agentVersionMetadata.js
tags: [architecture, component, observability, provenance, local-run, postgres, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/agent-version-metadata.md
    title: P8-T04 behavior-version metadata contract and authority boundary
  - id: contract
    resource: ../../../shared/contracts/agentVersionMetadata.js
    title: Strict version metadata schema, usage semantics, and safe release validation
  - id: config
    resource: ../../../server/config/agentVersionMetadata.js
    title: Immutable deployment release configuration resolver
  - id: local-run-contract
    resource: ../../../shared/contracts/localRun.js
    title: Local-run start and record contract carrying the version snapshot
  - id: local-run-repository
    resource: ../../../server/repositories/postgres/postgresLocalRunRepository.js
    title: PostgreSQL snapshot persistence, replay comparison, and legacy projection
  - id: migration
    resource: ../../../server/db/migrations/0023_local_run_version_metadata.sql
    title: Additive local-run version metadata migration
  - id: langsmith-contract
    resource: ../../../shared/contracts/langsmithTrace.js
    title: Versioned metadata-only LangSmith trace envelope
  - id: langsmith-adapter
    resource: ../../../server/services/langsmithTracing.js
    title: Persisted version metadata projection with P8-T03 redaction boundary
  - id: response-boundary
    resource: ../../../server/services/customerResponseOutboxService.js
    title: Atomic response, Outbox, local-run, and metadata snapshot boundary
  - id: tests
    resource: ../../../server/tests/agent-version-metadata.test.js
    title: P8-T04 strict contract, configuration, trace, and release-transition tests
  - id: postgres-tests
    resource: ../../../server/tests/local-run-postgres.integration.test.js
    title: P8-T04 isolated PostgreSQL migration, restart, replay, and legacy evidence tests
  - id: migration-tests
    resource: ../../../server/tests/db-migrations.test.js
    title: Full-chain migration discovery and integration tests
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 prompt/model/graph version metadata task boundary
  - id: golden-dataset
    resource: ../../../docs/architecture/agent-golden-dataset.md
    title: P8-T05 synthetic dataset and evaluator boundary
  - id: golden-dataset-contract
    resource: ../../../shared/contracts/agentGoldenDataset.js
    title: P8-T05 strict dataset and coverage contract
  - id: deterministic-evaluators
    resource: ../../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 evaluator provenance boundary
  - id: cost-latency-budgets
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 budget evidence boundary consuming safe model and pricing identity distinctions
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 release identity and tamper-resistance gate
---

## Current status

P8-T04 is implemented as a strict provenance layer for new local Agent runs. The current customer
response path records a deterministic template flow and explicitly marks graph, prompt, and model
usage as `not_used`. PostgreSQL persists the immutable snapshot; LangSmith receives only a safe
metadata projection. P8-T05 now supplies the versioned synthetic behavior dataset, P8-T06 consumes it
for observation-only evaluation, and P8-T08 may consume only the safe distinction between configured
aliases and resolved model/pricing identity. P8-T09 uses the release identity as bounded gate evidence
without changing runtime provenance semantics.

## Authority and privacy

`APP_RELEASE_VERSION` is the explicit deployment identity in production-like environments. New
metadata rejects legacy/ambiguous usage and reserved release values. Historical NULL snapshots remain
`legacy_unknown`; they are not backfilled from current configuration. No customer content, prompt
text, model output, provider payload, or secret is accepted.

## Evidence

Unit and isolated PostgreSQL tests cover strict schema and usage semantics, configuration, model alias
truthfulness, migration order/idempotency, restart loading, contradictory replay, historical rows,
concurrent starts, and metadata-only LangSmith projection. The aggregate server suite and Agent suite
remain regression gates. P8-T05 does not execute cases or produce scores. P8-T06 consumes this metadata
only as structured observation evidence and does not persist or export it; P8-T08 consumes no customer
content and keeps cost unavailable without authoritative pricing. Dashboards, deployment, and release
promotion remain outside this component.
