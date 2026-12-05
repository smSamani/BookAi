---
type: Configuration
title: Configuration Ownership
description: Where each configuration value lives, its precedence, and who owns changing it.
resource: ../../
tags: [conventions, configuration]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:20:00Z
sources:
  - id: root-env-example
    resource: ../../.env.example
    title: Frontend env vars
  - id: server-env-example
    resource: ../../server/.env.example
    title: Backend env vars
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Protected recipient-target configuration
  - id: database-config
    resource: ../../server/db/config.js
    title: Fail-closed PostgreSQL migration configuration
  - id: database-readme
    resource: ../../server/db/README.md
    title: PostgreSQL migration commands and environment rules
  - id: runtime-config
    resource: ../../server/config/runtime.js
    title: Explicit persistence-driver runtime configuration
  - id: runtime-cutover
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: admin-settings-store
    resource: ../../server/services/adminSettingsStore.js
    title: Runtime-editable settings and their env-var fallback precedence
  - id: delivery-config
    resource: ../../docs/delivery/configuration-and-secrets.md
    title: Accepted delivery baseline for configuration, secrets, domains, and feature flags
  - id: delivery-env
    resource: ../../docs/delivery/environment-strategy.md
    title: Accepted delivery baseline for environment boundaries
  - id: service-identity-cli
    resource: ../../scripts/service-identities/manage.js
    title: Controlled service identity and credential provisioning commands
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central provider-secret injection and safe metadata
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Environment/platform secret policy and manual migration
  - id: recipient-protector
    resource: ../../server/security/recipientTargetProtector.js
    title: AES-256-GCM recipient-target protection
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: HTTP origin, proxy, TLS, header, body, and rate-limit configuration
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: HTTP transport configuration and deployment runbook
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ configuration and operations runbook
  - id: outbox-dispatcher-config
    resource: ../../server/config/outboxDispatcher.js
    title: Validated WhatsApp Outbox dispatcher configuration
  - id: outbox-dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: Outbox dispatcher configuration and lifecycle boundary
  - id: conversation-processing-config
    resource: ../../server/config/conversationProcessing.js
    title: Validated conversation-processing configuration
  - id: conversation-processing-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: Conversation-ordering configuration and lifecycle boundary
  - id: conversation-processing-runbook
    resource: ../../server/queues/README.md
    title: Conversation-processing queue configuration and operations runbook
  - id: turn-assembly-config
    resource: ../../server/config/turnAssembly.js
    title: Disabled-by-default presence-aware turn-assembly configuration
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: Presence-aware turn-assembly configuration and lifecycle boundary
  - id: turn-assembly-env
    resource: ../../server/.env.example
    title: Turn-assembly environment placeholders
  - id: media-config
    resource: ../../server/config/mediaProcessing.js
    title: Validated media-processing configuration and provider-pending defaults
  - id: media-env
    resource: ../../server/.env.example
    title: Media-processing environment placeholders
  - id: media-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: Media-processing configuration, retention, and provider boundary
  - id: waha-env-example
    resource: ../../infra/env/waha.env.example
    title: WAHA local environment example with secret placeholders
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: WAHA Compose environment interpolation and deployment boundary
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: WAHA deployment and secret-transfer runbook
  - id: whatsapp-config
    resource: ../../server/config/whatsapp.js
    title: Validated WAHA adapter configuration
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: WhatsApp adapter configuration boundary
  - id: telegram-config
    resource: ../../server/config/telegram.js
    title: Validated Telegram admin configuration and secret/ID boundary
  - id: telegram-env
    resource: ../../server/.env.example
    title: Telegram environment placeholders
  - id: telegram-doc
    resource: ../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin configuration and explicit operations
  - id: agent-config
    resource: ../../agent/src/config/index.js
    title: P5-T01 Agent foundation configuration validation
  - id: agent-checkpointer-config
    resource: ../../agent/src/checkpoint/config.js
    title: P5-T01 explicit checkpoint configuration boundary
  - id: agent-foundation-doc
    resource: ../../docs/architecture/langgraph-foundation.md
    title: P5-T01 configuration and setup runbook
  - id: agent-tool-config
    resource: ../../agent/src/tools/config.js
    title: P5-T02 disabled-by-default Tool Gateway configuration
  - id: agent-tool-env
    resource: ../../server/.env.example
    title: P5-T02 Tool Gateway environment placeholders
  - id: agent-tool-doc
    resource: ../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 Tool Gateway configuration and deployment boundary
  - id: intent-classifier-config
    resource: ../../agent/src/classification/config.js
    title: P5-T03 bounded intent-classifier configuration
  - id: intent-classifier-env
    resource: ../../server/.env.example
    title: P5-T03 intent-classifier environment placeholders
  - id: booking-flow-config
    resource: ../../agent/src/booking/config.js
    title: P5-T04 bounded booking-flow configuration
  - id: booking-flow-env
    resource: ../../server/.env.example
    title: P5-T04 disabled-by-default booking-flow placeholders
  - id: status-flow-config
    resource: ../../agent/src/status/config.js
    title: P5-T05 bounded status-flow configuration
  - id: status-flow-doc
    resource: ../../docs/architecture/status-conversation-flow.md
    title: P5-T05 status-flow configuration and lifecycle boundary
  - id: repair-guidance-config
    resource: ../../agent/src/guidance/config.js
    title: P5-T06 bounded disabled-by-default repair-guidance configuration
  - id: repair-guidance-doc
    resource: ../../docs/architecture/repair-guidance-flow.md
    title: P5-T06 repair-guidance configuration and lifecycle boundary
  - id: langsmith-config
    resource: ../../server/config/langsmith.js
    title: P8-T02 disabled-by-default LangSmith tracing configuration
  - id: langsmith-env
    resource: ../../server/.env.example
    title: P8-T02 LangSmith environment placeholders
  - id: langsmith-doc
    resource: ../../docs/architecture/langsmith-tracing.md
    title: P8-T02 tracing configuration and export boundary
  - id: agent-version-config
    resource: ../../server/config/agentVersionMetadata.js
    title: P8-T04 immutable deployment release configuration
  - id: agent-version-env
    resource: ../../server/.env.example
    title: P8-T04 APP_RELEASE_VERSION environment placeholder
  - id: agent-version-doc
    resource: ../../docs/architecture/agent-version-metadata.md
    title: P8-T04 version metadata authority and deployment rules
  - id: online-monitoring-config
    resource: ../../server/config/onlineMonitoring.js
    title: P8-T07 bounded online monitoring configuration
  - id: online-monitoring-env
    resource: ../../server/.env.example
    title: P8-T07 online monitoring environment placeholders
  - id: online-monitoring-doc
    resource: ../../docs/architecture/online-monitoring-and-alerts.md
    title: P8-T07 monitoring configuration and operational boundary
  - id: cost-latency-budgets-config
    resource: ../../server/config/costLatencyBudgets.js
    title: P8-T08 bounded budget configuration and disabled-by-default semantics
  - id: cost-latency-budgets-env
    resource: ../../server/.env.example
    title: P8-T08 safe budget environment placeholders
  - id: cost-latency-budgets-doc
    resource: ../../docs/architecture/cost-latency-budgets.md
    title: P8-T08 budget configuration and authority boundary
---

## Three configuration layers

1. **Build-time frontend env** (`VITE_*`, `.env.local` at repo root, see
   [`.env.example`](/.env.example)) — baked into the Vite build; changing these requires a rebuild/restart
   of the dev server, not just a page refresh.
2. **Backend process env** (`server/.env`, see [`server/.env.example`](/server/.env.example)) — loaded
   once at process start via `process.loadEnvFile()` in `server/index.js`; changing these requires
   restarting the backend process.
3. **Runtime admin settings** (`server/storage/admin-settings.json` in explicit JSON compatibility mode,
   or PostgreSQL settings in the durable runtime) — non-secret provider/model, coverage, and pricing changes
   take effect immediately. See [architecture/components/admin-settings-store.md](../architecture/components/admin-settings-store.md).

## Precedence when a value exists in more than one layer

For AI provider values, **process environment/platform injection is authoritative**. Runtime admin settings
may select the provider/model and retain only a safe secret-reference name; they never override or supply a
provider value. `publicAdminSettings()` reports configured/source/reference metadata without a preview.
There is no frontend/backend precedence conflict for `VITE_*` vars — those are frontend-only, and the Maps
key is browser-public configuration that must be provider-restricted.

## Accepted delivery direction, implementation pending

[P0-T05 configuration and secrets](../../docs/delivery/configuration-and-secrets.md) defines the delivery
baseline for configuration ownership. P3-T03 implements the current provider-secret injection, placeholder
validation, safe settings references, redaction, and local audit boundary. Production platform binding and
external rotation remain operational work. Future production configuration must:

- Use platform-injected secrets rather than committed files or plaintext JSON.
- Fail closed when critical auth, secret, service identity, database, queue, connector, environment, or
  URL configuration is missing or invalid.
- Keep frontend-delivered values public and free of secrets.
- Use environment-specific public website, Core API, tracking, staff dashboard, webhook, health, and
  LangSmith project configuration.
- Prohibit wildcard CORS, localhost URLs, staging URLs, and internal service names in production
  customer-facing configuration.
- Keep WAHA, Telegram, model-provider, LangSmith, database, Redis, service, and staff-session
  credentials secret.
- Support secret rotation and revocation without source-code changes.

P5-T03 adds a separate Agent-side classifier configuration boundary. It is disabled by default, accepts
bounded threshold, ambiguity, timeout, input-size, part-count, and language settings, and does not select a
production model provider. The classifier receives no provider credentials; a future approved provider must
be injected through its own documented service boundary.

The exact secret-management platform, auth provider, DNS, TLS, and operational threshold values remain open
delivery decisions.

P5-T04 adds a separate disabled-by-default booking-flow configuration boundary. `BOOKING_FLOW_ENABLED` must
be enabled explicitly and the flow remains fail-closed unless the typed Tool Gateway is enabled. Version,
source-turn, candidate, issue, correction, timeout, inactivity, and confirmation-age bounds are validated at
Agent configuration load. Booking orchestration checkpoints use the separate `ifixnow.booking.v1` namespace;
the latest normalized turn is transient graph input and is not persisted in the checkpoint state.

P5-T05 adds a separate disabled-by-default status-flow configuration boundary. `STATUS_FLOW_ENABLED` must be
enabled explicitly and the flow remains fail-closed unless the typed Tool Gateway is enabled. Version,
source-turn, invalid-reference, correction, lookup-attempt, timeout, and inactivity bounds are validated at
Agent configuration load. Status orchestration checkpoints use `ifixnow.status.v1`; the latest normalized
turn remains transient graph input and is not copied into checkpoint state. The current status contract is
reference-only, so no local verification setting is introduced.

P5-T06 adds a separate disabled-by-default `REPAIR_GUIDANCE_ENABLED` boundary. It validates the flow
version, default exact locale, source-turn, clarification, correction, input, timeout, and inactivity
bounds. Guidance checkpoints use `ifixnow.guidance.v1`; the latest normalized turn remains transient graph
input. Enabling this subgraph does not enable global routing, model providers, business tools, customer
responses, or channel delivery. No guidance corpus is seeded by the configuration change.

## HTTP transport configuration

P3-T04 implements the application-side HTTP security configuration in `server/config/httpSecurity.js`.
Backend transport values include exact `ALLOWED_ORIGINS` (with optional `PUBLIC_APP_ORIGIN` and
`STAFF_APP_ORIGIN`), `TRUSTED_PROXY_HOPS`, `REQUIRE_HTTPS`, `ENABLE_HSTS`, `RATE_LIMIT_MODE`,
`RATE_LIMIT_MAX_KEYS`, category rate-limit overrides, and bounded body/header overrides. `CORS_ORIGIN`
remains a legacy exact-origin compatibility alias and must not be used as a production wildcard policy.

Development defaults are loopback origins and plain HTTP. Production-like configuration fails closed when
explicit origins are absent, wildcard origins are used, or HTTPS is disabled. HSTS is opt-in and requires a
trusted TLS-terminating proxy. The configuration does not provision certificates, reverse proxies, WAFs,
distributed counters, or deployment secrets; those remain operational decisions.

## Redis and BullMQ queue configuration

P4-T01 implements queue configuration in `server/config/queues.js`. Local development and tests keep
`QUEUE_ENABLED=false` unless an isolated Redis target is explicitly supplied. Enabled runtime environments
require `QUEUE_REDIS_URL`; test mode requires `TEST_REDIS_URL` and never falls back to the runtime URL.
Production-like environments require enabled queues and TLS-protected Redis. Queue namespaces include the
environment identity, and connection, command, retry, backoff, retention, and shutdown values are bounded.
The URL is held non-enumerably and sanitized before status or error reporting.

The queue foundation uses `server/.env.example` for names and safe local examples. It does not provision a
Redis service, store business data in Redis, or change the current in-process rate limiter. Redis hosting,
credentials, deployment topology, and production value transfer remain operational work.

### WhatsApp Outbox dispatcher configuration

P4-T06 adds the disabled-by-default `OUTBOX_DISPATCHER_ENABLED` flag and bounded settings
`OUTBOX_SCAN_INTERVAL_MS`, `OUTBOX_SCAN_BATCH_SIZE`, `OUTBOX_WORKER_CONCURRENCY`,
`OUTBOX_LEASE_DURATION_MS`, `OUTBOX_MAX_ATTEMPTS`, `OUTBOX_RETRY_BASE_DELAY_MS`,
`OUTBOX_RETRY_MAX_DELAY_MS`, and `OUTBOX_SHUTDOWN_GRACE_MS`. Enabling the dispatcher requires
PostgreSQL persistence, enabled Redis queue infrastructure, an enabled WhatsApp Adapter, and the protected
recipient encryption key. JSON mode fails closed. The lease duration must exceed the bounded Adapter
request timeout; scan interval, batch size, concurrency, attempts, retry delay, and shutdown grace are
validated against conservative limits. The dispatcher uses the fixed approved `outbound-dispatch` queue;
the queue name is not configurable. The dedicated Redis/BullMQ Dispatcher suite passes against a
disposable local target; production Redis provisioning and deployment remain pending.

### Conversation-processing configuration

P4-T08 adds the disabled-by-default `CONVERSATION_PROCESSING_ENABLED` flag and bounded
`CONVERSATION_PROCESSING_*`, `CONVERSATION_LOCK_*`, and `CONVERSATION_DEBOUNCE_*` settings documented in
[`server/queues/README.md`](../../server/queues/README.md). The approved queue name is fixed to
`conversation-processing`; enabling it requires the PostgreSQL runtime and enabled Redis infrastructure.
Lock TTL/renewal, contention jitter, scan limits, Worker concurrency, debounce/max-wait, and shutdown grace
are validated before startup. The current processor is a placeholder that records durable ordered batches;
it does not invoke an Agent or send a channel message. A hard Redis stop requires a fresh queue runtime and
conversation-processing service restart, as verified by the focused disposable integration suite.

## WAHA deployment configuration

P4-T03 adds an explicit `infra/env/waha.env.example` for the separate WAHA Compose service. The local
foundation requires an injected `WAHA_API_KEY` in WAHA's `sha512:<hex>` form, the same plain client key in
`WAHA_HEALTHCHECK_API_KEY` for the internal authenticated health check, and a separate
`WHATSAPP_HOOK_HMAC_KEY`; none of these values is stored in the repository. It selects `WEBJS`, disables
dashboard and Swagger by default, keeps `WHATSAPP_HOOK_URL` empty until P4-T05 provides a receiver, and
limits the event list to `message,session.status`. Compose names the local session volume and private
bridge network through environment interpolation. The example is safe to copy to ignored
`infra/env/*.env` only; a production secret platform, hosting topology, and rotation workflow remain
pending.

P4-T04 adds the separate application-process adapter settings in `server/config/whatsapp.js`:
`WHATSAPP_ADAPTER_ENABLED`, `WAHA_BASE_URL`, plain client `WAHA_API_KEY`, `WAHA_SESSION_NAME`, bounded
request/health timeouts, safe health retry limits, response size, and pinned provider-version metadata. The
adapter is disabled by default. The plain client key is not the hashed Compose `WAHA_API_KEY` value, is
never logged or serialized, and must be injected only into the process that creates the adapter. Local HTTP
requires an explicit local/test switch; production-like external endpoints require HTTPS or an explicitly
trusted internal boundary. Webhook HMAC and ingress settings remain separate from protected recipient-target
configuration. When WhatsApp ingress is enabled, `MESSAGING_IDENTITY_ENCRYPTION_KEY` must be injected as
canonical base64 for exactly 32 bytes and `MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION` is a bounded
non-secret envelope label. The key is distinct from `WHATSAPP_HOOK_HMAC_KEY`, is non-enumerable in runtime
configuration, and is never stored in PostgreSQL or admin settings. Protected targets and Outbox
lease/send-phase settings are implemented prerequisites, and P4-T06 adds the dispatcher code. The
dispatcher remains disabled by default until an explicitly configured PostgreSQL/Redis/Adapter environment
is selected; the local disposable Redis/BullMQ gate is verified, while production operation remains pending.

### Telegram admin configuration

P4-T07 adds `TELEGRAM_ADMIN_BOT_ENABLED` and the Telegram process configuration in
`server/config/telegram.js`. Enabled mode fails closed without the Bot token, Webhook secret, exact decimal
User/Chat allow-lists, and an allow-listed `TELEGRAM_TEST_CHAT_ID`. The token, secret, allow-list values,
and test Chat are non-enumerable configuration values. `TELEGRAM_WEBHOOK_PUBLIC_URL` is optional until the
explicit registration command is run, but production-like URLs must use HTTPS; local HTTP is accepted only
for an explicitly enabled test fixture. Request timeout, body, and Webhook rate limits are bounded. No
Telegram Webhook is registered during startup and no provider request occurs while the feature is disabled.

### LangGraph foundation configuration

P5-T01 keeps Agent production routing disabled with `AGENT_GRAPH_ENABLED=false`. The foundation
checkpointer accepts only the explicit `LANGGRAPH_CHECKPOINT_DATABASE_URL`; it never falls back to
`DATABASE_URL`. `LANGGRAPH_CHECKPOINT_SCHEMA` defaults to the validated application-controlled
`langgraph_checkpoint` schema, `LANGGRAPH_CHECKPOINT_SETUP_ENABLED` defaults to `false`, and
`LANGGRAPH_STUDIO_TRACING` defaults to `false`. Setup is performed only by the explicit
`npm run agent:checkpoint:setup` command with the setup flag enabled. The URL is non-enumerable and never
appears in configuration output. Normal Core API startup and Phase 4 behavior do not require any Agent
configuration. A dedicated safe `TEST_DATABASE_URL` is mandatory for the real checkpoint integration test.

### Media-processing configuration

P5-T01C adds `MEDIA_PROCESSING_ENABLED=false` and validates bounded media limits, the approved MIME list,
download/provider deadlines, processing/policy versions, retry limits, retention windows, storage driver,
worker concurrency, and provider choices in `server/config/mediaProcessing.js`. Enabling media processing
requires PostgreSQL, Redis, and an explicit protected storage driver. `none` is the provider-pending default;
local storage and deterministic fake transcription/image-description providers are allowed only for
development/test fixtures and are rejected in production-like environments. The application does not accept
provider credentials through ordinary settings or queue payloads. See
[media-processing-foundation.md](../../docs/architecture/media-processing-foundation.md).

### Presence-aware turn assembly configuration

P5-T01D adds `TURN_ASSEMBLY_ENABLED=false`, so the feature is disabled unless explicitly enabled in a
PostgreSQL runtime with Redis/BullMQ available. `TURN_TEXT_QUIET_WINDOW_MS`, `TURN_MEDIA_QUIET_WINDOW_MS`,
`TURN_MAX_WAIT_MS`, and `TURN_MEDIA_GRACE_MS` are bounded, with defaults of 2500, 6500, 18000, and 5000
milliseconds. `TURN_PRESENCE_ENABLED=false` keeps connector presence advisory and separately disabled;
freshness, extension, batch, worker, reconciliation, and shutdown bounds are validated by
`server/config/turnAssembly.js`. `TURN_ASSEMBLY_ENABLED` and the existing
`CONVERSATION_PROCESSING_ENABLED` collector cannot be enabled together. Redis only carries the opaque
`normalizedTurnId` wake-up; PostgreSQL owns membership, deadlines, and final state. Production deployment,
presence availability, and Agent consumption remain pending.

### Agent Tool Gateway configuration

P5-T02 adds a disabled-by-default `AGENT_TOOL_GATEWAY_ENABLED` boundary in the Agent runtime. When enabled,
`CORE_API_BASE_URL`, a UUID `AGENT_SERVICE_IDENTITY_ID`, and an injected `AGENT_SERVICE_TOKEN` are required.
The base URL rejects credentials, query strings, hashes, and non-local HTTP outside development/test. Read
and booking timeouts, request/response byte limits, and read retry counts are bounded. The service token is
non-enumerable runtime configuration and is never placed in `.env.example`, graph state, logs, health output,
or queue payloads. The gateway has no runtime fallback to staff credentials or arbitrary URLs; production
deployment and credential provisioning remain pending.

### LangSmith tracing configuration

P8-T02 adds an application-owned LangSmith boundary that is disabled by default. Enabling it requires an
injected `LANGSMITH_API_KEY` and an explicit non-default `LANGSMITH_PROJECT`; production and staging project
names must identify their environment. The endpoint is HTTPS-only, timeouts/retries/queue size/shutdown
limits are bounded, sampling is deterministic by opaque local-run ID, and the runtime key is non-enumerable.
Ambient enable variables (`LANGSMITH_TRACING`, `LANGCHAIN_TRACING_V2`, `LANGSMITH_TRACING_V2`, and
`LANGCHAIN_TRACING`) fail closed before the boundary starts, while project-only variables do not enable it.
The same rule is enforced by the compiled Agent graph wrapper before invocation. Environment resolution
considers `NODE_ENV`, `APP_ENV`, `ENVIRONMENT`, and `DEPLOYMENT_ENV`, with production taking precedence over
staging and test. JSON runtime remains unavailable for durable local-run tracing, and automated tests use
only injected fakes. The trace export is always asynchronous, metadata-only, and post-commit; broader PII
redaction remains P8-T03 work.

### Agent behavior version metadata configuration

P8-T04 adds `APP_RELEASE_VERSION` as the server-owned immutable deployment identity captured in each
new PostgreSQL local Agent run. Production-like environments must inject an explicit commit SHA, image
digest identifier, or approved release ID; the runtime never executes Git or infers a release from a
branch. Test and development use deterministic safe fixtures when the variable is absent. Reserved
values such as `latest`, `unknown`, and branch/environment names are rejected. A deployment change
affects only new runs; replayed runs retain their persisted snapshot. Graph, prompt, model,
response-template, response-flow, and language-policy identifiers are strict safe metadata, not content.

### Online monitoring configuration

P8-T07 adds a centralized `ONLINE_MONITORING_*` resolver for bounded process-local metrics and alert
evaluation. `ONLINE_MONITORING_ENABLED=false` disables collection and alert delivery; the default internal
sink is not an external provider and reports `unconfigured` delivery. Capacity, sample, threshold, and
environment values are validated and bounded. Monitoring configuration never contains provider credentials,
customer content, queue identifiers, or database URLs. External alert routing, durable retention, and
deployment-specific operations remain pending.

## PostgreSQL runtime and migration variables

P2-T02 implements the migration database configuration foundation, and P2-T06 adds explicit runtime
selection. `PERSISTENCE_DRIVER` accepts only `postgres` or `json`; development defaults to `json` when the
variable is omitted, but the presence of `DATABASE_URL` never changes that choice. Production-like
environments must explicitly select `postgres`, which requires a valid `DATABASE_URL`. `TEST_DATABASE_URL`
is required by PostgreSQL tests and runtime composition tests and never falls back to `DATABASE_URL`; test
URLs must target a database whose name clearly indicates testing. `DATABASE_SSL` makes SSL behavior explicit
(`disable` for local development, `require`, or `verify-full`), and production-like environments reject
disabled SSL. Runtime
PostgreSQL startup verifies connectivity and migration checksums/status without applying migrations or
falling back to JSON. See [RUNTIME_CUTOVER.md](../../server/db/RUNTIME_CUTOVER.md).

## Service identity provisioning variables

P3-T02 adds controlled CLI guards rather than runtime startup defaults. Production-like service identity
commands require `SERVICE_IDENTITY_CONFIRM=I_UNDERSTAND` and a staff actor UUID from `--actor-id` or
`SERVICE_IDENTITY_ACTOR_ID`. These values authorize the operator workflow; they are not service bearer
credentials. The CLI never accepts a token argument, never creates a default identity, and prints a new
plaintext credential only once during creation or rotation. The operator must transfer that one-time value
to the consuming service environment; it is never stored in admin settings.

## Adding a new environment variable

1. Add it to the relevant `.env.example` (root for frontend `VITE_*`, `server/.env.example` for backend)
   with a comment explaining its purpose and default.
2. Read backend private values through the central runtime secret provider; read safe backend settings
   through the runtime settings adapter. Read browser-public values via `import.meta.env.VITE_YOUR_VAR`.
   Never hardcode a fallback secret/key.
3. Update [workflows/development.md](../workflows/development.md)'s environment variable tables.
4. If it's a secret (API key, token), also review [conventions/security.md](security.md).

This is a **required** OKF update per [AGENTS.md](/AGENTS.md)'s decision table ("Add a new environment variable").

## Common mistakes to avoid

- Don't assume a `server/.env` change takes effect without restarting `npm run server` (or use
  `npm run dev:server`, which uses `node --watch`).
- Don't add a provider value to `adminSettingsStore`, PostgreSQL `value_json`, frontend source, or a new
  JSON store. Add the variable to the appropriate example, validate it through the secret provider, and
  document any safe reference or manual platform transfer in [SECRETS.md](../../server/security/SECRETS.md).

## BookAi customer Telegram transport

Customer bot configuration is distinct from operator Telegram: TELEGRAM_CUSTOMER_BOT_ENABLED is false by default; the customer token and webhook secret are separate non-enumerable values. No ambient fetch transport is provided; synthetic fixtures must inject a mock explicitly. Customer runtime requires NODE_ENV=test, explicit TEST_DATABASE_URL, verified generated schema via supplied pool and protected recipient key; production-like modes and simultaneous legacy WhatsApp are rejected. See [customer transport](../architecture/components/telegram-customer-transport.md).
