---
type: Architecture Component
title: Online Monitoring and Alerts
description: P8-T07 bounded process-local metrics, health observations, deterministic alerts, and safe lifecycle events.
resource: ../../../server/services/onlineMonitoring.js
tags: [architecture, component, monitoring, alerts, observability, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/online-monitoring-and-alerts.md
    title: P8-T07 monitoring and alert responsibility boundary
  - id: monitoring-contract
    resource: ../../../shared/contracts/onlineMonitoring.js
    title: Versioned monitoring snapshot and alert-event contracts
  - id: monitoring-config
    resource: ../../../server/config/onlineMonitoring.js
    title: Bounded monitoring configuration and disabled semantics
  - id: monitoring-service
    resource: ../../../server/services/onlineMonitoring.js
    title: Process-local recorder, health observer, and alert lifecycle
  - id: monitoring-tests
    resource: ../../../server/tests/online-monitoring.test.js
    title: P8-T07 contract, alert, privacy, lifecycle, and side-effect tests
  - id: health-contract
    resource: ../../../docs/architecture/contracts/CONTRACT-007-health-status.md
    title: Health projection and public-detail boundary
  - id: evaluator-contract
    resource: ../../../shared/contracts/agentEvaluation.js
    title: P8-T06 validated evaluator result source
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 online monitoring scope
  - id: budget-component
    resource: ../../../okf/architecture/components/cost-latency-budgets.md
    title: P8-T08 budget contract and observation boundary
  - id: release-gate
    resource: ../../../shared/contracts/releaseGate.js
    title: P8-T09 bounded release evidence consumer
---

## Current status

P8-T07 is complete as a process-local monitoring foundation. The runtime owns one bounded monitoring
service per process and exposes it through the internal service/health composition. P8-T08 now supplies
bounded budget observations to the same monitor without adding alert rules or release decisions. P8-T09
consumes bounded release evidence without changing monitoring, alert delivery, retention, or dashboard UI.

## Authority and observations

Monitoring is read-only. PostgreSQL, Redis/BullMQ, the Outbox, channel adapters, Telegram escalation,
LangSmith tracing, deterministic evaluators, and the P8-T09 release gate remain authoritative for their own
evidence boundaries. The monitor
accepts normalized observations from those boundaries and never probes providers, writes business data,
creates queue jobs, or interprets evaluator evidence independently.

## Contracts and bounds

`online-monitoring-snapshot-v1` and `online-alert-event-v1` are strict, deeply frozen contracts. Metric
names, component names, labels, values, event history, active alerts, duration samples, and capacities
are allow-listed or bounded. Labels are limited to low-cardinality operational dimensions and contain no
customer, provider, queue, credential, or database identifiers.

## Alert lifecycle

The service evaluates connector outage, Outbox backlog, booking-tool error rate, critical evaluator and
PII-redaction failures, Telegram delay/failure, duplicate-booking prevention surges, and LangSmith
degraded/unconfigured telemetry. Each rule uses one stable `rule:component:environment` key. Repeated
observations update last-seen state without an alert storm; a healthy observation resolves an active alert
once. The process-local map is bounded and restart does not fabricate historical resolution.

## Health and failure isolation

Existing internal health projections are converted into safe monitoring metrics. The public `/api/health`
projection remains minimal. Monitoring callback failures are isolated from delivery and customer paths;
an internal sink is the default and does not claim external delivery. No new timer or scheduler is needed
for correctness.

## Evidence

The focused suite covers contracts, configuration, bounded recording, budget observation handoff, all alert rules, lifecycle,
privacy, health observation, restart semantics, sink behavior, and absence of provider/database/queue
side effects. External alert routing, durable history, retention, incident ownership, and deployment
monitoring are intentionally undecided.
