---
type: Architecture Component
title: Structured Local Run Logging
description: P8-T01 PostgreSQL-authoritative, bounded local execution evidence at the customer-response Outbox boundary.
resource: ../../../server/services/localRunService.js
tags: [architecture, component, observability, local-run, postgres, customer-response, phase-8]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:44:00Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/local-run-logging.md
    title: P8-T01 local run logging boundary and privacy rules
  - id: local-run-contract
    resource: ../../../shared/contracts/localRun.js
    title: Strict local-run-record-v1 lifecycle and correlation contract
  - id: local-run-service
    resource: ../../../server/services/localRunService.js
    title: Server-owned local run lifecycle service and safe error mapping
  - id: local-run-repository
    resource: ../../../server/repositories/postgres/postgresLocalRunRepository.js
    title: PostgreSQL local run repository with idempotent finalization
  - id: local-run-migration
    resource: ../../../server/db/migrations/0022_local_agent_runs.sql
    title: Additive local-agent-run persistence and legacy response reconciliation migration
  - id: version-metadata-migration
    resource: ../../../server/db/migrations/0023_local_run_version_metadata.sql
    title: P8-T04 additive immutable behavior-version snapshot migration
  - id: version-metadata-contract
    resource: ../../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 strict release and behavior metadata contract
  - id: response-outbox
    resource: ../../../server/services/customerResponseOutboxService.js
    title: Transactional customer-response message, Outbox, and local-run boundary
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: PostgreSQL runtime local-run service composition and JSON fail-closed boundary
  - id: local-run-tests
    resource: ../../../server/tests/local-run.test.js
    title: Local run contract, privacy, clock, and service tests
  - id: local-run-postgres-tests
    resource: ../../../server/tests/local-run-postgres.integration.test.js
    title: Isolated PostgreSQL local run lifecycle, restart, idempotency, and ownership tests
  - id: response-outbox-tests
    resource: ../../../server/tests/customer-response-outbox.test.js
    title: Customer-response Outbox replay and one-local-run integration coverage
  - id: adr-observability
    resource: ../../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted future observability boundary requiring local records and application-side privacy filtering
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 local run logging task boundary
  - id: cost-latency-budgets
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 authoritative local-run latency consumption boundary
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 bounded release-evidence consumer
---

## Current status

P8-T01 is complete as a PostgreSQL-backed local execution evidence boundary. It is integrated with
the existing customer-response Outbox transaction and remains disabled in JSON runtime mode. The
repository has no single globally registered production Agent route yet, so coverage is limited to
the authoritative response-producing boundary that currently exists.

## Authority and lifecycle

PostgreSQL is authoritative for `running`, `completed`, `failed`, and `aborted` records and for the
immutable P8-T04 version snapshot attached to each new run. Response runs use stable response
idempotency and carry the canonical response/Outbox pair. Row locking,
unique indexes, and compatible terminal replay prevent duplicate runs and contradictory finalization.
Migration `0022` is additive and preserves safe provenance for legacy customer-response Outbox rows.

## Privacy and boundaries

Only opaque internal IDs, bounded codes, status, node path, and timing are retained. Customer text,
PII, provider data, secrets, prompts, model outputs, and stack traces are rejected by the strict
contract or excluded from persistence. This component adds no LangSmith, remote tracing, PII framework,
dashboard, evaluator, release gate, queue payload, channel send, or customer-facing behavior.

## Evidence

Unit and isolated PostgreSQL tests cover strict validation, privacy rejection, injected-clock behavior,
restart loading, concurrent idempotent start, terminal replay, rollback, cross-conversation response
linkage, one-run/one-Outbox response integration, and version snapshot restart/replay behavior. P8-T02
through P8-T08 are complete within their separate boundaries; P8-T08 consumes persisted duration as
latency evidence without changing local-run persistence. P8-T09 consumes only bounded release evidence
and does not change local-run persistence.

## BookAi customer channel adaptation

Migration 0025 permits local response-run channel telegram while preserving existing WhatsApp evidence. The canonical Outbox and message channel must equal the local run channel. Model/provider tracing remains disabled in the isolated demo.
