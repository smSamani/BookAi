# iFixNow Delivery Plan

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

This directory records the accepted delivery and environment baseline for iFixNow. It converts the
Master Plan, ADR-001 through ADR-010, CONTRACT-001 through CONTRACT-007, and the P0-T04 threat model into
deployment, configuration, release, migration, backup, rollout, rollback, and operational-readiness
rules.

The current repository has a React/Vite frontend, a plain Node Core API, explicit JSON compatibility and
PostgreSQL runtime persistence, local environment files, an implemented Redis/BullMQ queue foundation, a
local WAHA Compose deployment foundation, and a repository-owned GitHub Actions release-verification
workflow. There is still no infrastructure-as-code for production, production database cutover, provisioned
Redis service, production deployment, backup automation, or deployment monitoring stack.

## Scope

In scope:

- Development, test, staging, and production environment boundaries.
- Configuration ownership, secret handling, domain and URL responsibilities.
- Target deployable components and network zones.
- CI release-gate execution, future promotion rules, and release metadata.
- PostgreSQL migration sequencing, JSON import controls, backups, and restore testing.
- Rollout, rollback, incident classes, kill switches, and ownership.
- Future operational readiness gates.

Out of scope:

- Runtime implementation.
- Docker, Compose, deployment scripts, environment files, migrations, cloud resources, or
  secrets.
- Legal or contractual approval.

## Current Delivery Status

Current state:

- Frontend dev command: `npm run dev`.
- Backend command: `npm run server`; dev watch command: `npm run dev:server`.
- Frontend API base URL is `VITE_API_BASE_URL`, defaulting to the local backend.
- Backend loads `server/.env` if present and listens on `HOST`/`PORT`, defaulting to local loopback.
- The Core API has an implemented application HTTP security boundary: exact-origin CORS/preflight,
  production-like HTTPS configuration, security headers, bounded request limits, and in-process category
  rate limits. Reverse-proxy/TLS provisioning, edge enforcement, and distributed limits remain pending.
- Root `.env.example` and `server/.env.example` document local configuration names.
- `server/storage/*.json` files are gitignored runtime data.
- `.github/workflows/release-gate.yml` runs the P8-T09 repository release gate; other `.github/` content is
  tooling/prompt material.
- `infra/compose/compose.waha.yml` provides a digest-pinned ARM64, WEBJS, localhost-only WAHA pilot
  foundation with a named session volume, bounded health check, and local resource/log controls.

Implementation pending at the delivery/operations level:

- Production proxy/certificate validation and startup/deployment evidence.
- Production edge and distributed enforcement.
- Isolated test persistence.
- Staging and production deployments, including staging smoke execution.
- PostgreSQL production cutover, Redis provisioning, messaging workers, WhatsApp adapter/webhook,
  real-account pairing, Agent, Telegram, LangSmith, monitoring, backups, and production incident runbooks.

Implemented in P8-T09:

- `npm run verify:release` provides a reusable, allow-listed local release-verification command.
- `.github/workflows/release-gate.yml` runs pull-request and `main` profiles with least-privilege
  permissions, pinned actions, bounded evidence artifacts, and fail-closed trusted release profiles.
- Staging deployment, production promotion, rollback execution, and dashboard behavior remain pending.

## Target Delivery Model

Accepted delivery direction:

- Keep one monorepo, but deploy independently restartable runtime units where ADRs require process
  boundaries.
- Use environment-specific configuration for development, test, staging, and production.
- Treat production as fail-closed for missing critical auth, service identity, secret, URL, database,
  queue, and connector configuration.
- Use PostgreSQL as the production business source of truth after migration.
- Use Redis/BullMQ for operational queueing only; PostgreSQL remains authoritative for business records
  and idempotency.
- Keep WAHA private behind a replaceable WhatsApp adapter.
- Keep Telegram non-authoritative for escalation tickets.
- Preserve website booking and tracking as fallback during Agent and WhatsApp rollout.

## Relationship to ADRs

The delivery plan operationalizes the accepted direction from:

- [ADR-001](../architecture/decisions/ADR-001-postgresql-durable-persistence.md): PostgreSQL persistence,
  migrations, isolated tests, and backup/restore.
- [ADR-002](../architecture/decisions/ADR-002-core-api-source-of-truth.md): Core API authority and
  production mock-fallback restriction.
- [ADR-003](../architecture/decisions/ADR-003-agent-runtime-boundary.md): separately started Agent
  runtime and health isolation.
- [ADR-004](../architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md): Redis/BullMQ
  operational queues, retries, ordering, and dead letters.
- [ADR-005](../architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md): WAHA pilot, private
  networking, pinned connector version, and website fallback.
- [ADR-006](../architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md): durable
  Telegram-backed escalation workflow.
- [ADR-007](../architecture/decisions/ADR-007-explicit-langgraph-stategraph.md): graph, prompt, model,
  and tool release governance.
- [ADR-008](../architecture/decisions/ADR-008-langsmith-privacy-redaction.md): LangSmith project
  separation, redaction, and local audit.
- [ADR-009](../architecture/decisions/ADR-009-staff-auth-service-identities.md): production staff auth
  and service identities.
- [ADR-010](../architecture/decisions/ADR-010-inbox-outbox-idempotency.md): durable inbox/outbox and
  idempotent side effects.

## Relationship to Contracts

[CONTRACT-001 through CONTRACT-007](../architecture/contracts/README.md) define conceptual runtime
contracts for channel messages, booking drafts, tool calls, errors, escalation state, and health status.
The P8-T09 release gate validates the repository-local contracts before promotion and accepts separate
staging, evaluator, budget, and rollback evidence for trusted release profiles. Runtime implementation,
staging provisioning, and production promotion remain pending.

## Relationship to Threat Model

The [P0-T04 threat model](../security/threat-model/README.md) is the baseline security-risk inventory.
This delivery plan maps platform, environment, deployment, secret, backup, monitoring, and incident
controls to release gates. P8-T09 implements the CI evidence boundary only; it does not implement the
underlying deployment controls.

## Document Index

| File | Purpose |
| --- | --- |
| [environment-strategy.md](environment-strategy.md) | Defines development, test, staging, and production boundaries and isolation rules. |
| [configuration-and-secrets.md](configuration-and-secrets.md) | Defines configuration ownership, secret handling, domain/URL responsibility, and feature flags. |
| [deployment-architecture.md](deployment-architecture.md) | Defines target deployable units, network zones, topology diagrams, dependency order, and health relationships. |
| [ci-cd-and-release-process.md](ci-cd-and-release-process.md) | Defines CI release-gate execution, future promotion rules, and release metadata. |
| [../architecture/release-gate-in-ci.md](../architecture/release-gate-in-ci.md) | Documents P8-T09 profiles, evidence, CI safety, and local usage. |
| [database-migration-and-backup-plan.md](database-migration-and-backup-plan.md) | Defines migration sequencing, JSON import controls, backup requirements, and restore-test evidence. |
| [rollout-rollback-and-incident-plan.md](rollout-rollback-and-incident-plan.md) | Defines rollout stages, kill switches, rollback approach, and incident classes. |
| [operational-readiness-checklist.md](operational-readiness-checklist.md) | Defines future readiness statuses and production gates. |
| [waha-deployment.md](waha-deployment.md) | Records the local WAHA/WEBJS Compose foundation, security boundary, verification procedure, and pending production work. |

## Ownership

Project maintainers own this delivery baseline. Platform/Operations owns environment provisioning,
secret injection, deployment topology, backups, monitoring, and incident handling. Core API owners own
database migrations, business-readiness gates, API health, and data-integrity checks. Agent owners own
Agent, LangGraph, LangSmith, Tool Gateway, queue, and outbox readiness. Product/Legal owns consent,
channel-risk acceptance, retention, notification wording, SLA, and customer-facing policy decisions.

## Review Triggers

Review this directory before any of the following:

- New environment.
- Deployment platform.
- Runtime service.
- Database.
- Queue.
- Messaging connector.
- Secret.
- Public domain.
- CI/CD change.
- Migration strategy change.
- Backup strategy change.
- Incident.
- Rollback failure.
- Major dependency or runtime upgrade.

## Update Expectations

Update the smallest relevant delivery file and the smallest relevant OKF document when delivery
knowledge changes. Keep current state, accepted delivery direction, implementation pending, open
infrastructure decisions, environment-specific requirements, and operational acceptance gates distinct.

## Difference Between Delivery Plan and Implemented Infrastructure

This directory is an accepted delivery baseline. It is not proof that staging, production, CI/CD, a
production PostgreSQL cutover, a provisioned Redis service, a production WAHA deployment, real account
pairing, Telegram, LangSmith, monitoring, or backups exist. The Redis/BullMQ code foundation is implemented
and tested at the repository boundary; its 23-case queue suite is also verified against a disposable
localhost-only Redis instance. P4-T03 adds only a local disposable WAHA Compose foundation. Future
implementation tasks must add runtime messaging workflows, infrastructure, configuration, tests, and
production or multi-instance evidence separately.
