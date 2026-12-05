# Secret handling

P3-T03 makes environment or deployment-platform injection the only runtime source for provider secret
values. This repository does not contain production values, contact providers, or integrate a
secret-manager SDK. **Implemented** means the application boundary and local tooling are in place;
production transfer and any external rotation remain operator work.

## Classification

- **Private provider secret:** `GEMINI_API_KEY` and `OPENAI_API_KEY`. They are optional, feature-specific
  voice/model capabilities. A missing value disables that capability and does not by itself make the
  PostgreSQL application unready.
- **Database secret:** `DATABASE_URL`, `TEST_DATABASE_URL`, and `IMPORT_DATABASE_URL`. They are separate
  purpose-specific connection inputs. Full values are never returned by health, errors, reports, or logs.
- **Staff bootstrap input:** `STAFF_BOOTSTRAP_PASSWORD` is a one-time CLI input and is never stored in
  JSON, arguments, logs, or documentation.
- **Service credential:** an application-issued `ifix_agent_` token. PostgreSQL stores only its hash;
  the plaintext is shown once and must be injected into the consuming service environment.
- **Messaging identity encryption key:** `MESSAGING_IDENTITY_ENCRYPTION_KEY` is an application-injected
  canonical base64 encoding of exactly 32 bytes used by authenticated AES-256-GCM protection for direct
  WhatsApp delivery targets. `MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION` is only a bounded non-secret
  envelope label. The key is distinct from the WhatsApp webhook HMAC key and is never persisted in
  PostgreSQL, settings, logs, reports, or OKF.
- **Safe secret reference:** a bounded identifier such as `GEMINI_API_KEY` or
  `prod/ifixnow/gemini-api-key`. It identifies where a value should be injected; it is not the value and
  is never resolved by the settings repository.
- **Browser-public configuration:** `VITE_GOOGLE_MAPS_API_KEY` is intended for browser delivery and must
  be restricted by origin, API scope, and provider policy. It is not a server provider secret.

## Injection boundary

The composition root creates a private secret provider from the process environment. Provider services
receive a resolved value through runtime settings and do not query JSON or PostgreSQL admin settings for
credentials. The secret provider exposes only safe metadata through normal diagnostics. Production-like
configuration rejects explicit placeholder values and oversized values; required-secret callers fail
closed when an input is missing. Current provider keys are feature-specific, so absence produces a
controlled unavailable voice state instead of blocking unrelated booking and tracking traffic.

When authenticated WhatsApp ingress is enabled, the composition root requires the messaging identity
encryption key and fails closed if it is missing or malformed. The key is kept non-enumerable in runtime
configuration and is passed only to the recipient-target protector. Protected recipient ciphertext remains
personal data; it is not a secret reference and does not make customer linking or delivery operational.

Do not add provider values to `admin-settings.json`, PostgreSQL `admin_settings.value_json`, browser
source, `VITE_*` variables, localStorage, reports, or OKF. New persistent features must use a safe
reference or an environment/platform input rather than a new plaintext file store.

## Settings API

Staff settings can update provider/model selection and safe reference names only. Responses expose
configured state, `environment`/`reference`/`missing`/`legacy-json` source metadata, and a reference name
where safe. They never expose a value, prefix, length, hash, or preview. `settings.read` is required to
read metadata and `settings.update` is required to change settings; the existing P3-T01 RBAC boundary
remains authoritative. Service credentials are not admin settings.

Legacy JSON plaintext is treated as blocked migration evidence. It is not used for provider calls, and a
settings write refuses to overwrite a file that still contains a non-empty legacy provider value. This
preserves the only local copy for a manual operator migration rather than silently deleting it.

## Local development and tests

Copy the variable names from `server/.env.example` into an ignored `server/.env`, or inject them in the
process environment. Never commit `.env`, a production environment file, a secret backup, or an audit
report. Tests use fictional values through injected objects or test doubles; they do not contact Gemini,
OpenAI, databases outside the explicit safe test target, or any deployment platform.

Useful local checks:

```bash
npm run secrets:audit
npm run secrets:migrate:plan
npm run test:secrets
```

The audit command scans only approved repository/configuration roots, reports categories and paths
without values, and returns non-zero for blocking findings. Ignored local environment and prototype JSON
findings are visible but non-blocking by default; `--strict` treats them as blocking. The migration-plan
command is read-only and never exports, writes, deletes, or confirms a secret transfer.

## Manual production migration

For each legacy plaintext finding, an operator must:

1. Obtain the current value through an approved secure channel.
2. Inject it into the consuming deployment environment under the documented variable name.
3. Verify the feature through a controlled non-secret health or test path.
4. Remove the legacy JSON/database value, or replace it with a safe reference, using a reviewed backup and
   recovery procedure.
5. Rotate the provider credential separately when exposure is suspected.

Codex does not perform those steps, create `.env` files, export values, contact providers, or claim that
production transfer is complete. PostgreSQL remains authoritative for business settings after cutover;
secret references remain metadata only.

## Redaction and incident handling

`server/security/redaction.js` recursively redacts sensitive fields, authorization headers, URL
credentials, provider-key-shaped strings, and private-key blocks. Public error envelopes and voice
warnings use the redacted boundary. Import reports and secret-audit output contain no raw secret values.

If a committed credential is found, stop distribution, preserve only the minimum evidence needed for the
incident owner, revoke/rotate it through the provider's approved process, remove it in a reviewed change,
and audit history separately. This task does not rotate external credentials. A configured ignored local
value is reported as an operational follow-up and is never printed or rewritten automatically.

## Service identity transfer

P3-T02 service tokens are separate application credentials. Creation or rotation displays the plaintext
once to the operator; the operator places it in the consuming Agent environment and then treats it as
non-recoverable. PostgreSQL stores only a hash and safe prefix. Rotation requires updating the consumer
environment and following the existing revocation policy. Service tokens must never be copied into admin
settings, source, reports, or documentation.

## Deferred operational work

Exact deployment-platform secret binding, environment promotion, external rotation ownership, provider
availability checks, and production incident runbooks remain deployment/operations decisions. P3-T04
HTTP transport hardening consumes only safe secret metadata and does not change the secret injection
boundary.

## Telegram administration channel

P4-T07 adds a separate process-environment secret boundary for the disabled-by-default Telegram admin
skeleton. `TELEGRAM_ADMIN_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET_TOKEN` are required only when
`TELEGRAM_ADMIN_BOT_ENABLED=true`; they are held in non-enumerable runtime configuration and are never
stored in JSON settings, PostgreSQL, source, logs, errors, or command output. Exact Telegram User/Chat
allow-list values and the fixed test Chat are also excluded from routine configuration projections.

The official Telegram API URL contains the bot token in its path, so the native client never logs or
attaches that URL to an error cause. The Webhook secret header is bounded and compared in a constant-time-safe
path. Tests use fictional values and a transport fixture only; no real Telegram credential or message is
contacted by the repository test suite. A real connectivity test requires explicit platform-injected
credentials and an approved Chat and must contain no customer data.

BookAi customer Telegram uses separate non-enumerable TELEGRAM_CUSTOMER_BOT_TOKEN and TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN; never copy operator credentials into the customer config. The standalone customer adapter requires an explicitly injected transport. Both values are included in source secret auditing and removed from release command environments.
