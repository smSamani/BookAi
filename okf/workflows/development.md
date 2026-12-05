---
type: Workflow
title: Local Development
description: How to run the frontend and backend for local development, and the environment variables each needs.
resource: ../../
tags: [workflow, development]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-03T15:41:41Z
sources:
  - id: package-json
    resource: ../../package.json
    title: npm scripts
  - id: root-env-example
    resource: ../../.env.example
    title: Frontend env vars
  - id: server-env-example
    resource: ../../server/.env.example
    title: Backend env vars
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: HTTP origin, proxy, TLS, header, body, and rate-limit configuration
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: Local and production-like HTTP security runbook
  - id: vite-config
    resource: ../../vite.config.ts
    title: Vite dev server config
  - id: booking-client
    resource: ../../src/api/client.ts
    title: Core API booking client and response validation
  - id: booking-adapter
    resource: ../../src/api/mockApi.ts
    title: Frontend booking payload adapter with no local booking fallback
  - id: runtime-config
    resource: ../../server/config/runtime.js
    title: Explicit persistence-driver runtime configuration
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ local configuration and lifecycle runbook
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central provider-secret injection and validation
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Local environment and deployment secret boundary
  - id: secret-audit
    resource: ../../scripts/security/audit-secrets.js
    title: Read-only redacted secret audit command
  - id: runtime-runbook
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Staff authentication setup and security boundary
  - id: staff-bootstrap
    resource: ../../scripts/staff/create-staff-user.js
    title: Explicit PostgreSQL staff-user bootstrap command
  - id: staff-cleanup
    resource: ../../scripts/staff/cleanup-sessions.js
    title: Explicit expired-session cleanup command
  - id: whatsapp-config
    resource: ../../server/config/whatsapp.js
    title: Validated WAHA adapter configuration
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: WhatsApp adapter local configuration and testing boundary
  - id: outbox-dispatcher-config
    resource: ../../server/config/outboxDispatcher.js
    title: Validated WhatsApp Outbox dispatcher configuration
  - id: outbox-dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: Outbox dispatcher local lifecycle and verification boundary
---

## Prerequisites

Node.js with native `fetch`, `node:test`, and `process.loadEnvFile` support (Node 20.6+) — the backend
entry point relies on `loadEnvFile`. JSON mode needs no database. PostgreSQL runtime mode requires an
explicit configured database and applied migrations; use the isolated test runbook for local verification.

## Run both halves (two terminals)

```bash
npm install
npm run dev       # frontend — Vite dev server, default http://localhost:5173
```

```bash
npm run server    # backend — plain node, default http://127.0.0.1:8787
# or, for auto-restart on file changes:
npm run dev:server   # PORT=8787 node --watch server/index.js
```

Booking submission requires the Core API to be running and reachable. The frontend API adapter no longer
creates a local booking when the backend is unavailable; the wizard shows a retryable failure and keeps the
entered form data. Tracking, dashboard, voice, and maps features also use their real backend/integration
paths where documented below.

## Environment variables

**Frontend** (`.env.example` at repo root → copy to `.env.local`):

| Var | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8787/api` | Backend base URL for `src/api/client.ts` |
| `VITE_GOOGLE_MAPS_API_KEY` | (empty) | Enables the real Google Maps coverage editor; falls back to an SVG map without it |

**Backend** (`server/.env.example` → copy to `server/.env`):

| Var | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | (empty) | Enables Gemini voice-note understanding — see [gemini-voice.md](../architecture/integrations/gemini-voice.md) |
| `OPENAI_API_KEY` | (empty) | Enables transcript-only OpenAI voice summarization when selected |
| `WHATSAPP_ADAPTER_ENABLED` | `false` | Enables the isolated WAHA adapter boundary; it does not enable webhook or message workflows |
| `WAHA_BASE_URL` | (empty) | WAHA service URL when the adapter is explicitly enabled; local HTTP requires an explicit test/dev switch |
| `WAHA_API_KEY` | (empty) | Plain WAHA client key injected into the adapter process; never commit it or use the hashed Compose value |
| `WAHA_SESSION_NAME` | `default` | Bounded WAHA session name used by later adapter callers |
| `WAHA_PROVIDER_VERSION` | pinned P4-T03 image reference | Safe provider-version metadata; update only with an image/digest review |
| `WAHA_REQUEST_TIMEOUT_MS` | `5000` | Bounded send request timeout; ambiguous send timeouts are not retried |
| `WAHA_HEALTH_TIMEOUT_MS` | `3000` | Bounded read-only health/session timeout |
| `WAHA_HEALTH_RETRY_COUNT` | `1` | Maximum safe retry count for transient read-only provider failures |
| `WAHA_HEALTH_RETRY_DELAY_MS` | `100` | Bounded delay between transient health retries |
| `WAHA_MAX_RESPONSE_BYTES` | `65536` | Maximum provider response body accepted by the adapter client |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Gemini model alias |
| `PORT` | `8787` | Backend listen port |
| `HOST` | `127.0.0.1` | Backend bind host |
| `QUEUE_ENABLED` | `false` locally | Enables the Redis/BullMQ foundation; production-like environments require it |
| `QUEUE_REDIS_URL` | (empty) | Explicit runtime Redis URL when queues are enabled outside tests |
| `TEST_REDIS_URL` | (empty) | Explicit isolated Redis URL for queue integration tests; never inherited from runtime config |
| `QUEUE_NAMESPACE` | `ifixnow-<environment>` | Environment-specific BullMQ key prefix |
| `OUTBOX_DISPATCHER_ENABLED` | `false` | Enables the PostgreSQL-authoritative WhatsApp Outbox scanner/Worker; requires Redis, Adapter, and recipient encryption |
| `OUTBOX_SCAN_INTERVAL_MS` | `5000` | Bounded dispatcher scan interval in milliseconds |
| `OUTBOX_SCAN_BATCH_SIZE` | `20` | Maximum Outbox rows inspected per scan |
| `OUTBOX_WORKER_CONCURRENCY` | `1` | Conservative outbound Worker concurrency |
| `OUTBOX_LEASE_DURATION_MS` | `30000` | Lease duration; must exceed `WAHA_REQUEST_TIMEOUT_MS` when enabled |
| `OUTBOX_MAX_ATTEMPTS` | `3` | PostgreSQL-authoritative maximum delivery attempts |
| `OUTBOX_RETRY_BASE_DELAY_MS` | `1000` | Initial bounded delivery retry delay |
| `OUTBOX_RETRY_MAX_DELAY_MS` | `60000` | Maximum bounded delivery retry delay |
| `OUTBOX_SHUTDOWN_GRACE_MS` | `10000` | Bounded Worker shutdown grace period |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` in development | Exact browser origins; no wildcard in production-like environments |
| `PUBLIC_APP_ORIGIN` | (empty) | Optional exact public app origin used to document/validate the allow-list |
| `STAFF_APP_ORIGIN` | (empty) | Optional exact staff app origin; must be in `ALLOWED_ORIGINS` |
| `CORS_ORIGIN` | legacy exact-origin alias | Compatibility alias; do not use `*` for credentialed or production-like traffic |
| `TRUSTED_PROXY_HOPS` | `0` | Exact trusted reverse-proxy hop count; use only when the deployment chain is known |
| `REQUIRE_HTTPS` | production-like `true` | Reject production-like plain HTTP before business routing |
| `ENABLE_HSTS` | `false` | Opt-in HSTS emitted only on validated HTTPS behind a trusted proxy |
| `RATE_LIMIT_MODE` | `enforce` | Keep category limits active; `disabled` is for explicitly controlled local/test use only |
| `REQUEST_BODY_LIMIT_BYTES` | `1048576` | General JSON body limit; endpoint categories remain separately bounded |
| `STAFF_SESSION_TTL_HOURS` | 8 | Absolute PostgreSQL staff-session lifetime in hours |
| `STAFF_SESSION_IDLE_MINUTES` | 30 | Sliding inactivity timeout for PostgreSQL staff sessions |
| `STAFF_MAX_FAILED_LOGINS` | 5 | Failed-login threshold before temporary lockout |
| `STAFF_LOCKOUT_MINUTES` | 15 | PostgreSQL staff-account lockout duration in minutes |
| `PERSISTENCE_DRIVER` | `json` in development | Explicit `postgres` or `json`; production-like environments require `postgres` |
| `DATABASE_URL` | (required for postgres) | PostgreSQL runtime connection URL; never inferred as the driver |
| `TEST_DATABASE_URL` | (required for PG tests) | Safe test database URL used with generated schemas |

The queue foundation and Outbox dispatcher are intentionally disabled in ordinary local development, so
`npm run server` does not need a local Redis service. To exercise Redis integration tests, provide a separate `TEST_REDIS_URL`
using an isolated database from 1 through 15; the test harness never falls back to `QUEUE_REDIS_URL` and
cleans only its generated namespace. See [server/queues/README.md](../../server/queues/README.md).

The dispatcher is not a local demo shortcut: enabling it requires PostgreSQL persistence, enabled queue
infrastructure, the enabled WhatsApp Adapter, and `MESSAGING_IDENTITY_ENCRYPTION_KEY`. Unit and isolated
PostgreSQL tests use synthetic values; they do not pair WAHA or send a real message. Redis/BullMQ
integration passed in the dedicated suite against an explicit disposable local Redis target. The hard-stop
scenario requires a fresh queue runtime and dispatcher restart; production operation remains pending.

AI provider values are injected through `server/.env` for local development or the deployment platform
for production-like environments. The admin dashboard can select the provider/model and retain a safe
secret-reference name, but it cannot accept or return a provider value. See
[SECRETS.md](../../server/security/SECRETS.md) and
[admin-settings-store.md](../architecture/components/admin-settings-store.md).

The WAHA adapter remains disabled by default. Read-only local adapter checks may use the disposable P4-T03
Compose service and a generated key, but no real account pairing or real message send is part of local
development. See [whatsapp-adapter.md](../../docs/architecture/whatsapp-adapter.md).

Before sharing a branch or deployment artifact, run the read-only audit. It reports paths and classifications
without printing values; the migration-plan command produces operator steps for any legacy findings:

```bash
npm run secrets:audit
npm run secrets:migrate:plan
```

When `PERSISTENCE_DRIVER=postgres`, create the first staff user explicitly with `npm run staff:create`
and clean expired sessions with `npm run staff:sessions:cleanup`. Bootstrap reads a password from a hidden
TTY prompt or the one-time `STAFF_BOOTSTRAP_PASSWORD` environment variable; it does not create credentials
automatically. The JSON runtime has no staff-user store and fails closed for protected staff routes.

## Build / lint

```bash
npm run build     # tsc -b && vite build → dist/
npm run lint       # oxlint
npm run preview    # serve the production build locally
```

## Common mistakes to avoid

- Don't forget the backend needs its own `.env` (`server/.env`, gitignored) — copying `.env.example` at
  the repo root only covers the **frontend** build-time config, not backend runtime config.
- Never commit `server/.env`, paste provider values into settings, or put private provider keys in a
  `VITE_*` variable. `VITE_GOOGLE_MAPS_API_KEY` is a browser-public, restricted map key, not a server secret.
- Don't run the frontend against a `VITE_API_BASE_URL` pointing at a backend without an exact
  `ALLOWED_ORIGINS` entry for the frontend's origin. Staff cookie calls need the approved origin and the
  backend's explicit credentials policy; public calls do not use browser credentials. See
  [HTTP_SECURITY.md](../../server/security/HTTP_SECURITY.md) before changing proxy or production-like
  settings.
