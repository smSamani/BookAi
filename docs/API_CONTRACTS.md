# ATA Repair Backend Contracts

Last updated: 2026-08-03

## Ownership Boundary

Claude/frontend ownership remains under `src/`. The backend is isolated under `server/` and exposes JSON APIs under `/api/*`.

Frontend integration uses the Core API for device catalog, repair-issue taxonomy, and estimate data. The
browser retains only selected stable IDs and display state:

- Device search and selection: `GET /api/devices` (Core API authority).
- Issue list: `GET /api/repair-issues?deviceCategory=...` (Core API authority; active records only).
- Estimate: `POST /api/estimates` is the authoritative TRY pricing path; the wizard consumes its response.
- Postcode check: replace mock `checkPostcode` with `POST /api/service-areas/validate`.
- Submit: `triggerSubmit` calls `POST /api/bookings`; the server recomputes the authoritative estimate.
- Voice note: send transcript or base64 audio to `POST /api/voice/summarize`.

## Shared runtime contracts (P1-T05)

The runtime contract source is [`shared/contracts/index.js`](/shared/contracts/index.js), with the
type-only companion [`shared/contracts/index.d.ts`](/shared/contracts/index.d.ts). Zod 4.4.3 is the
single production runtime validation dependency. The Core API validates covered request inputs and its
customer-safe/staff projections before sending JSON; the browser client validates parsed success and
error responses through the same schemas in [`src/api/client.ts`](/src/api/client.ts).

The shared coverage includes health and standard error envelopes, the backend-owned device catalog, the
nine canonical repair-issue IDs with EN/TR translations, TRY estimate bounds/currency/validity metadata,
booking creation and server-generated references, customer-safe tracking and repair chat, service-area
responses, voice summaries, and explicit staff/admin projections. Public projections are allow-listed and
exclude internal customer/intake fields, pricing metadata, provider keys, and other secrets. Staff
projections add only the explicitly scoped internal fields needed by staff views.

Compatibility remains intentional: the legacy issue-label resolver remains a narrow backend adapter, and
the booking request may receive a legacy client estimate for compatibility, but the request schema strips
it and the server ignores it while recomputing the authoritative estimate. Existing response field names
remain stable; the public booking projection also normalizes legacy persisted parts-availability labels
without exposing their internal pricing fields. P1-T06 adds booking idempotency within the JSON
compatibility boundary; P2-T06 adds PostgreSQL runtime idempotency and transaction handling. P3-T01 adds
PostgreSQL-backed staff authentication, sessions, and server-side RBAC. P4-T05 adds a private,
authenticated WAHA ingress persistence boundary; queue handoff, Agent processing, and outbound delivery
remain future work.

### Standard error envelope

All current error responses use the shared version 1 envelope. `requestId` and `timestamp` are generated
by the server; `details` and `fieldErrors` are optional and must contain only sanitized, allow-listed
metadata.

```json
{
  "version": 1,
  "error": {
    "code": "bad_request",
    "category": "validation",
    "message": "The request could not be accepted.",
    "messageKey": "error.validation_failed",
    "retryable": false,
    "fieldErrors": []
  },
  "requestId": "server-generated-request-id",
  "timestamp": "2026-08-02T12:00:00.000Z"
}
```

Stack traces, filesystem paths, credentials, provider bodies, and raw customer payloads are not part of
the public envelope. The exact future code registry, localization policy, and diagnostic detail levels
remain deferred with the conceptual error contract.

### WhatsApp ingress

`POST /api/integrations/whatsapp/waha/webhook` accepts only `application/json` and requires WAHA's
`X-Webhook-Hmac` plus `X-Webhook-Hmac-Algorithm: sha512` headers. HMAC-SHA-512 is computed over the exact
raw body bytes before JSON parsing. The fixed event allow-list is `message, session.status`; `message.ack`
remains deferred. Durable success is returned only after a PostgreSQL transaction persists the inbox event.

Direct messages resolve or create an unlinked channel identity and active conversation without creating a
customer. Group messages and session-status events persist only the minimum inbox event needed for
deduplication/audit. The endpoint creates no Outbox row, Redis job, booking, Agent run, or automatic reply.
Exact duplicate event IDs return `200`; a conflicting raw-body hash returns `409`; authentication, validation,
body-size, content-type, and persistence failures use controlled `401`, `4xx`, `413`, `415`, and `503`
responses. JSON persistence mode rejects this route. The route is private and is not a browser authentication
boundary.

### Telegram admin webhook

`POST /api/integrations/telegram/admin/webhook` is the Phase 4 administration-channel skeleton. It accepts
only `application/json` and requires the exact `X-Telegram-Bot-Api-Secret-Token` header. Header comparison
is constant-time-safe and conflicting duplicate headers are rejected. The route uses the configured body
limit and a bounded single-process rate limit; Telegram Webhook authentication is not provided by staff
cookies, service bearer tokens, or CORS.

Only `message` updates with bounded text are normalized. The normalized User and Chat IDs are canonical
decimal strings and both must be present in their respective exact allow-lists. Usernames and display names
are not authority. Unsupported updates, bot-authored messages, and unauthorized User/Chat combinations are
acknowledged as safely ignored without creating a customer, booking, inbox record, Outbox row, Redis job,
escalation ticket, Agent run, or WhatsApp message. Approved duplicate `update_id` values are acknowledged
once per process through a bounded non-durable cache.

Webhook health and the fixed approved-Chat connectivity test are explicit adapter/operational-command
operations, not public HTTP send endpoints. The route never sends an automatic reply or executes a staff
command. Phase 7 Telegram escalation and reply correlation remain unimplemented.

## Runtime

```bash
npm run server
```

Default URL: `http://127.0.0.1:8787`

Environment:

- `PORT`: backend port, default `8787`
- `HOST`: bind host, default `127.0.0.1`
- `ALLOWED_ORIGINS`: comma-separated exact browser origins; production-like environments must set this explicitly
- `PUBLIC_APP_ORIGIN`: optional explicit public UI origin which must be included in `ALLOWED_ORIGINS`
- `STAFF_APP_ORIGIN`: optional explicit staff UI origin which must be included in `ALLOWED_ORIGINS`
- `CORS_ORIGIN`: legacy local/test alias for `ALLOWED_ORIGINS`; wildcard values are never accepted in production-like mode
- `TRUSTED_PROXY_HOPS`: fixed trusted reverse-proxy hop count, default `0`; forwarding headers are ignored when unset
- `REQUIRE_HTTPS`: defaults to `false` for local development and is required to be `true` in production-like mode
- `ENABLE_HSTS`: opt-in only after production TLS termination is verified
- `CORS_PREFLIGHT_MAX_AGE_SECONDS`: bounded preflight cache duration, default `600`
- `RATE_LIMIT_MODE`: `enforce` by default; critical limits cannot be disabled in production-like mode
- `RATE_LIMIT_MAX_KEYS`: maximum in-process limiter keys, default `10000`
- `REQUEST_BODY_LIMIT_BYTES`: general JSON body limit, default `1048576`; endpoint category limits are documented below
- `WHATSAPP_INGRESS_ENABLED`: private WAHA webhook ingress switch, disabled by default and supported only by the PostgreSQL runtime
- `WHATSAPP_HOOK_HMAC_KEY`: process-injected SHA-512 webhook secret, required when WhatsApp ingress is enabled and never returned
- `WHATSAPP_WEBHOOK_MAX_BODY_BYTES`: bounded raw WhatsApp webhook body limit, default `262144`
- `RATE_LIMIT_WHATSAPP_WEBHOOK_MAX` / `RATE_LIMIT_WHATSAPP_WEBHOOK_WINDOW_MS`: single-process WhatsApp webhook rate-limit override
- `TELEGRAM_ADMIN_BOT_ENABLED`: disabled-by-default Telegram administration skeleton switch
- `TELEGRAM_ADMIN_BOT_TOKEN`: process-injected Telegram Bot API token; never returned or logged
- `TELEGRAM_WEBHOOK_SECRET_TOKEN`: process-injected Telegram secret header value; never returned or logged
- `TELEGRAM_WEBHOOK_PUBLIC_URL`: explicit expected HTTPS Webhook URL; registration is an operator command
- `TELEGRAM_ALLOWED_USER_IDS` / `TELEGRAM_ALLOWED_CHAT_IDS`: comma-separated exact decimal-string allow-lists
- `TELEGRAM_TEST_CHAT_ID`: fixed test target that must also be in `TELEGRAM_ALLOWED_CHAT_IDS`
- `TELEGRAM_REQUEST_TIMEOUT_MS`: bounded Telegram provider request timeout
- `TELEGRAM_WEBHOOK_BODY_LIMIT_BYTES`: bounded Telegram Webhook request body limit
- `TELEGRAM_WEBHOOK_RATE_LIMIT_WINDOW_MS` / `TELEGRAM_WEBHOOK_RATE_LIMIT_MAX`: bounded Webhook rate limit
- `PERSISTENCE_DRIVER`: explicit `postgres` or `json`; development defaults to `json` only when omitted,
  while production-like environments require `postgres`
- `DATABASE_URL`: required when `PERSISTENCE_DRIVER=postgres` outside the isolated test path
- `TEST_DATABASE_URL`: required for PostgreSQL runtime tests; it must pass the centralized test-target guard
- `STAFF_SESSION_TTL_HOURS`: absolute staff-session lifetime, default `8`
- `STAFF_SESSION_IDLE_MINUTES`: staff inactivity timeout, default `30`
- `STAFF_MAX_FAILED_LOGINS`: failed-login threshold before temporary lock, default `5`
- `STAFF_LOCKOUT_MINUTES`: temporary lock duration, default `15`
- `SERVICE_IDENTITY_CONFIRM`: production-like CLI confirmation value `I_UNDERSTAND` (required only for
  service identity provisioning commands)
- `SERVICE_IDENTITY_ACTOR_ID`: optional staff UUID used to attribute controlled CLI changes; production-like
  CLI use may instead pass `--actor-id`
- `OPENAI_API_KEY`: optional, enables audio transcription when only `audioBase64` is sent
- `OPENAI_TRANSCRIBE_MODEL`: optional, default `gpt-4o-mini-transcribe`

Provider secret values are injected through the server process environment or deployment platform. The
admin settings endpoints never return provider values or previews and reject plaintext provider-key
writes. They may return only `geminiKeyConfigured`/`openaiKeyConfigured`, safe
`geminiSecretReference`/`openaiSecretReference` values, and `keySource`/`secretSource` metadata
(`environment`, `reference`, `missing`, or `legacy-json`). Reading this metadata requires `settings.read`;
changing provider/model or safe reference configuration requires `settings.update`. A reference is not
resolved by the settings repository. Service identity credentials are separate from admin settings and are
never returned through these endpoints. Public catalog, booking, tracking, health, and customer-chat
responses contain no secret configuration.

### HTTP transport and abuse controls

Browser clients must use an origin listed in `ALLOWED_ORIGINS`. Origins are matched exactly after scheme,
hostname, and default-port normalization; arbitrary reflection, suffix matching, paths, credentials, and
wildcards are rejected. Public requests do not need browser credentials. Staff/admin/technician requests
may use the server session cookie only from an approved credentialed origin. The frontend sends cookies only
for those staff paths. Service clients use `Authorization: Bearer` and remain independent of browser cookie
credentials.

`OPTIONS` preflight validates the requested origin, method, and headers before returning a bounded response;
it never executes a business route. Supported request headers are `Content-Type`, `Authorization`,
`Idempotency-Key`, `X-Request-ID`, and `X-CSRF-Token`. `Vary: Origin` is present when a response varies by
origin. Origin-less public safe requests and service bearer requests remain supported; production-like staff
login and cookie-authenticated staff mutations require an approved browser origin.

Production-like requests require HTTPS. The application recognizes `X-Forwarded-Proto` only when a fixed
`TRUSTED_PROXY_HOPS` policy is configured; it does not accept arbitrary forwarding headers or expose proxy
topology. HSTS is emitted only for an explicitly enabled, trusted HTTPS deployment. No business API
contract is changed by transport enforcement.

All responses receive centralized content-type, `nosniff`, framing, referrer, permissions, and CSP headers.
Sensitive staff/admin/service-identity responses and errors are `no-store`. Production CSP is grounded in
the current frontend and has no wildcard or `unsafe-eval`; the current inline-style requirement is
documented in [`server/security/HTTP_SECURITY.md`](../server/security/HTTP_SECURITY.md).

Oversized bodies return `413 request_body_too_large`; request/header limits are bounded by endpoint
category. The default categories are general JSON (1 MiB), login (32 KiB), booking (256 KiB), estimate and
service-area (64 KiB), Repair Chat (64 KiB), staff/admin settings (128 KiB), voice summary (15 MiB), and
the private WhatsApp webhook (256 KiB). The implementation also bounds Origin, Authorization, Cookie,
Host, forwarding, request-ID, idempotency, and WhatsApp HMAC headers.

Abuse protection is category-specific and single-process: staff login, service-auth failures, staff
administration, service identity calls, booking creation, estimates, Repair Chat writes, voice/provider
operations, and WhatsApp webhook ingress have independent bounded windows. Health/readiness routes remain
operationally usable. A
rejected request returns HTTP `429`, the standard error envelope with `rate_limit_exceeded`, and a bounded
`Retry-After` header. Rate-limit keys are hashed and contain no raw credentials or customer PII. Redis,
distributed counters, and WAF/CDN enforcement are not part of the current implementation.

Unsupported methods return a standard `405 method_not_allowed` response with a safe `Allow` header; `TRACE`
is not accepted. Existing `401`, `403`, `404`, `409`, `413`, `426`, `429`, and `503` business/error
semantics remain otherwise unchanged.

## Architecture

```mermaid
flowchart LR
  UI["React UI (Claude-owned src/)"] --> API["server/app.js HTTP API"]
  API --> Catalog["catalogService + device catalog"]
  API --> Areas["serviceAreaService"]
  API --> Estimates["estimateService"]
  API --> Voice["voiceService"]
  API --> Runtime["explicit runtime composition"]
  Runtime --> Repos["repository bundle"]
  Repos --> DB["Postgres repositories + migrations"]
  Repos -. explicit dev/test .-> JSON["JSON compatibility adapters"]
```

The runtime repository bundle is selected explicitly at startup. PostgreSQL mode covers bookings, tracking,
staff views, status/history, website Repair Chat, admin settings, and booking idempotency; JSON mode is an
explicit development/test/rollback compatibility path. PostgreSQL readiness verifies connectivity and
applied migration checksums/status without auto-running migrations or falling back to JSON. The intended
database schema is maintained by the migrations in [server/db/migrations](../server/db/migrations), while [server/db/schema.sql](../server/db/schema.sql) remains a legacy schema reference.

## Device Catalog

The catalog is in [server/data/catalog.js](../server/data/catalog.js).

Coverage:

- Current website smartphone, tablet, and smartwatch selections are represented by backend-owned records.
- iPhone, Galaxy, Pixel, OnePlus, Xiaomi, Huawei, Oppo, Tecno, Infinix, and additional website brands are
  represented with stable backend identifiers.
- `Other` is a custom-device selection, not a known catalog brand. Its model text is bounded and remains
  untrusted customer input.

Each device has:

```ts
type Device = {
  id: string;
  brand: string;
  model: string;
  category: "smartphone" | "tablet" | "smartwatch";
  series: string;
  releaseYear: number;
  turkeyMarketStatus: "current" | "recent" | "legacy-supported" | "uncatalogued";
  aliases: string[];
  repairTier: "budget" | "standard" | "upper-mid" | "premium" | "foldable";
  partsProfile: "stocked" | "limited" | "special-order";
  active: boolean;
  custom: boolean;
};
```

Catalog source orientation:

- Apple Turkey iPhone compare/buy pages list current and historic iPhone models.
- Samsung Turkey smartphone pages list current Galaxy S/A/Z product families.
- Xiaomi Turkey product pages and Redmi pages list Turkey-facing Redmi/Xiaomi devices.
- OPPO Turkey smartphone list exposes Find, Reno, and A series devices.
- Huawei Turkey shop pages expose nova/Pura/P/Mate devices.
- Tecno and Infinix Turkey-facing product families are modeled for operational repair intake, with `current/recent` tags for refresh.

## Endpoints

### Health

`GET /api/health`

Response:

```json
{
  "ok": true,
  "service": "ata-repair-backend",
  "time": "2026-07-13T10:00:00.000Z"
}
```

`GET /api/health/live` is a process liveness check and does not query persistence. `GET /api/health/ready`
(also available as `/api/health/readiness` and `/api/ready`) verifies runtime persistence readiness and
returns `503` when PostgreSQL is unavailable or its migration history is incomplete. The readiness payload
reports only sanitized driver/status fields plus a safe Telegram enabled/health summary; it does not expose
connection URLs, SQL errors, Bot tokens, Webhook secrets, Telegram IDs, or customer data. Telegram health
does not make Core API, WhatsApp, or Outbox readiness fail.

### Search Devices

`GET /api/devices?query=iphone%2015&brand=Apple&category=smartphone&status=current&limit=20&offset=0`

All query parameters are optional. Use `category=all` to retrieve the complete website catalog. The
default category remains `smartphone` for compatibility with existing consumers.

Response:

```json
{
  "metadata": {
    "version": "2026-08-02",
    "market": "TR",
    "categories": ["smartphone", "smartwatch", "tablet"],
    "brands": ["Apple", "Asus", "Fitbit", "Garmin", "Google", "Huawei", "Infinix", "Lenovo", "Motorola", "Nothing", "OnePlus", "Oppo", "Realme", "Samsung", "Sony", "Tecno", "Xiaomi"],
    "customDevice": {
      "supported": true,
      "selectionLabel": "Other / unlisted device",
      "brandValue": "Other",
      "requiresModelText": true,
      "maxModelLength": 120,
      "persistedCatalogEntries": 0
    }
  },
  "total": 2,
  "limit": 20,
  "offset": 0,
  "items": []
}
```

### Get Device

`GET /api/devices/:deviceId`

Response:

```json
{
  "item": {
    "id": "apple-iphone-15",
    "brand": "Apple",
    "model": "iPhone 15",
    "category": "smartphone",
    "active": true,
    "custom": false
  }
}
```

Unknown identifiers return `404 device_not_found`. A submitted `deviceId` must resolve to an active
backend catalog record and its optional brand/model/category labels must agree with that record. A
customer may omit `deviceId` for an explicitly custom or unsupported device; the backend then creates a
per-request `custom: true`, `turkeyMarketStatus: "uncatalogued"` record without treating it as reusable
catalog data.

### Repair Issues

`GET /api/repair-issues?deviceCategory=smartphone`

`deviceCategory` is optional and accepts `smartphone`, `tablet`, or `smartwatch`. The endpoint returns
active, customer-safe records in backend-defined display order. It does not expose base prices, pricing
formulas, admin overrides, or storage metadata.

Response:

```json
{
  "items": [
    {
      "id": "screen",
      "label": "Screen Replacement",
      "name": "Screen Replacement",
      "description": "Cracked glass, display lines, touch failure, or black screen.",
      "translations": {
        "en": {
          "name": "Screen Replacement",
          "description": "Cracked glass, display lines, touch failure, or black screen."
        },
        "tr": {
          "name": "Ekran değişimi",
          "description": "Kırık cam, görüntü sorunu, dokunmatik problemi veya siyah ekran."
        }
      },
      "active": true,
      "applicableCategories": ["smartphone", "tablet", "smartwatch"],
      "custom": false,
      "displayOrder": 10,
      "iconName": "Smartphone"
    }
  ]
}
```

`id` is the backend-owned stable identifier and is separate from `label`/`name`. `translations` currently
covers the product's English and Turkish UI. Inactive records are retained in backend configuration for
legacy readability but are excluded from this new-selection response. The existing `diagnostics` ID is the
canonical replacement for the legacy `other` label; exact legacy labels may be resolved by a narrow server
compatibility adapter, but client labels are never trusted as canonical data.

For booking intake, `description` is optional bounded customer context (at most 1000 characters). It is
stored separately from the canonical issue summaries, is treated as untrusted text, and does not insert a
new taxonomy record or create a precise price for an unlisted problem.

### Estimate

`POST /api/estimates`

Request:

```json
{
  "deviceId": "apple-iphone-15",
  "issueIds": ["screen"],
  "serviceMethod": "pickup"
}
```

Response:

```json
{
  "device": {},
  "estimate": {
    "currency": "TRY",
    "minPrice": 2505,
    "maxPrice": 3044,
    "estimatedMinutes": 75,
    "partsAvailability": "in_stock",
    "issues": [
      {
        "id": "screen",
        "name": "Screen Replacement",
        "description": "Cracked glass, display lines, touch failure, or black screen."
      }
    ],
    "warnings": [],
    "assumptions": [
      "Based on the selected pickup service method.",
      "Selected repairs: Screen Replacement.",
      "Final pricing is confirmed after physical inspection.",
      "Parts availability reflects the current stocked profile."
    ],
    "version": "pricing-v1-<deterministic-hash>",
    "validUntil": "2026-08-02T13:45:00.000Z",
    "manualAssessmentRequired": false
  }
}
```

`minPrice` and `maxPrice` are numeric TRY values. `version` changes when the relevant pricing rules or
configured issue/override inputs change; `validUntil` is a bounded estimate-validity timestamp, not a
final quote. Unknown issue IDs, missing devices, mismatched catalog labels, and unsupported service
methods receive a controlled `400` response. An unlisted device returns `manualAssessmentRequired: true`
with zero price bounds unless complete device-specific overrides exist.

### Service Area Validation

`POST /api/service-areas/validate`

Turkey postcodes are 5 digits. Pickup and technician visits are currently hub-limited; postal repair is nationwide.

Request:

```json
{
  "postcode": "34000",
  "serviceMethod": "technician"
}
```

Response:

```json
{
  "postcode": "34000",
  "validFormat": true,
  "serviceAvailable": true,
  "serviceMethod": "technician",
  "provinceCode": "34",
  "province": "Istanbul",
  "hubCode": "IST-EU",
  "supportedMethods": ["pickup", "technician", "dropoff", "post"],
  "reason": "Service is available for this postcode and method."
}
```

### Voice To Summary

`POST /api/voice/summarize`

Request with known transcript:

```json
{
  "transcript": "Telefonun ekranı kırık. Pil çok hızlı bitiyor.",
  "language": "tr"
}
```

Request with audio:

```json
{
  "audioBase64": "AAAA...",
  "mimeType": "audio/webm",
  "language": "tr"
}
```

Audio transcription requires `OPENAI_API_KEY`. Without a transcript or API key, the endpoint returns `202` with `status: "needs_transcript"`.

Response:

```json
{
  "status": "summarized",
  "source": "provided_transcript",
  "transcript": "Telefonun ekranı kırık. Pil çok hızlı bitiyor.",
  "summary": "Telefonun ekranı kırık. Pil çok hızlı bitiyor.",
  "detectedIssues": [
    { "id": "screen", "name": "Screen Replacement" },
    { "id": "battery", "name": "Battery Replacement" }
  ],
  "confidence": 0.76,
  "warnings": []
}
```

### Create Booking

`POST /api/bookings`

Request:

```json
{
  "customer": {
    "name": "Ada Lovelace",
    "phone": "+90 555 010 2030",
    "email": "ada@example.com"
  },
  "deviceId": "apple-iphone-15",
  "issueIds": ["screen", "battery"],
  "serviceMethod": "pickup",
  "postcode": "34000",
  "appointment": {
    "date": "2026-07-15",
    "slot": "Afternoon (12:00 - 16:00)"
  },
  "description": "Screen is cracked and battery drains quickly.",
  "voiceSummary": null,
  "photoIds": []
}
```

Response:

```json
{
  "booking": {
    "id": "uuid",
    "reference": "ATA-20260713-ABC123",
    "status": "submitted",
    "statusHistory": [],
    "device": {},
    "issues": [],
    "serviceMethod": "pickup",
    "serviceArea": {},
    "appointment": {},
    "estimate": {},
    "createdAt": "2026-07-13T10:00:00.000Z",
    "updatedAt": "2026-07-13T10:00:00.000Z"
  },
  "nextActions": [
    "Customer confirmation message",
    "Technician assignment when slot is confirmed"
  ]
}
```

#### Idempotency

Booking creation requires the standard `Idempotency-Key` request header. The value is trimmed, limited to
128 characters, must start with an alphanumeric character, and may contain only opaque letters, numbers,
`.`, `_`, `~`, or `-` characters. Reserved prototype names such as `constructor` and `prototype` are
rejected. The frontend generates the value with browser secure randomness and does not derive it from
customer data, place it in a URL, or display it to the customer.

The server validates the booking request first, resolves canonical device and repair-issue values, and
computes a private SHA-256 fingerprint from the normalized customer contact, device representation,
canonical issue IDs, bounded intake text, voice/photo intake identifiers, service method, postcode, and
appointment selection. The key, server-generated booking identifiers, timestamps, request ID, estimate,
retry count, UI state, and field ordering are excluded from the fingerprint. The raw fingerprint is never
returned in the API.

For a new key, the server reserves an idempotency record before recomputing the authoritative estimate and
persisting the booking. A completed retry with the same key and fingerprint returns the original booking
response and includes `Idempotency-Replayed: true`; it does not create another booking. Reusing a key for a
materially different request returns `409` with `idempotency_key_conflict`. A request that encounters an
existing active reservation returns `409` with `idempotency_request_in_progress` and `retryable: true`.
Invalid or missing headers return `400` with `invalid_idempotency_key` or `missing_idempotency_key`.

The browser keeps the same key for retries of an unchanged confirmed draft, clears it after validated
success, and generates a new key after a material draft change. An uncertain timeout or server failure is
shown as an unconfirmed outcome and retrying uses the same key, allowing the server to replay the original
result when it completed.

When `PERSISTENCE_DRIVER=json` is explicitly selected, the compatibility runtime stores idempotency
records through the ignored `server/storage/booking-idempotency.json` path, uses atomic file replacement
and same-process per-key serialization, and does not claim distributed locking or exactly-once behavior.
When `PERSISTENCE_DRIVER=postgres` is selected, the composition root uses PostgreSQL repositories and
transactional booking/idempotency writes. P2-T06 verifies this runtime path in isolated schemas; no
dual write or automatic fallback exists. Production data import and production deployment remain
operator-controlled.

### Public Repair Status

`GET /api/bookings/:idOrReference/status`

Response:

```json
{
  "id": "uuid",
  "reference": "ATA-20260713-ABC123",
  "status": "diagnosing",
  "statusHistory": [
    {
      "status": "submitted",
      "note": "Booking received.",
      "at": "2026-07-13T10:00:00.000Z",
      "actor": "system"
    }
  ],
  "updatedAt": "2026-07-13T10:15:00.000Z"
}
```

### Technician Dashboard List

`GET /api/technician/bookings?status=submitted&hubCode=IST-EU&date=2026-07-15`

Response:

```json
{
  "total": 1,
  "items": [
    {
      "id": "uuid",
      "reference": "ATA-20260713-ABC123",
      "status": "submitted",
      "customer": {
        "name": "Ada Lovelace",
        "phone": "+90 555 010 2030",
        "email": "ada@example.com"
      },
      "device": {},
      "issues": [],
      "serviceArea": {},
      "intake": {}
    }
  ]
}
```

### Technician Dashboard Detail

`GET /api/technician/bookings/:idOrReference`

Response:

```json
{
  "booking": {
    "id": "uuid",
    "reference": "ATA-20260713-ABC123",
    "customer": {},
    "device": {},
    "issues": [],
    "intake": {},
    "statusHistory": []
  }
}
```

### Technician Status Update

`PATCH /api/technician/bookings/:idOrReference/status`

Allowed statuses:

`submitted`, `confirmed`, `assigned`, `collected`, `diagnosing`, `awaiting_parts`, `repairing`, `quality_check`, `ready`, `out_for_delivery`, `completed`, `cancelled`

Request:

```json
{
  "status": "diagnosing",
  "note": "Device received at bench.",
  "actor": "tech-1"
}
```

Response:

```json
{
  "booking": {
    "id": "uuid",
    "reference": "ATA-20260713-ABC123",
    "status": "diagnosing",
    "statusHistory": []
  }
}
```

---

## Integration Update — 2026-07-13 (frontend wired)

The frontend under `src/` is now connected to this backend. Key changes:

### Voice → Gemini (multimodal)
`POST /api/voice/summarize` now uses **Google Gemini** (`gemini-flash-lite-latest`)
instead of OpenAI. It accepts an audio note directly (Gemini understands audio —
no separate STT step) and returns a concise, technician-ready English description
plus detected issue ids.

Request: `{ "audioBase64": string, "mimeType": "audio/webm", "language"?: string }`
(a plain `{ "transcript": string }` still works and is handled locally/offline).

Response: `{ status, source, transcript, summary, detectedIssues[], confidence, warnings[] }`

Config (in gitignored `server/.env`, see `server/.env.example`):
- `GEMINI_API_KEY` — required for the audio path.
- `GEMINI_MODEL` — default `gemini-flash-lite-latest`.

Frontend: the Step 1 "Describe by voice" recorder captures mic audio
(`MediaRecorder`, `audio/webm`), POSTs it here, and writes `summary` into the
description textarea (and auto-selects `detectedIssues`).

### New endpoints
- `GET  /api/admin/overview` — metrics + status breakdown + recent bookings. (staff)
- `PATCH /api/technician/bookings/:idOrRef/assign` — `{ technician, actor?, note? }`. (staff)

### Behavioural changes for real intake
- `POST /api/bookings` accepts **ad-hoc devices** (brand+model outside the curated
  catalog) so storefront submissions are never rejected, and no longer hard-blocks
  on service-area coverage — out-of-area requests still enter the queue so an admin
  can **approve** (`status: confirmed`) or **reject** (`status: cancelled`).
- `POST /api/bookings` recomputes the estimate server-side from the validated device, issue IDs, service
  method, and current pricing settings. A client `estimate`, if supplied by an older client, is ignored and
  is not persisted.
- Request bodies are capped at 15 MB (`413 payload_too_large`).

### Staff authentication and RBAC

Staff authentication is PostgreSQL-only. JSON compatibility mode returns
`503 staff_authentication_unavailable` for staff authentication and protected staff routes; it never
stores staff credentials or bypasses route protection. The browser uses a server-issued opaque cookie
named `ifixnow_staff_session` with `HttpOnly`, `SameSite=Lax`, an explicit lifetime, and `Secure` in
production-like environments. The raw token is never returned in a response body or stored in browser
storage.

Authentication endpoints:

- `POST /api/staff/auth/login` — `{ email, password }`; generic invalid-credential response, session cookie
  on success, and a safe staff principal with roles and permissions.
- `POST /api/staff/auth/logout` — revokes the current session and expires the cookie.
- `GET /api/staff/auth/me` — returns the current safe principal and session expiry.
- `POST /api/staff/auth/logout-all` — revokes the current user's other sessions when permitted.

Administrative endpoints require the corresponding server-side permission:

- `GET /api/staff/users`, `POST /api/staff/users`, `GET/PATCH /api/staff/users/:id`
- `POST /api/staff/users/:id/roles`, `DELETE /api/staff/users/:id/roles/:roleId`
- `POST /api/staff/users/:id/disable`, `/enable`, and `/revoke-sessions`
- `GET /api/staff/roles`

Stable role IDs are `admin`, `technician`, `support`, `ai_operations_viewer`, and
`ai_operations_operator`. Role IDs map centrally to action permissions; frontend visibility is only a
convenience and never an authority boundary. Unauthenticated staff calls return `401`; authenticated
users without the required permission return `403`. Staff status, assignment, and settings writes derive
the actor from the authenticated principal, ignoring client actor fields. The final active admin cannot be
disabled or lose the admin role.

### Scoped service identities

P3-T02 adds PostgreSQL-backed machine identities separate from human staff users. Management is staff-only
and permission-checked through these routes:

- `GET/POST /api/staff/service-identities`
- `GET/PATCH /api/staff/service-identities/:id`
- `POST /api/staff/service-identities/:id/disable` and `/enable`
- `POST /api/staff/service-identities/:id/scopes`, `DELETE .../scopes/:scopeId`
- `POST /api/staff/service-identities/:id/credentials` (returns a plaintext token once)
- `POST .../credentials/:credentialId/rotate` (returns the replacement token once and immediately
  revokes the old credential)
- `POST .../credentials/:credentialId/revoke`

Future internal service routes must use one `Authorization: Bearer ifix_agent_<opaque-token>` header and
the server-side `requireServiceScope`/`requireAnyServiceScope` middleware. Credentials are SHA-256 hashed
in PostgreSQL, expire, can be revoked, and are invalidated when their identity is disabled. Normal
identity/credential projections contain only safe metadata; they never contain the token or token hash.
The initial scope registry is `catalog.read`, `repair_issue.read`, `estimate.create`, `booking.create`,
`booking.read`, `booking.status.read`, `repair_chat.read`, and `repair_chat.write`. No current public route
is converted to service authentication and no Agent endpoint exists yet. JSON mode returns
`503 service_authentication_unavailable` and has no service-token store.

### Governed knowledge administration (P5-T01A)

The PostgreSQL runtime exposes staff-only knowledge lifecycle routes under `/api/staff/knowledge`:

- `GET /api/staff/knowledge` — list internal entries and their version summaries (`knowledge.read_internal`).
- `POST /api/staff/knowledge` — create a stable key/locale entry with its first draft
  (`knowledge.create`).
- `GET /api/staff/knowledge/:entryId` and `GET .../:entryId/history` — read an entry or version history
  (`knowledge.read_internal` / `knowledge.read_history`).
- `POST .../:entryId/versions` and `PATCH .../:entryId/versions/:versionId` — create or edit draft
  versions (`knowledge.edit_draft`).
- `POST .../:entryId/versions/:versionId/submit-review` — submit a draft
  (`knowledge.submit_review`).
- `POST .../:entryId/versions/:versionId/approve`, `/reject`, `/publish`, and `/archive` — perform the
  corresponding reviewed lifecycle action (`knowledge.approve`, `knowledge.review`, `knowledge.publish`,
  or `knowledge.archive`).
- `POST .../:entryId/archive` — archive the entry while retaining its history (`knowledge.archive`).
- `GET .../:entryId/audit` — read the bounded audit ledger (`knowledge.read_history`).

Requests are strict and derive the actor from the authenticated staff session. The service validates
bounded structured-policy or explanatory-guidance JSON, creates immutable-after-review versions, and writes
audit attribution in the same PostgreSQL transaction. The internal `getApprovedGuidance` gateway is not a
public endpoint: it returns only exact-locale, currently effective, published content and never falls back
to another locale or exposes staff metadata, review notes, internal IDs, or archived/future/expired content.
The Admin UI, seeded content, and Agent integration remain implementation pending.

### Escalation queue foundation (P7-T09)

The PostgreSQL runtime exposes the read-only staff route `GET /api/staff/ai/escalations`, protected by the
existing cookie-backed staff session and the `ai_operations.read` permission. It is a bounded keyset-paged
queue projection, not a dashboard page and not a management API.

Supported query parameters are `limit` (1-100, default 25), opaque `cursor`, repeated or comma-separated
`status` and `category`, `locale` (`en`/`tr`), `createdFrom` (inclusive), `createdTo` (exclusive),
`hasAnswer`, `deliveryState` (`not_started`/`pending`/`sent`/`failed`), and `sort`
(`oldest_first`/`newest_first`). The default queue includes `pending`, `notified`, `answered`,
`delivery_pending`, and `failed`; terminal history is available only with an explicit status filter.

The response projection version is `escalation-queue-v1`. Each item contains only opaque ticket and
conversation UUIDs, category/status/locale, UTC lifecycle timestamps, notification sent/reminder metadata,
answer presence, bounded delivery state, and coarse timing metadata. It never contains question text,
answer text, phone/email/address/postcode, WhatsApp or Telegram provider identifiers, leases, raw provider
payloads, credentials, or model reasoning. The cursor is integrity-checked and bound to the normalized filters
and sort order.

The route is read-only: it cannot answer, remind, expire, reopen, reassign, deliver, or trigger human
takeover. PostgreSQL remains authoritative; Redis/BullMQ, Telegram, and WAHA are not required for queue
reads. JSON compatibility mode continues to fail closed for staff authentication. P7-T09 does not add a
React dashboard or Phase 8/9 behavior.

### Frontend wiring status
| Concern | Wired to backend | Notes |
|---|---|---|
| Booking submit | ✅ `POST /api/bookings` | Core API success is required; `Idempotency-Key` supports safe replay and visible retryable failures. |
| Repair tracking | ✅ `GET /api/bookings/:ref/status` | Real status history timeline. |
| Technician dashboard | ✅ `GET /api/technician/bookings` + advance status | |
| Admin dashboard | ✅ overview + list + approve/reject/status/assign | |
| Voice note | ✅ `POST /api/voice/summarize` (Gemini) | |
| Device catalog | ✅ `GET /api/devices` | Backend-owned website catalog; known IDs are validated and `Other` remains an explicit custom path. |
| Repair-issue taxonomy | ✅ `GET /api/repair-issues` + API-driven wizard | Core API owns stable IDs, labels, translations, active state, applicability, display order, and customer-safe metadata. |
| Estimate | ✅ `POST /api/estimates` + API-driven wizard | Core API returns TRY bounds, assumptions, version, validity, warnings, and custom-device assessment state. |

## What a real system still needs (recommended next)

1. **Production data migration and operational rollout.** Use the P2-T04 importer and the P2-T06 runtime
   runbook to validate a production-like source, preserve customer-visible references, execute backup and
   recovery procedures, and switch the deployed environment to PostgreSQL. The JSON compatibility mode
   remains single-process and is not exactly-once.
2. **Production database operations** — provision PostgreSQL, apply and verify versioned migrations, run
   the guarded import, and complete the operational cutover. Do not treat `server/db/schema.sql` as the
   migration runner; use the versioned migrations in `server/db/migrations`.
3. **Customer notifications** — SMS/email on submit, approval, and status changes.
4. **Photo uploads** — `intake.photoIds` is a placeholder; add an upload endpoint +
   object storage.
5. **Payments/deposits** — take a deposit on approval.
6. **Remaining hardening and operations** — provision and verify the production reverse proxy/TLS edge,
   add distributed rate limiting, server-side validation of phone/email, and audit logging. The application
   already enforces exact-origin CORS, bounded request limits, security headers, and single-process limits;
   those controls do not claim multi-instance or edge protection.
