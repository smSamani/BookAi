# BookAi isolated Cloud fixture runbook

This runbook is for the private BookAi repository in Codex Cloud, **not production or a MacBook development session**. No actual customer data, live bot token, model credential, customer endpoint or deployment is needed. Keep the repository private.

## Prerequisites

Node 24.22.3, npm, and an explicitly disposable PostgreSQL database and Redis database on numeric loopback. The fixture command requires a PostgreSQL database name with a test marker and an isolated nonzero Redis DB; it rejects remote hosts, URL options/query strings, and ambient runtime DB fallback. It creates a fresh generated schema and a unique test queue namespace, uses test-only service credentials and separate synthetic chat IDs, and never writes the normal JSON runtime storage.

The following commands are an example **for a fresh disposable Cloud workspace**; use different unused ports/names if fixtures already exist. These are fictional local-only credentials and must not be reused elsewhere.

```sh
docker run --rm -d --name bookai-demo-pg \
  -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=fixture_local_only \
  -e POSTGRES_DB=bookai_test -p 127.0.0.1:15432:5432 \
  postgres:17.5-alpine@sha256:6567bca8d7bc8c82c5922425a0baee57be8402df92bae5eacad5f01ae9544daa
docker run --rm -d --name bookai-demo-redis -p 127.0.0.1:16379:6379 \
  redis:7.4.2-alpine@sha256:02419de7eddf55aa5bcf49efb74e88fa8d931b4d77c07eff8a6b2144472b6952
export TEST_DATABASE_URL=postgresql://fixture:fixture_local_only@127.0.0.1:15432/bookai_test
export TEST_REDIS_URL=redis://127.0.0.1:16379/15
export DATABASE_SSL=disable
npm ci
```

## Smoke and interactive fixture

```sh
# Runs the mock status and human escalation scenarios, then exits and cleans up.
npm run demo:fixture -- --smoke
# Also performs one reviewed and explicitly confirmed synthetic Core booking.
npm run demo:fixture -- --smoke --seed-booking
# Keeps the seeded local API available for the authenticated staff UI.
npm run demo:fixture -- --seed-booking
# In a second Cloud terminal, start the frontend.
npm run dev -- --host 127.0.0.1
```

The interactive command listens only on 127.0.0.1:8787; Vite uses the local API (the existing default API URL is http://localhost:8787/api). If choosing a different BOOKAI_FIXTURE_PORT, set VITE_API_BASE_URL for the frontend to its matching loopback API URL and configure only matching local origins. The command prints a newly generated temporary fixture operator account/password **only in interactive mode**, never the service token, bot secret or encryption key. The account has AI Operations permissions, not general admin or booking list permissions. Use the staff workspace to see mock runs, ticket metadata, counts, generation-fenced pause/release and a fixed synthetic SDK routing lab. No production replay control exists. The staff view also projects bounded booking draft metadata and permits audited acknowledgment of the exact observed failure revision. Acknowledgment does not alter, resolve or replay a failure. The demo seeds a pending human-help ticket; separate mocked operator notification and correlated answer completion are exercised in the integrated runtime automated test.

No external provider calls occur; both live Telegram and OpenAI activation remain out of scope. The local fixture model provides a bounded SDK decision. Core prices/status and booking creation remain authoritative. A booking is created only when the optional scenario sends a synthetic confirmation **after** the mock review was accepted.

Ctrl+C/SIGTERM requests shutdown even during initialization, drains in-flight fixture work, closes runtime/gateway/HTTP, drops only the generated owned test schema and cleans only its Redis namespace. A forced process kill cannot guarantee cleanup; use the generated schema safety and specific queue namespace procedures in [test DB runbook](../../server/db/TEST_DATABASE.md) and [queue test safety](../../server/queues/testSafety.js). Never flush Redis, drop a database or remove unrelated schemas. The service credential is temporary; restart the demo to obtain a new isolated fixture.

## Verification and rollback

```sh
npm run build
npm run lint
node scripts/validate-okf.mjs
npm run test:agent
npm run test:server
npm run verify:release -- --profile main --output /tmp/bookai-release-evidence.json
npm run test:db:backup-restore
npm run test:db:cutover
node --test server/tests/bookai-fixture-runtime.test.js server/tests/bookai-fixture-worker.test.js server/tests/telegram-customer-ingress.test.js
```

Use the PostgreSQL container's matching pg_dump/psql for backup/restore tests if client binaries are not installed. Where an explicit dedicated disposable Redis stop/start container is provisioned, run the two optional outage tests serially, never against shared/live service infrastructure. The standard main gate verifies queue/migration, full server and agent tests, dependency/secrets/privacy/evaluator checks; it does not assert live-provider cost/latency, staging smoke, production rollback or release-candidate readiness.

The durable ledger in [PROJECT_PROGRESS.md](../../PROJECT_PROGRESS.md) contains verified milestone commits and review evidence. Roll back code by selecting a prior private commit in a separate working tree; for schema rollback rehearse restoring the separate synthetic backup, not reversing or rewriting applied migrations. Migrations 0024–0029 are additive; never downgrade a live schema in this task.

Booking recovery: a route alone is not authority. The persisted exact authorization reservation binds review/version/consent/generation/input digest/idempotency before Core, permits same-operation replay only on current scope, and does not extend an unreserved stale review. A prior unresolved reservation fences automatic work across consent and human-control generations. A permitted staff member must verify actual Core outcome (with an authorized Core-booking staff member if needed) before acknowledging reviewed release. No automatic rerun or new booking is exposed. Generated demo DBs start fresh; do not automatically replay old pre-0028 in-flight fixture turns.

Production activation, real account enrollment, provider safety testing, external observability, full retention/deletion policy and deployment remain out of authorization. Do not add live secrets, customer tokens/records, or publish this repository.


## Optional synthetic voice, image and PDF coverage

The automated fixture suite (not the interactive default seed) exercises bounded standalone voice notes, photos and metadata-only PDF documents through the official mock getFile/file endpoint, protected local storage, fake transcription/image description and SDK turn consumption:

```sh
node --test server/tests/telegram-customer-media.test.js server/tests/media-processing-postgres.test.js
```

The runtime requires `MEDIA_PROCESSING_ENABLED=true`, `MEDIA_STORAGE_DRIVER=local`, a dedicated absolute temporary `MEDIA_STORAGE_LOCAL_ROOT`, and both `MEDIA_TRANSCRIPTION_PROVIDER=fake` and `MEDIA_IMAGE_DESCRIPTION_PROVIDER=fake`; the test manages those resources itself. Consent v3 is required; prior notice versions require fresh notice delivery and opt-in. Raw PDFs are temporarily retained in protected local fixture storage for bounded signature validation, but neither parsed/rendered nor sent to models/providers. Videos, non-PDF documents, voice captions and real provider processing are not supported in this fixture. Raw provider references are encrypted and scope-bound, then atomically revoked on terminal status, withdrawal or takeover; existing protected media retention rules apply to local fixture bytes.


### Fixture media format matrix

All accepted media are private, direct, non-forwarded, post-consent, current-scope
messages. Telegram's public [Bot API document schema](https://core.telegram.org/bots/api#document)
and [getFile](https://core.telegram.org/bots/api#getfile) transport are exercised only
with injected mock responses. No caller-supplied URLs, redirects, or actual bot calls.

| Input | Accepted bounds (default fixture config; smaller per config) | Processing / trust |
|---|---|---|
| Voice note | OGG/Opus, MP3, WAV with matching signature; max 10 MiB, 10 min; no caption | Fake transcript, generated/untrusted evidence only |
| Photo | JPEG/PNG/WebP matching signature and bounded real dimensions; max 12 MiB, 8192×8192 and 40M pixels | Fake description, generated/untrusted evidence; caption is authored text |
| PDF document | Sender declares application/pdf, provider path ends in PDF, bounded size <= 20 MiB, matching PDF header signature | Fixed filename document.pdf, safe metadata and authored caption only. No PDF parsing/rendering/OCR, no document bytes sent to model. Protected local bytes follow fixture media retention. Header check is not full document or malware validation. |
| Unsupported | Video/audio-as-music, arbitrary files, mixed attachments, voice captions, stickers, groups, forwarded messages, invalid/oversized declared media | Ignored before processing, no provider retrieval. Invalid downloaded bytes fail existing validation/quarantine. |

The code also caps downloads by the configured global limit and the Bot API
transport limit. A caption can supply allowed authored information but attachment
metadata/generated evidence cannot itself authorize a booking or confirm a review.
Full document content processing, antivirus/sandboxed parsing, real provider validation,
production retention and customer-facing unsupported-format notices require separate design
and authorization. Do not send real documents or personal media into the fixture.
