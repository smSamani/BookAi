---
type: Architecture Component
title: LangSmith Tracing
description: P8-T02 metadata-only LangSmith adapter with P8-T03 redaction and P8-T04 persisted behavior-version projection.
resource: ../../../server/services/langsmithTracing.js
tags: [architecture, component, observability, langsmith, local-run, phase-8]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:44:00Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/langsmith-tracing.md
    title: P8-T02 LangSmith tracing boundary and privacy rules
  - id: trace-contract
    resource: ../../../shared/contracts/langsmithTrace.js
    title: Strict langsmith-trace-envelope-v2 contract with behavior-version metadata
  - id: config
    resource: ../../../server/config/langsmith.js
    title: Disabled-by-default LangSmith configuration, ambient rejection, and project separation
  - id: environment
    resource: ../../../server/config/environment.js
    title: Authoritative production/staging/test environment resolution
  - id: graph-safety
    resource: ../../../agent/src/graph/tracingSafety.js
    title: Fail-closed Agent graph invocation boundary for ambient tracing
  - id: adapter
    resource: ../../../server/services/langsmithTracing.js
    title: Provider-neutral bounded tracing adapter and LangSmith implementation
  - id: response-boundary
    resource: ../../../server/services/customerResponseOutboxService.js
    title: Post-commit customer-response local-run correlation boundary
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: Runtime composition, health, and shutdown integration
  - id: package
    resource: ../../../package.json
    title: Direct pinned LangSmith SDK dependency
  - id: tests
    resource: ../../../server/tests/langsmith-tracing.test.js
    title: Contract, configuration, retry, shutdown, adapter, isolation, and failure tests
  - id: agent-safety-tests
    resource: ../../../agent/tests/tracing-safety.test.js
    title: Real compiled graph ambient-tracing isolation test
  - id: response-tests
    resource: ../../../server/tests/customer-response-outbox.test.js
    title: PostgreSQL response/local-run/trace correlation coverage
  - id: local-run
    resource: ../../../shared/contracts/localRun.js
    title: PostgreSQL-authoritative local-run-record-v1 source contract
  - id: version-metadata
    resource: ../../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 immutable behavior-version metadata contract
  - id: version-metadata-doc
    resource: ../../../docs/architecture/agent-version-metadata.md
    title: P8-T04 version authority, replay, and privacy boundary
  - id: redaction-policy
    resource: ../../../server/security/tracePiiRedaction.js
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 bounded release-evidence consumer
    title: Versioned bounded trace PII redaction and outbound leak guard
  - id: redaction-doc
    resource: ../../../docs/architecture/pii-redaction.md
    title: P8-T03 telemetry privacy boundary and extension rules
  - id: redaction-tests
    resource: ../../../server/tests/trace-pii-redaction.test.js
    title: P8-T03 category, bounds, provider-payload, and failure-isolation tests
  - id: cost-latency-budgets
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 non-authoritative tracing and cost/latency observation boundary
---

## Current status

P8-T02 is implemented as an optional metadata-only tracing boundary. It is disabled by default and
does not claim a globally registered production Agent route. The only current runtime integration is
the customer-response Outbox boundary after PostgreSQL commit.

## Authority and privacy

PostgreSQL `local_agent_runs` remains authoritative for lifecycle, response evidence, and the P8-T04
version snapshot. LangSmith receives a stable root ID equal to the local run UUID, fixed metadata,
the persisted behavior-version projection, empty inputs/outputs, and no
customer content, provider data, secrets, prompts, model outputs, or stack traces. P8-T03 adds the
mandatory `trace-redaction-policy-v1` recursive redaction and final outbound leak guard before either
LangSmith client method can run. Policy rejection is telemetry-only and cannot roll back committed work.

## Runtime behavior

The application-owned adapter rejects truthy ambient LangChain/LangSmith enablement variables before
startup, and every compiled Agent graph rejects execution before ambient callbacks can run. It constructs
no client while disabled, uses an injected fake in tests, exports asynchronously after commit, gives retry
ownership to the application with SDK retries clamped to zero, and drains a bounded queue through an
`open -> closing -> closed` lifecycle. Environment resolution uses `NODE_ENV`, `APP_ENV`, `ENVIRONMENT`,
and `DEPLOYMENT_ENV`, with production taking precedence over staging. Redaction contexts are per-trace,
bounded, non-persistent, and never logged. No Redis queue, trace Outbox, live provider smoke test, graph
span, tool span, or model span was added by P8-T02; P8-T04 adds only the additive local-run version
snapshot migration.

## Evidence

Unit tests cover strict envelope validation, configuration, fake-client payload inspection, sampling,
exact retry bounds, timeout/drop-safe behavior, shutdown drain, and no-real-network mode. P8-T03 tests
cover phone, email, address, postcode, tracking, customer-name, payment, credential, recursion, bounds,
determinism, fake-provider capture, and fail-closed provider rejection. The Agent safety suite invokes the
installed compiled graph with ambient tracing enabled and traps network access. The existing PostgreSQL
response integration preserves one canonical message, one Outbox row, one local run, one immutable
version snapshot, and one trace projection. P8-T08 may consume safe timing or provider-usage evidence
when supplied by an authoritative application boundary, but LangSmith remains non-authoritative and
does not provide current pricing evidence. P8-T09 consumes only bounded release evidence and does not
change the LangSmith authority or provider boundary.

## BookAi customer channel adaptation

The metadata-only trace contract recognizes telegram customer responses as well as legacy whatsapp, without adding any raw provider or customer content. No live trace export was enabled.
