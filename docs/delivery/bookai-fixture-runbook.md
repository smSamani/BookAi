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

The runtime requires `MEDIA_PROCESSING_ENABLED=true`, `MEDIA_STORAGE_DRIVER=local`, a dedicated absolute temporary `MEDIA_STORAGE_LOCAL_ROOT`, and both `MEDIA_TRANSCRIPTION_PROVIDER=fake` and `MEDIA_IMAGE_DESCRIPTION_PROVIDER=fake`; the test manages those resources itself. Consent v4 is required; prior notice versions require fresh notice delivery and opt-in. Raw PDFs are temporarily retained in protected local fixture storage for bounded signature validation, but neither parsed/rendered nor sent to models/providers. Videos, non-PDF documents, voice captions and real provider processing are not supported in this fixture. Raw provider references are encrypted and scope-bound, then atomically revoked on terminal status, withdrawal or takeover; existing protected media retention rules apply to local fixture bytes.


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

## Supervised Telegram transport test (explicit owner-authorized test bot only)

The separate `--telegram-test` flag uses the official [Bot API polling](https://core.telegram.org/bots/api#getupdates) for the dedicated @BookAiTestbot only. The Core, PostgreSQL/Redis, Agent SDK Model, and operator workflow remain isolated fixtures. This is not actual booking fulfillment, production Telegram activation, or a live LLM. Media is disabled for this test. Default smoke and interactive mock modes are unchanged. Do not use a customer bot.

In the Cloud terminal, the owner enters the BotFather token in a hidden prompt; the credential must remain outside the checkout, readable only by the current owner. Never send it through chat, Git, command-line arguments or logs.

```sh
mkdir -p -m 700 /workspace/.bookai-test
(umask 077; read -rs -p 'Bot token: ' t; printf '\n'; printf '%s' "$t" > /workspace/.bookai-test/bot-token; unset t)
export BOOKAI_TELEGRAM_TEST_TOKEN_FILE=/workspace/.bookai-test/bot-token
# Set the same disposable TEST_DATABASE_URL / TEST_REDIS_URL / DATABASE_SSL as above.
NODE_USE_ENV_PROXY=1 npm run demo:fixture -- --telegram-test
```

The harness requires the canonical fixed owner-private path, verifies the expected bot identity with getMe, and refuses to change or use an existing webhook. It prints a fresh high-entropy pairing command for the tester to send to the bot. Only that one paired direct human private chat can be persisted or receive messages. Telegram bot-wide getUpdates necessarily receives and acknowledges other pending updates while discarding their content without storing/logging it; use only a dedicated empty test bot. The code does not clear a webhook, send unsolicited messages, process attachments or access another chat. Outbound transport permits only sendMessage to the paired chat; actual token stays in the harness, and a synthetic token with the verified bot ID stays in the app. The existing durable ingress, consent notice and /consent, review, exact Core authorization and Outbox remain authoritative. No automatic provider send retry. Use fictional repair details only (e.g. iPhone 15 screen repair for pickup in 34000, name Fixture Customer and phone +900000000000); /stop withdraws consent. The session expires after 45 minutes, or Ctrl+C aborts the transport and cleans only its generated schema and queue namespace. Restart requires fresh pairing. Rotate the dedicated token after testing if appropriate and remove the private token file when no longer needed.

## Explicit Gemini synthetic conversation test

For a separately owner-authorized single private test, use the rolling Google model aliases
`gemini-flash-lite-latest` (intent routing) and `gemini-flash-latest` (bounded conversational reply selection).
See [Google model aliases](https://developers.googleblog.com/en/continuing-to-bring-you-our-latest-models-with-an-improved-gemini-2-5-flash-and-flash-lite-release/), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [unpaid data terms](https://ai.google.dev/gemini-api/terms) and the [structured output reference](https://ai.google.dev/gemini-api/docs/structured-output).
The latest aliases can change over time; startup checks current metadata, not quota entitlement. For a supervised session with an independently verified Flash transport outage, set `BOOKAI_GEMINI_DIALOGUE_MODEL=gemini-flash-lite-latest` before start to use the authorized Lite model for dialogue as well. This is an explicit session configuration, not automatic quota or key rollover.

The owner supplies the three distinct authorized Gemini keys in hidden Terminal prompts at fixed private paths outside Git:

```sh
mkdir -p -m 700 /workspace/.bookai-test
(umask 077; for i in 1 2 3; do read -rs -p "Gemini key $i: " k; printf '\n'; printf '%s' "$k" > "/workspace/.bookai-test/gemini-key-$i"; unset k; done)
NODE_USE_ENV_PROXY=1 npm run demo:fixture -- --telegram-test --gemini-test
```

Use the same loopback test DB/Redis and private Telegram token as above. The process has a fresh generated schema and a separate real-Gemini disclosure before consent. Google free-tier input and output may be reviewed or used to improve services; **only fictional nonpersonal test text is permitted**. No real customer data, addresses, phone numbers, payment information, confidential content, media, chat identifiers, provider history, tracing, or tools are authorized; detected sensitive markers and contact-field turns skip external inference. These gates are not a general-purpose PII detector. Do not use the fixture with actual customers or in a jurisdiction where the free API client is not allowed.

A single shared budget permits at most 24 generation attempts per session and 4 per rolling minute. Keys are standby credentials only for a genuine invalid authentication response; there is **no 429/quota/permission/capacity key rotation** and no billing enablement or purchase. Rate limit errors cause cooldown honoring Retry-After; temporary provider failure causes a brief cooldown, then normal later requests may recover. No repeated uncertain request. Fixed, localized fallback conversations remain available when the model is unavailable. The native Gemini Model adapter runs inside the official OpenAI Agents SDK. The conversational selector chooses a safe greeting, thanks, clarification or fallback in English, Turkish, Persian or Finglish. The approved words are rendered by the application and durably enqueued; the model cannot create bookings or generate arbitrary authoritative customer statements. Domain booking/status/repair responses remain deterministic English/Turkish and their existing extraction/confirmation constraints apply; full natural Persian/Finglish booking extraction or free-text domain dialogue is not yet delivered.

The test mode ends after 45 minutes or Ctrl+C, aborts both live transports and cleans only the generated resources. Default mock modes do not access any Gemini key or API.

## M20 local customer conversation memory

The default fixture supports domain-specific local service-concept vectors and local trigram scoring on plain PostgreSQL. Optional native exact scoring is independently tested in a disposable PostgreSQL 17 / pgvector 0.8.1 service (same pinned image as the release workflow). On an **explicitly disposable** database only, enable `vector` and `pg_trgm` as an authorized DB administrator:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

With the disposable test URL set according to this runbook:

```sh
REQUIRE_POSTGRES_TESTS=true REQUIRE_MEMORY_NATIVE=true node --test --test-name-pattern='isolates durable hybrid memory|requires a fresh delivered v4' server/tests/telegram-customer-ingress.test.js
```

The ordinary main gate exercises the plain PostgreSQL path; the extra native job verifies both extensions and the same synthetic recall scenario. Memory requires a fresh consent v4 notice. Only eligible prior source messages within the current conversation, grant/generation and 30-day/400-source cap are considered; the derived cache is removed on withdrawal, scope changes, source changes and expiry. Source/audit retention remains unchanged. Try a fictional repair topic, then ask “What did we discuss about screen?”; the deterministic recap names relevant prior service topics without using a booking tool, and never sends historical memory to Gemini. See [the memory architecture](../architecture/memory-context-comparison.md).
