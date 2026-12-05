# Redis and BullMQ Queue Foundation

P4-T01 adds the reusable queue foundation for iFixNow. P4-T06 adds the PostgreSQL-authoritative WhatsApp
Outbox dispatcher on top of it. Redis and BullMQ are operational infrastructure only; PostgreSQL remains
authoritative for durable records and idempotency.

## Current status

- `bullmq` and the direct `ioredis` client are installed.
- Queue configuration is validated by `server/config/queues.js`.
- Queue creation, Redis connections, retry defaults, retention, health, and shutdown are centralized
  under `server/queues/`.
- Local development defaults to `QUEUE_ENABLED=false`; no Redis connection is attempted by the normal
  local server unless queue infrastructure is explicitly enabled.
- No Redis service is provisioned by this repository. Production and staging deployment remain pending.
- On 2026-08-03, all 23 queue cases were verified against a disposable localhost-only `redis:7.4.2-alpine`
  instance using test database 15, with no persistent volume or production credentials. This verifies
  single-instance queue behavior only; staging, production, and multi-instance operation remain pending.
- `outbound-dispatch` is now used by the disabled-by-default P4-T06 Outbox dispatcher. Its jobs contain
  only `{ outboxId }`; message content and recipient targets remain in PostgreSQL.
- P7-T06 deliberately reuses `outbound-dispatch` for accepted customer answers. The reserved
  `customer-answer-delivery` name is not instantiated: PostgreSQL Outbox rows remain the durable delivery
  intent and the existing WhatsApp Worker remains the only provider-facing worker.
- P4-T06 code is covered by unit, isolated PostgreSQL, and live Redis/BullMQ Dispatcher tests. The
  dedicated suite passed 11/11 with zero skips against a disposable localhost-only `redis:7.4.2-alpine`
  target, including real enqueueing, two-Worker competition, PostgreSQL-owned retry/exhaustion, stale
  recovery, namespace cleanup, and stop/start recovery. The hard-stop scenario requires a fresh queue
  runtime and dispatcher restart; no real WhatsApp account or message is used.
- P4-T08 adds a disabled-by-default `conversation-processing` producer/Worker path. Its jobs contain only
  `{ conversationId }`; PostgreSQL owns durable batch membership, ordering, leases, and recovery. The
  focused suite passed 9/9 with zero skips against disposable PostgreSQL and Redis targets, including two
  Worker serialization, different-conversation concurrency, lock renewal, Worker restart, namespace cleanup,
  and Redis stop/start recovery. A hard Redis stop requires a fresh queue runtime and service restart.
- P7-T04 uses the `telegram-notification` queue only when its explicit feature flag is enabled. Admin
  replies use the PostgreSQL answer boundary; P7-T06 customer delivery uses the existing `outbound-dispatch`
  worker. P7-T07 through P7-T09, Agent, and LangGraph workflows remain outside this task.

## Configuration

Backend process configuration is loaded from `server/.env` or the process environment. Do not edit or
commit a local `.env` file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `QUEUE_ENABLED` | `false` locally; required/enabled in production-like environments | Enables the queue foundation. Production-like environments cannot disable it. |
| `QUEUE_REDIS_URL` | None | Runtime Redis URL when queue infrastructure is enabled outside tests. |
| `TEST_REDIS_URL` | None | Test-only Redis URL. It never falls back to `QUEUE_REDIS_URL`. |
| `QUEUE_REDIS_TLS` | Inferred from `rediss://` | Explicit TLS behavior for Redis. Production-like URLs must use TLS. |
| `QUEUE_NAMESPACE` | `ifixnow-<environment>` | Environment-specific BullMQ key prefix. Custom values must include the environment name. |
| `QUEUE_CONNECTION_TIMEOUT_MS` | `5000` | Bounded connection timeout. |
| `QUEUE_COMMAND_TIMEOUT_MS` | `5000` | Bounded shared producer/worker/event command timeout. Only the dedicated BullMQ worker duplicate has a 15s minimum for its bounded blocking read and watchdog; conversation lock renewals and health checks retain the configured timeout. |
| `QUEUE_SHUTDOWN_TIMEOUT_MS` | `10000` | Graceful worker/queue shutdown window. |
| `QUEUE_MAX_RECONNECT_ATTEMPTS` | `3` | Bounded Redis reconnect attempts. |
| `QUEUE_MAX_RETRIES_PER_REQUEST` | `3` | Bounded producer Redis request retries; workers use BullMQ's required null setting. |
| `QUEUE_DEFAULT_ATTEMPTS` | `3` | Bounded BullMQ job attempts. |
| `QUEUE_DEFAULT_BACKOFF_TYPE` | `fixed` | Deterministic `fixed` or `exponential` backoff. |
| `QUEUE_DEFAULT_BACKOFF_DELAY_MS` | `1000` | Default retry delay. |
| `QUEUE_MAX_BACKOFF_DELAY_MS` | `60000` | Maximum validated per-job retry delay. |
| `QUEUE_FAILED_JOB_RETENTION_AGE_SECONDS` | `604800` | Maximum failed-job retention age. |
| `QUEUE_FAILED_JOB_RETENTION_COUNT` | `1000` | Maximum failed-job retention count. |
| `QUEUE_COMPLETED_JOB_RETENTION_AGE_SECONDS` | `86400` | Maximum completed-job retention age. |
| `QUEUE_COMPLETED_JOB_RETENTION_COUNT` | `500` | Maximum completed-job retention count. |

Production-like startup fails closed when enabled Redis configuration is missing, malformed, not
TLS-protected, or when queue infrastructure is explicitly disabled. Redis URLs and passwords are never
included in configuration objects that are serialized, health output, errors, or logs.

## Queue registry

The central registry currently reserves these domain-neutral names:

- `conversation-processing`
- `turn-assembly`
- `outbound-dispatch`
- `telegram-notification`
- `customer-answer-delivery`
- `maintenance`
- `dead-letter`

The registry rejects unknown names and qualifies every BullMQ key with the validated environment
namespace. P4-T06 instantiates only the `outbound-dispatch` producer/Worker when explicitly enabled with
PostgreSQL, Redis, the WhatsApp Adapter, and recipient encryption. P7-T06 also reuses this worker; it does
not instantiate `customer-answer-delivery`. P7-T04 instantiates `telegram-notification` only when Telegram
escalation notifications are explicitly enabled with PostgreSQL, Redis, and the configured admin destination.
Other names remain reserved for later tasks.

## Retry and failure handling

Default job options are centralized and bounded. The initial default is three attempts with fixed
one-second backoff. A caller may provide only bounded `attempts`, `backoff`, `delay`, or an opaque stable
`jobId`; retention options cannot be disabled per job. BullMQ delivery remains at-least-once. Future
workers must classify permanent, transient, and uncertain-side-effect failures and enforce database
idempotency before side effects.

The initial dead-letter strategy is bounded BullMQ failed-job retention rather than a second dedicated
queue. Final failures remain inspectable with sanitized failure metadata, while PostgreSQL records remain
the recovery authority. This task does not expose a generic replay endpoint. Future replay must reload
authoritative records and preserve the original idempotency key.

## Dependency review

`postcss` is a transitive Vite build dependency and was updated from 8.5.15 to 8.5.25; `npm audit` now
reports zero vulnerabilities. BullMQ 5.81.3 transitively pins deprecated `cron-parser@4.9.0`. That is a
deprecation notice rather than an audit finding; removing it requires a BullMQ 6 compatibility review and
remains deferred.

## Lifecycle and health

`createQueueRuntime()` is created by the runtime composition root. It starts Redis explicitly, creates
queues and workers lazily through the registry, and closes workers before queues and Redis. The existing
single `SIGTERM`/`SIGINT` handlers in `server/index.js` continue to own process shutdown; queue resources
are closed through `runtime.close()` without adding competing signal handlers.

The internal queue health object follows the accepted health contract and reports only safe operational
state: Redis readiness, sanitized error categories, instantiated queue names, waiting/active/delayed/
failed/completed counts, paused state, and aggregate queue depth. It never reports URLs, credentials, job
payloads, customer data, or stack traces. Public HTTP health responses remain unchanged until a separately
reviewed health-contract exposure is needed.

## Conversation-processing queue

P4-T08 adds the disabled-by-default `CONVERSATION_PROCESSING_ENABLED` flag and bounded settings
`CONVERSATION_PROCESSING_SCAN_INTERVAL_MS`, `CONVERSATION_PROCESSING_SCAN_BATCH_SIZE`,
`CONVERSATION_PROCESSING_WORKER_CONCURRENCY`, `CONVERSATION_LOCK_TTL_MS`,
`CONVERSATION_LOCK_RENEW_INTERVAL_MS`, `CONVERSATION_LOCK_RETRY_MIN_MS`,
`CONVERSATION_LOCK_RETRY_MAX_MS`, `CONVERSATION_LOCK_MAX_CONTENTION_ATTEMPTS`,
`CONVERSATION_DEBOUNCE_MS`, `CONVERSATION_DEBOUNCE_MAX_WAIT_MS`, and
`CONVERSATION_PROCESSING_SHUTDOWN_TIMEOUT_MS`. The queue name is fixed to `conversation-processing`.
Enabling it requires the PostgreSQL runtime and an explicitly enabled Redis queue runtime. The lock uses a
namespaced random ownership token with compare-and-release/renew operations. Redis outage handling is
fail-closed: PostgreSQL work remains eligible and a fresh queue runtime/service restart resumes it.

Conversation jobs use the stable `conversation-<UUID>` ID, the `process-conversation` job name, the exact
`{ conversationId }` payload, and BullMQ attempts `1`. Message text and external identity values remain in
PostgreSQL. The current processor only creates durable ordered batches and returns `ready_for_agent`; it does
not invoke an Agent or send a channel message. The focused live verification is:

```bash
node --test server/tests/conversation-ordering.test.js
```

## Presence-aware turn-assembly queue

P5-T01D adds the disabled-by-default `TURN_ASSEMBLY_ENABLED` successor path. It requires PostgreSQL and the
validated Redis runtime and cannot be enabled together with `CONVERSATION_PROCESSING_ENABLED`. The queue name
is `turn-assembly`, the job name is `finalize-turn`, the stable job ID is
`turn-finalize-<normalized-turn-UUID>`, and the exact payload is `{ normalizedTurnId }`. BullMQ attempts are
`1`; PostgreSQL owns message membership, quiet/max-wait deadlines, media readiness, presence freshness, and
finalization status. The worker reloads the source from PostgreSQL, so Redis never carries text, captions,
transcripts, image descriptions, provider IDs, recipients, tokens, or keys.

Defaults are `TURN_TEXT_QUIET_WINDOW_MS=2500`, `TURN_MEDIA_QUIET_WINDOW_MS=6500`,
`TURN_MAXIMUM_WAIT_MS=18000`, and `TURN_MEDIA_PROCESSING_GRACE_MS=5000`. Presence is separately disabled by
default with `TURN_PRESENCE_ENABLED=false`; its typing/recording extension is advisory and capped by the
maximum wait. See [presence-aware-turn-assembly.md](../../docs/architecture/presence-aware-turn-assembly.md).

The focused disposable PostgreSQL suite verifies membership, deterministic order, concurrent attachment,
presence freshness/capping, late-message separation, finalization idempotency, and media grace. The focused
disposable Redis suite verifies the real queue contract, duplicate scheduling, two competing Workers, Worker
restart, explicit reconnect/readiness degradation, and namespace-scoped cleanup with an outside sentinel.
No live WAHA presence event, Agent call, or customer response is claimed.

## Safe testing

Unit tests run without Redis:

```bash
npm run test:queues
```

Redis integration tests require an explicit `TEST_REDIS_URL` with a test-only database number from 1
through 15, for example `redis://127.0.0.1:6379/15`. A unique `ifixnow-test-*` namespace is generated
per test. Cleanup scans and deletes only keys under that namespace; it never uses `FLUSHALL` or `FLUSHDB`.
When the explicit safe target is absent, integration cases are reported as skipped. The corrective P4-T01
run executed all 23 cases against the pinned disposable local instance; enqueue/process, retry, final
failure, sanitization, deduplication, counts, reconnect, worker restart, and namespace cleanup with an
outside sentinel all passed. This does not verify production deployment or multi-instance behavior. A
configured production-like environment or protected host is reported as an unsafe target. Real credentials
and production Redis are prohibited.

The full test command remains:

```bash
npm test
```

Existing PostgreSQL tests continue to require their separate `TEST_DATABASE_URL` guard. Runtime JSON
files are not used by queue tests.

## Operational limits and next work

This foundation does not provision Redis, Docker, Compose, Redis-backed rate limits, queue dashboards,
metrics exporters, Agent workers, or production monitoring. P4-T06 and P4-T08 add queue consumers but do not
provision Redis or perform real WhatsApp traffic. Exact hosting, dispatcher/conversation concurrency, queue
retention review, queue monitoring, and deployment topology remain operational decisions. P4-T08's live
conversation-ordering gate is complete against disposable local services; production operation and the
future Agent consumer remain pending.
