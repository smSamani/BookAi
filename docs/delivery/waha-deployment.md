# WAHA Local Deployment Foundation

Status: Implemented local foundation; production deployment pending

This document records the P4-T03 deployment boundary for the WAHA WhatsApp pilot. It provisions a
disposable, localhost-only WAHA service for operator verification. P4-T04 now adds a separate adapter
client and normalizer; this runbook still does not implement an application webhook receiver, persistence
ingestion, queue producers/workers, Telegram, Agent, or production hosting.

## Selected image and engine

The local ARM64 baseline selected on 2026-08-03 is:

```text
devlikeapro/waha:arm-2026.7.2@sha256:16fd5a3b5d6ed9b34af081bef2db5878ee961e951b0429f2c915122dceeaa8fa
```

The tag and digest were checked against the [official Docker Hub tags](https://hub.docker.com/r/devlikeapro/waha/tags)
and the image manifest was inspected for `linux/arm64`. The digest is intentionally recorded in both
Compose and this runbook. A different host architecture requires a separate official image-manifest
review; do not replace this reference with `latest` or an unreviewed tag.

The initial and fixed engine is `WEBJS`, which uses Chromium/Puppeteer and therefore needs more memory and
process headroom than a small HTTP-only service. Dashboard, Swagger, the webhook event allow-list, and the
connector retry bounds are also fixed in Compose for this pilot. WAHA is a channel connector only.
Business logic must remain in the future replaceable adapter and Core API boundaries.

The [official WAHA configuration](https://waha.devlike.pro/docs/how-to/config/) and
[WEBJS documentation](https://waha.devlike.pro/docs/engines/webjs/) are the implementation references.

## Local startup

Create a local ignored environment file from [the example](../../infra/env/waha.env.example). Generate a
plain client API key and a separate webhook HMAC key outside the repository. Store the SHA-512 API-key form
for WAHA authentication and the same plain key only in the private health-check variable:

```bash
openssl rand -hex 32 > /tmp/waha-api-key.txt
API_KEY=$(< /tmp/waha-api-key.txt)
API_HASH=$(printf %s "$API_KEY" | shasum -a 512 | awk '{print $1}')
printf '%s=sha512:%s\n%s=%s\n' 'WAHA_API_KEY' "$API_HASH" 'WAHA_HEALTHCHECK_API_KEY' "$API_KEY"
openssl rand -hex 32
```

Transfer generated values through the local ignored env file or a platform secret injector. Do not print
or commit the plain API key, the HMAC key, or an environment file containing either value. The Compose
file fails closed when either required secret is missing.

Use an explicit env file and project name for every local operation:

```bash
WAHA_ENV_FILE=infra/env/waha.env
WAHA_COMPOSE='infra/compose/compose.waha.yml'
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" config
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" pull
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" up -d
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" ps
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" logs --tail=100 waha
```

`restart` is explicit and bounded by the Compose policy. `down --volumes --remove-orphans` is permitted
only with the named local project when intentionally deleting the disposable session volume:

```bash
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" restart waha
docker compose --env-file "$WAHA_ENV_FILE" -p ifixnow-waha -f "$WAHA_COMPOSE" down --volumes --remove-orphans
```

## Network isolation

The published port is bound to `127.0.0.1` only. The service uses a private project bridge network so it
can make outbound connector traffic, but it has no Core API, PostgreSQL, Redis, or host-network link. The
Compose file contains no reverse proxy, public DNS, TLS termination, or public binding. Production use
requires a separately approved private network and HTTPS/reverse-proxy design; this local foundation must
not be exposed directly to the internet.

The WAHA API key is mandatory for `/health` and API routes. The internal container health check uses the
separately injected `WAHA_HEALTHCHECK_API_KEY` value to authenticate to loopback without printing the
credential. `WAHA_API_KEY_EXCLUDE_PATH` is intentionally empty.

## Dashboard, Swagger, and secrets

The dashboard and Swagger are disabled by default with `WAHA_DASHBOARD_ENABLED=false` and
`WHATSAPP_SWAGGER_ENABLED=false`. They must remain disabled for the pilot unless an explicitly protected
operator environment is approved later. The API key is injected at startup in WAHA's documented
`sha512:<hex>` form; clients authenticate with the corresponding plain key using `X-Api-Key`.

The named `waha_sessions` volume is mounted at `/app/.sessions`. It contains sensitive session material
and is not a repository bind mount. Treat it as protected operational data. Deleting it logs out or
requires re-pairing the session; backup, retention, encryption, and recovery policy remain deployment
decisions.

## Webhook configuration

`WHATSAPP_HOOK_URL` is empty because P4-T05 has not created an application receiver. The P4-T04 adapter
can normalize approved synthetic or received payloads when called by a future ingress boundary, but no
inbound event is accepted, persisted, or queued by this deployment task. If a receiver is added later, the global event
allow-list is limited to `message,session.status`; wildcard `*` events are prohibited. The configured
retry policy is constant backoff with a two-second delay and four attempts, which is a bounded connector
retry only and does not replace the future durable outbox.

The [official events documentation](https://waha.devlike.pro/docs/how-to/events/) requires verification
of the raw request body using `X-Webhook-Hmac` and `X-Webhook-Hmac-Algorithm: sha512`. The receiver must
verify that signature before any normalization or persistence and must not trust connector payloads as
business authority. The HMAC key is already a required injected setting so the future adapter can use the
same boundary without changing Compose.

## Health and session readiness

The image does not provide a health check in its inspected metadata, so Compose adds a bounded internal
HTTP check for `GET /health` using the injected health-check key. The authenticated [health endpoint](https://waha.devlike.pro/docs/how-to/observability/)
must return HTTP 200 and `{"status":"ok"}`. The companion probe checks that endpoint and then reads
`/api/sessions?all=true` without printing response bodies or credentials:

```bash
WAHA_API_KEY='<plain-local-key>' \
node infra/scripts/check-waha-health.mjs
```

Service health is not session readiness. The accepted session states include `STOPPED`, `STARTING`,
`SCAN_QR_CODE`, `PASSKEY_REQUIRED`, `PASSKEY_CONFIRMATION_REQUIRED`, `WORKING`, and `FAILED`. The
[official session documentation](https://waha.devlike.pro/docs/how-to/sessions/) is authoritative for
the lifecycle. P4-T03 does not pair a real account; a local smoke test may create a stopped disposable
session and verify that its state survives a container restart.

## Hardening and resource controls

The Compose foundation uses `read_only`, tmpfs for `/tmp` and `/run`, `no-new-privileges`, all capability
drops, no privileged mode, no Docker socket, bounded PIDs, two CPUs, two GiB memory, and rotating JSON
logs. The official image inspection showed no non-root `USER` declaration, so the current image runs with
its default/root identity. This is an explicit image constraint, not a claim of non-root hardening; a later
image or deployment decision must verify compatibility before changing it.

The resource values are bounded local-pilot defaults and have not been load-tested for production traffic.
WEBJS/Chromium usage, session count, log volume, and restart behavior require operational monitoring later.

## Local verification procedure

The safe local verification sequence is:

1. Generate disposable API and HMAC values in a temporary ignored file outside the repository. Never use a
   real provider key, real customer data, or a real WhatsApp account.
2. Run `docker compose ... config`, `pull`, `up -d`, `ps`, and the authenticated health probe.
3. Request `/api/sessions?all=true` without a key and expect HTTP 401. Repeat with the plain key and expect
   a JSON array.
4. Create `{ "name": "p4-t03-test", "start": false }` through the authenticated API and verify the
   session is `STOPPED`; do not start it or scan a QR code.
5. Confirm the named session volume exists, restart only the named Compose project, and verify the stopped
   session remains present.
6. Inspect bounded logs without printing them to the final report. Fail the check if the plain API key or
   HMAC key appears in the logs.
7. Run `docker compose ... down --volumes --remove-orphans` with the explicit disposable project and
   verify that only its container, network, and session volume were removed.

The repository checks are:

```bash
node infra/scripts/validate-waha-config.mjs
node --test infra/tests/waha-config.test.mjs
```

The local service can be verified without pairing an account. The required P4-T03 report must state:

```text
WAHA service verified: yes
Real WhatsApp account paired: no
Real WhatsApp message sent: no
```

## Upgrade and rollback

An upgrade requires a deliberate image-tag and digest review against the official registry, a Compose
config check, a disposable smoke test, and a documented session-volume backup decision. Rollback means
restoring the previous exact image reference and rerunning the same checks. No auto-updater is configured.
The unofficial connector risk remains accepted only for the pilot; a dedicated business number, no-spam
policy, website booking/tracking fallback, reconnection runbook, and a future official WhatsApp Business
Platform migration path are required before production use.

## Boundaries preserved

P4-T03 creates deployment infrastructure only. P4-T04 adds the separate WhatsApp adapter, client,
channel-neutral normalization, send mapping, and read-only health behavior. There is still no application
webhook route, PostgreSQL ingestion, outbox dispatcher, Redis/BullMQ producer or worker, Telegram workflow,
Agent runtime, AI provider integration, or production deployment.
