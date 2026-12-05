---
type: Troubleshooting Guide
title: Troubleshooting
description: Common failure modes in AtaProject and where to look first.
resource: ../../
tags: [workflow, troubleshooting]
status: draft
generated:
  by: openai-codex/gpt-5
  at: 2026-08-04T13:27:26Z
sources:
  - id: client-ts
    resource: ../../src/api/client.ts
    title: ApiError and request() fetch wrapper
  - id: server-app
    resource: ../../server/app.js
    title: CORS headers and error mapping
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: HTTP transport and abuse-control troubleshooting
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: Validated HTTP security configuration
  - id: mock-api
    resource: ../../src/api/mockApi.ts
    title: Frontend booking API adapter and failure behavior
  - id: test-runbook
    resource: ../../server/db/TEST_DATABASE.md
    title: PostgreSQL test isolation and migration recovery runbook
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Staff authentication troubleshooting boundary
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Provider-secret startup validation and metadata
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Secret migration and redaction runbook
  - id: secret-audit
    resource: ../../scripts/security/audit-secrets.js
    title: Read-only redacted secret audit command
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-runtime
    resource: ../../server/queues/runtime.js
    title: Queue lifecycle and internal health behavior
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ operations and safe test runbook
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: WAHA deployment, health, session, and cleanup runbook
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: WAHA Compose runtime settings
  - id: waha-health-probe
    resource: ../../infra/scripts/check-waha-health.mjs
    title: Authenticated WAHA health and session probe
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: WhatsApp adapter boundary and error categories
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic WhatsApp adapter failure and normalization tests
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Protected recipient-target startup configuration
  - id: delivery-safety-doc
    resource: ../../docs/architecture/outbox-delivery-safety.md
    title: Outbox lease, send-phase, and recovery troubleshooting boundary
  - id: dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: Outbox dispatcher lifecycle and failure handling
  - id: dispatcher-service
    resource: ../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery failure classification
  - id: dispatcher-tests
    resource: ../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated Outbox dispatcher PostgreSQL verification
  - id: telegram-config
    resource: ../../server/config/telegram.js
    title: Telegram admin configuration and fail-closed validation
  - id: telegram-doc
    resource: ../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin skeleton operations and verification status
  - id: telegram-operations
    resource: ../../scripts/telegram/admin-channel.mjs
    title: Explicit Telegram health, registration, and test-message command
---

This is a draft, built from reading the code rather than from observed incidents — verify against actual
symptoms before trusting a specific diagnosis.

## "Cannot reach the server. Is the backend running?"

Thrown by `ApiError` in [`src/api/client.ts`](/src/api/client.ts) when `fetch` itself throws (network
error, backend not running, or CORS rejection surfacing as an opaque network error in the browser).
Check:
1. Is `npm run server` actually running, and on the port `VITE_API_BASE_URL` points at?
2. Does the backend's exact `ALLOWED_ORIGINS` list cover the frontend's origin? Production-like
   configuration rejects wildcard origins and arbitrary reflection.
3. For booking submission, P1-T04 now treats this as a real failure: no local booking or reference is
   created, the form remains available, and the customer can retry. A successful confirmation requires a
  backend-generated reference. If the error repeats, inspect the API base URL, CORS configuration, and
  backend logs without exposing the customer payload in the browser.

## The browser reports `origin_not_allowed` or preflight fails

Check the exact scheme, hostname, and effective port in `ALLOWED_ORIGINS`; path fragments, suffix matches,
wildcards in production-like environments, and untrusted forwarding headers are rejected. Confirm the
browser's requested method/header set is within the explicit preflight policy. Staff/admin cookie calls also
need the approved origin and use credentials only on those paths. See [HTTP_SECURITY.md](../../server/security/HTTP_SECURITY.md).

## The API returns `https_required`, `host_not_allowed`, or `forwarded_header_invalid`

The HTTP boundary validates Host and proxy headers before routing. Configure `TRUSTED_PROXY_HOPS` to the
actual fixed proxy chain, ensure the proxy supplies a consistent HTTPS signal, and use an approved host.
Do not solve this by trusting arbitrary `X-Forwarded-*` values. Certificate provisioning and proxy topology
remain deployment responsibilities.

## The API returns `429 rate_limited`

Respect the bounded `Retry-After` response and avoid rapid retries. The current limiter is per process and
categorizes login, service-auth failures, staff administration, service identity, booking, estimate, Repair
Chat, voice, and general traffic. Health endpoints remain available. Distributed counters and edge limits
are not implemented yet, so production deployment still needs an operational enforcement plan.

## The API returns `413 request_body_too_large`

The endpoint-specific body limit was exceeded before JSON parsing. Send only the required fields and keep
voice payloads within the configured voice bound; do not raise limits globally to accommodate ordinary
requests. Header-limit failures are similarly intentional and should be diagnosed from sanitized logs.

## The queue runtime cannot connect to Redis

Local development keeps `QUEUE_ENABLED=false` by default, so a Redis error means queue infrastructure was
explicitly enabled. Outside tests, verify that `QUEUE_REDIS_URL` is present, uses a valid `redis://` or
`rediss://` URL, and that the configured host and database are the intended environment. Production-like
configuration requires TLS and cannot disable queues; do not paste the Redis URL or password into logs or
reports. The runtime exposes only sanitized queue health categories.

For queue integration tests, set `TEST_REDIS_URL` explicitly to an isolated database from 1 through 15.
It never falls back to `QUEUE_REDIS_URL`, rejects configured production hosts, and reports missing targets as
skips. If the target is unavailable, run the unit subset with `npm run test:queues` and record the skipped
integration prerequisite rather than pointing tests at a shared or production Redis instance. See
[server/queues/README.md](../../server/queues/README.md).

## WAHA is unhealthy or the API is unauthorized

Run the bounded probe with the plain API key supplied through the local secret-transfer procedure:

```bash
WAHA_API_KEY='<plain-local-key>' node infra/scripts/check-waha-health.mjs
```

An HTTP 401 from `/api/sessions?all=true` without `X-Api-Key` is expected. A failed authenticated
`/health` check means the container is not ready; inspect only the named Compose project's recent logs,
the pinned image, and the health-check status. Never paste the API key or HMAC key into logs, tickets, or
chat. Confirm that the service is bound to `127.0.0.1`, not a public interface.

## WAHA session is `STOPPED`, `SCAN_QR_CODE`, or `FAILED`

`STOPPED` is a valid unpaired local state and is what the P4-T03 smoke test expects. `SCAN_QR_CODE` or a
passkey state requires an intentional pairing operation, which P4-T03 does not perform. `FAILED` requires
the session and container logs to be checked for connector/resource errors; restart only the named local
Compose project after preserving the session volume. Do not delete `/app/.sessions` unless re-pairing and
loss of the disposable session are explicitly intended.

## WAHA webhook delivery is not configured

P4-T03 leaves `WHATSAPP_HOOK_URL` empty until the private receiver is deliberately configured. P4-T04
provides the replaceable adapter and P4-T05 provides raw-body HMAC verification, event ingress, persistence,
and idempotent handoff. P4-T06A additionally requires `MESSAGING_IDENTITY_ENCRYPTION_KEY` when ingress is
enabled so valid direct chat targets can be protected. A missing or malformed key is an intentional
fail-closed startup error; never use a development fallback or paste the key into logs. The event allow-list
must remain `message,session.status`; wildcard events are not a troubleshooting shortcut.

## A direct identity has no delivery target

This is expected for historical or unsupported identities. The deterministic identity hash is for lookup and
cannot be sent to WAHA. A valid authenticated direct event stores a separate AES-256-GCM recipient-target
envelope; group `@g.us` events never create one. Do not derive a target from the hash or manually update the
database with plaintext. Inspect only the presence flag or the explicit delivery-context metadata and run
the isolated PostgreSQL tests described in [outbox delivery safety](../../docs/architecture/outbox-delivery-safety.md).

## An Outbox row is `outcome_unknown`

`failed/outcome_unknown` means a provider submission may have happened before the process lost its result.
The P4-T06 dispatcher intentionally excludes it from automatic eligibility. Do not reset it to `pending`,
replay it manually, or call WAHA from a shell; no reconciliation endpoint or UI exists in this task. An
expired `processing/claimed` row is different: it can safely recover to `pending/not_started` because
submission had not started. See [outbox dispatcher](../../docs/architecture/outbox-dispatcher.md) and
[outbox delivery safety](../../docs/architecture/outbox-delivery-safety.md).

## Outbox jobs are not being enqueued

The dispatcher is disabled by default. Confirm `OUTBOX_DISPATCHER_ENABLED=true` only in a PostgreSQL
runtime with enabled Redis, an enabled WhatsApp Adapter, a valid recipient encryption key, and a lease
longer than the Adapter request timeout. Inspect the internal dispatcher and queue health categories
without logging a message or recipient. A Redis enqueue error leaves PostgreSQL work pending for a later
scan; do not edit the Outbox row or point a test at a shared Redis target. The dedicated local Redis/BullMQ
gate passed, including stop/start recovery; a hard Redis stop requires a fresh queue runtime and dispatcher
restart. Production Redis remains pending.

## An Outbox row is dead-lettered

Dead-lettering means the dispatcher found a deterministic permanent failure such as invalid canonical
message data, missing/tampered recipient protection, unsupported text, or exhausted safe attempts. The
canonical outbound message remains an audit record, but the row is not automatically retried. Inspect only
the sanitized failure category and opaque Outbox ID; never include message text, recipient data, ciphertext,
keys, or Provider responses in a ticket.

## The WhatsApp adapter reports an error

Use the stable adapter category rather than copying a provider response body into a ticket or log. The
categories distinguish `unauthorized`, `forbidden`, `session_not_found`, `session_not_ready`,
`provider_unavailable`, `provider_timeout`, `provider_rejected`, `provider_invalid_response`, and
`unknown_outcome`. A send timeout is an uncertain outcome and is not automatically retried; reconcile it
through the future persisted outbox and idempotency workflow. Adapter errors are bounded and redacted, and
WAHA keys must never appear in URLs, payloads, or diagnostics. See
[whatsapp-adapter.md](../../docs/architecture/whatsapp-adapter.md).

## Telegram admin Webhook is rejected

Confirm `TELEGRAM_ADMIN_BOT_ENABLED=true`, the process-injected secret, and the exact
`X-Telegram-Bot-Api-Secret-Token` header. Duplicate or conflicting secret headers are rejected. The
Webhook must be JSON and within `TELEGRAM_WEBHOOK_BODY_LIMIT_BYTES`; `429` means the bounded in-process
Telegram rate limit was reached. The route does not use staff cookies, service bearer tokens, or CORS as
authentication.

## Telegram Admin update is ignored

The skeleton requires both the canonical `message.from.id` in `TELEGRAM_ALLOWED_USER_IDS` and
`message.chat.id` in `TELEGRAM_ALLOWED_CHAT_IDS`. Username, display name, forwarded identity, and text
cannot authorize a User or Chat. Only text `message` updates are supported; media, callback queries,
channel posts, bot-authored messages, and other update types are safely ignored. Duplicate `update_id`
values are ignored within the current process. This component creates no customer, booking, ticket, Redis,
Outbox, or WhatsApp state.

## Telegram health or test command fails

Run `node scripts/telegram/admin-channel.mjs health` with explicit process-injected credentials. `health`
performs read-only `getMe` and `getWebhookInfo`; it does not register a Webhook or send a message. The
`register-webhook` command requires `TELEGRAM_WEBHOOK_PUBLIC_URL` and uses only `message` updates; pending
updates are not dropped unless `--drop-pending-updates` is explicit. `send-test-message` can target only
the configured allow-listed `TELEGRAM_TEST_CHAT_ID` and sends one fixed non-PII connectivity message.
The live operator verification on 2026-08-04 passed `getMe`, `getWebhookInfo`, and exactly one fixed test
message with returned-Chat allow-list validation. Repository tests remain synthetic; no public HTTPS
endpoint was registered and no inbound Telegram Update was tested.

## Staff dashboard shows `401 unauthorized`

The PostgreSQL runtime did not receive a valid `ifixnow_staff_session` cookie. Sign in again through the
staff login page, check that the browser is calling the configured API origin with credentials enabled, and
confirm that the user is active and has an assigned role. The server intentionally returns a generic auth
error for invalid credentials; inspect only sanitized server logs and never paste passwords or session
tokens. The JSON compatibility runtime returns `503` for protected staff routes because it has no staff-user
store. See [STAFF_AUTH.md](../../server/security/STAFF_AUTH.md).

## Voice note returns `needs_transcript` / 202 unexpectedly

Either no speech was detected (`isNoSpeechResult()` pattern match in `voiceService.js`) or the required
provider key isn't configured (`GEMINI_API_KEY` missing when audio was sent, provider is `openai` but no
transcript accompanied the audio). Check `GET /api/health`'s `voiceProvider` field or
`GET /api/admin/settings`'s `ai.geminiKeyConfigured` / `keySource` / `secretSource` — see
[gemini-voice.md](../architecture/integrations/gemini-voice.md).

## Provider secret audit reports a finding

Run `npm run secrets:audit` to see the file path, field path, classification, and next action without a
secret value. For a legacy JSON value, use `npm run secrets:migrate:plan` and follow
[SECRETS.md](../../server/security/SECRETS.md) to transfer it manually to the approved environment or
platform secret store; do not copy it into PostgreSQL settings or commit it. A startup configuration error
means an injected value is missing, malformed, or a placeholder in a production-like environment.

## Coverage map is a flat SVG instead of an interactive Google Map

`VITE_GOOGLE_MAPS_API_KEY` is unset or invalid — this is an intentional fallback, not a bug, but confirm
the key if the real map is expected. See [google-maps.md](../architecture/integrations/google-maps.md).

## A booking or setting isn't a admin change I made

`bookingStore.js` and `adminSettingsStore.js` read/rewrite their whole JSON file per call with no
locking — a rapid double-submit or concurrent admin edits can race and the last write wins silently. See
[booking-store.md](../architecture/components/booking-store.md).

## `npm run test:server` "lost" bookings

The current API test redirects writes to fictional temporary JSON files and verifies that the active
runtime storage checksums remain unchanged. If a test fails with a storage-protection error, inspect the
test fixture cleanup and path guard; see [workflows/testing.md](testing.md) and the
[PostgreSQL test runbook](../../server/db/TEST_DATABASE.md).

## Something in the wizard doesn't match what's in the admin/backend

Check whether the field lives in the frontend API adapter/UI state or the real backend
(`server/data/*`, `adminSettingsStore.js`). Catalog, pricing, and repair-issue authority now use the Core
API; the frontend must not invent a booking reference or status. See [project/open-questions.md](../project/open-questions.md).
