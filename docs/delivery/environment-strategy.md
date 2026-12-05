# Environment Strategy

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define the required delivery environments and isolation rules for iFixNow. The current repository only
implements local development behavior plus explicit PostgreSQL and Redis/BullMQ configuration and
test-safety foundations. Automated staging and production environments remain accepted delivery direction
and implementation pending.

## Environment Set

Required environments:

- Development: local human and agent development.
- Test: automated validation with disposable persistence and fake external integrations.
- Staging: production-like pre-production rehearsal.
- Production: customer-facing live service.

Optional and deferred:

- Ephemeral preview environments for pull requests or short-lived reviews.

## Environment Matrix

| Capability | Development | Test | Staging | Production |
| --- | --- | --- | --- | --- |
| Frontend | Local Vite dev server or local build preview. | Built from tested revision for automated checks. | Production-like static artifact under staging domain. | Immutable static artifact under production domain. |
| Core API | Local Node process, default loopback host. | Temporary process with isolated storage/database. | Production-like Core API with staging persistence. | Production Core API with fail-closed configuration. |
| PostgreSQL | Local or containerized later; JSON may remain prototype-local until migration. | Temporary isolated database per run or equivalent isolation. | Separate staging database; migration rehearsal required. | Authoritative production database after cutover. |
| Redis | Queue foundation is disabled by default; an isolated local service is optional. | Temporary isolated Redis or namespace per run, only through `TEST_REDIS_URL`. | Separate staging Redis. | Production Redis for operational queues only. |
| BullMQ | Installed queue foundation with no business producers/workers. | Unit tests run without Redis; integration tests require an explicit isolated target. | Production-like worker topology and queue smoke tests. | Independently restartable workers with monitoring. |
| Agent service | Optional local process later. | Fake/stub models where possible and deterministic fixtures. | Staging Agent with evaluation gates and staging LangSmith project. | Separate production service with scoped identity and kill switch. |
| WAHA | Optional local/demo connector only when explicitly enabled. | Fake connector; no real external messaging. | Dedicated non-production number/session. | Private WAHA service with dedicated business number. |
| Telegram bot | Optional local fake/webhook harness. | Stub or fake Telegram updates. | Dedicated staging bot or approved test chat. | Production bot with allow-listed admins/chats. |
| LangSmith | Optional local/off by default. | Disabled or test project with sanitized fixtures. | Separate staging project. | Separate production project with redaction and restricted access. |
| Staff authentication | May use local shared token during prototype. | Test identities and authorization fixtures. | Production-like individual staff auth. | Individual staff auth, RBAC, and revocation required. |
| Service identity | Usually absent today. | Test service credentials only. | Staging service identity with limited scopes. | Production service identities with least privilege. |
| Secret storage | Local `.env` files ignored by Git. | CI secrets or local test fixtures; no real secrets. | Staging secret-management platform. | Production secret-management platform. |
| Customer data | Safe sample data only. | Deterministic fixtures only. | Synthetic or explicitly approved sanitized data. | Real customer data. |
| Test data | Local sample data. | Disposable and deterministic. | Synthetic smoke/evaluation data. | Production-safe smoke records only if policy allows. |
| Public accessibility | Local machine or temporary tunnel only when deliberate. | Not public. | Public or restricted staging URL with access controls. | Public website and customer API paths. |
| TLS | Optional for local. | Not required unless exercising edge config. | HTTPS required. | HTTPS required. |
| Domain | Localhost or loopback. | Test-only hostnames. | Staging domain. | Production domain. |
| Tracking URL | Local/staging base only. | Test base only. | Staging tracking base. | Production tracking base, no localhost or staging URL. |
| Logging | Local console. | Captured CI logs with secret masking. | Structured logs with environment identity. | Structured logs, request IDs, release SHA, and alerts. |
| Monitoring | Optional local checks. | CI health assertions. | Production-like health and connector checks. | Health, readiness, queues, connectors, backups, and alerts. |
| Backups | Optional developer snapshots only. | Disposable; no backup needed unless testing restore. | Staging backups for rehearsal. | Automated encrypted backups and restore tests. |
| Email/notification behavior | Disabled or explicit dev-only. | Stubbed/fake. | Dedicated staging channels. | Approved production channels and policies. |
| External model usage | Optional developer keys only. | Fake provider where possible. | Staging keys, limits, and evaluations. | Production keys, redaction, sampling, and fallback rules. |
| Connector credentials | Local demo-only and never personal production credentials. | None or fake. | Dedicated staging credentials. | Dedicated production credentials and session storage. |
| Deployment approval | Not required. | CI pass/fail. | Maintainer-approved staging deploy. | Manual production approval required. |
| Data retention | Local cleanup by developer. | Run-scoped cleanup. | Staging retention policy pending. | Product/legal retention policy required. |

## Development Environment

Current state:

- `npm run dev` starts the Vite frontend.
- `npm run server` starts the backend.
- `npm run dev:server` starts the backend with `node --watch` and `PORT=8787`.
- Root `.env.example` documents public frontend values.
- `server/.env.example` documents backend process configuration.
- `server/storage/*.json` is gitignored runtime storage.

Accepted delivery direction:

- Development may use local frontend/API dev servers and safe local defaults only where documented.
- Local or containerized PostgreSQL and Redis services may be added later, but must not share production data.
- Explicit development mocks are allowed.
- The frontend mock fallback may remain only as a visibly enabled development/demo facility.
- Production credentials, production customer data, and real connector sessions are prohibited.
- Development-specific env files must remain ignored by Git.
- Health checks should identify the environment and release/build identity when implemented.

Implementation pending:

- Reproducible local service setup for PostgreSQL, Redis, Agent, WAHA, Telegram, and LangSmith.
- Provisioning and deployment evidence for the validated queue configuration.
- Visible mock-mode indicators and hard production mock disablement.

## Test Environment

Accepted delivery direction:

- Automated tests must use temporary isolated PostgreSQL and Redis when those dependencies exist.
- Destructive tests must target only isolated persistence.
- Each test run must use a unique database, schema, namespace, or equivalent hard isolation.
- Real WhatsApp, Telegram, model-provider, LangSmith production, and customer channels are prohibited.
- Stub/fake connectors are required by default.
- Deterministic fixtures must cover contract validation, migrations, idempotency, retries, worker
  restart, dead letters, and conversation ordering.
- `npm run test:server` must not be run against storage containing real booking data.

Implementation pending:

- Temporary PostgreSQL/Redis service provisioning for CI or local integration runs.
- Contract test suite and messaging/Agent restart tests.

## Staging Environment

Accepted delivery direction:

- Staging must be production-like in topology while using fully separate data, secrets, channels, and
  observability projects.
- Staging must have a separate PostgreSQL database, Redis instance or namespace, secret store, LangSmith
  project, WAHA number/session, and Telegram bot or test chat.
- Staging uses production-like TLS, domains, reverse proxy behavior, CORS restrictions, health endpoints,
  backup rehearsals, connector reconnect tests, Agent evaluation gates, and smoke tests.
- Production customer data must not be copied to staging unless approved sanitization exists.
- Production promotion requires human approval after staging gates pass.

Implementation pending:

- Staging environment, domain, secret store, connector sessions, deployment automation, backup rehearsal,
  smoke tests, and evaluation gates.

## Production Environment

Accepted delivery direction:

- Production requires real HTTPS domains, restricted CORS, validated URLs, PostgreSQL, Redis, production
  secret management, individual staff auth, service identities, private WAHA, dedicated WhatsApp number,
  production Telegram bot, backup/restore testing, monitoring, alerting, incident ownership, canary
  rollout, rollback plan, global Agent kill switch, website fallback, and strict mock disablement.
- Production startup must fail closed when required environment identity, auth, secret, URL, database,
  queue, or connector configuration is absent or invalid.
- Customer-facing URLs must never use localhost, staging domains, internal service names, or embedded
  staff/service credentials.

Implementation pending:

- All production infrastructure, deployment automation, runtime config validation, monitoring, backups,
  and operational runbooks.

## Environment Isolation Rules

1. Environment databases must never be shared.
2. Redis instances or namespaces must not be shared without explicit isolation.
3. Production credentials must never be used in development or test.
4. Staging must not silently connect to production.
5. Connector numbers, tokens, webhooks, and sessions must be environment-specific.
6. LangSmith projects must be environment-specific.
7. Queue names must include environment identity when queues are implemented.
8. Tracking URLs must use the correct environment domain.
9. Production data must not be copied down without approved sanitization.
10. Environment identity must be visible in logs and health reports.
11. Production must fail closed if environment identity is missing or invalid.

## Open Environment Decisions

- Ephemeral preview environment policy.
- Hosting provider and region.
- Managed versus self-hosted PostgreSQL and Redis.
- Exact staging and production domains.
- Data residency.
- Retention policy.
- Production approval roles.
- Connector recovery ownership.
