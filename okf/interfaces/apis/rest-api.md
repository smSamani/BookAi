---
type: API Reference
title: REST API — /api/*
description: Summary of the backend's JSON API endpoints, auth, and where the canonical contract lives.
resource: ../../../server/app.js
tags: [interfaces, api, rest]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: api-contracts
    resource: ../../../docs/API_CONTRACTS.md
    title: ATA Repair Backend Contracts (canonical — request/response JSON examples)
  - id: server-app
    resource: ../../../server/app.js
    title: Actual route implementations (source of truth if docs and code disagree)
  - id: http-security-config
    resource: ../../../server/config/httpSecurity.js
    title: Validated HTTP transport and abuse-control configuration
  - id: client-address
    resource: ../../../server/security/clientAddress.js
    title: Trusted-proxy, host, client-address, and protocol validation
  - id: rate-limiter
    resource: ../../../server/security/rateLimiter.js
    title: In-process category rate-limit implementation
  - id: http-security-docs
    resource: ../../../server/security/HTTP_SECURITY.md
    title: HTTP transport security and request-limit contract
  - id: http-security-test
    resource: ../../../server/tests/http-security.test.js
    title: Focused CORS, preflight, headers, method, limit, and HSTS tests
  - id: client-ts
    resource: ../../../src/api/client.ts
    title: Frontend typed client and TypeScript mirrors of response shapes
  - id: catalog-test
    resource: ../../../server/tests/catalog.test.js
    title: Safe catalog endpoint and validation tests
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe authoritative pricing endpoint and booking-boundary tests
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Customer-safe taxonomy projection and selection resolution
  - id: repair-issue-test
    resource: ../../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy endpoint and validation tests
  - id: booking-submission-test
    resource: ../../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: booking-idempotency-test
    resource: ../../../server/tests/idempotency.test.js
    title: Isolated booking idempotency endpoint tests
  - id: adr-002
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted direction for Core API authority
  - id: adr-009
    resource: ../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted direction for staff auth and service identities
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: staff-auth-docs
    resource: ../../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-auth-test
    resource: ../../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC API tests
  - id: staff-client
    resource: ../../../src/api/client.ts
    title: Cookie-based staff auth client methods
  - id: service-identity-docs
    resource: ../../../server/security/SERVICE_IDENTITIES.md
    title: Implemented scoped service identity API and credential boundary
  - id: service-identity-contracts
    resource: ../../../shared/contracts/serviceIdentities.js
    title: Shared service identity and credential metadata schemas
  - id: service-identity-test
    resource: ../../../server/tests/service-identities.test.js
    title: Focused service identity management and middleware tests
  - id: secret-docs
    resource: ../../../server/security/SECRETS.md
    title: Provider-secret injection and settings metadata boundary
  - id: secret-test
    resource: ../../../server/tests/secrets.test.js
    title: Safe settings, redaction, and secret-audit tests
  - id: contract-004
    resource: ../../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md
    title: Accepted conceptual contract for Tool Gateway requests and results
  - id: contract-005
    resource: ../../../docs/architecture/contracts/CONTRACT-005-error-envelope.md
    title: Accepted conceptual contract for error envelopes
  - id: contract-007
    resource: ../../../docs/architecture/contracts/CONTRACT-007-health-status.md
    title: Accepted conceptual contract for health status
  - id: threat-register
    resource: ../../../docs/security/threat-model/threat-register.md
    title: P0-T04 threat register
  - id: delivery-config
    resource: ../../../docs/delivery/configuration-and-secrets.md
    title: Accepted delivery baseline for configuration, secrets, and URLs
  - id: delivery-deployment
    resource: ../../../docs/delivery/deployment-architecture.md
    title: Accepted delivery baseline for deployment architecture and health
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-types
    resource: ../../../shared/contracts/index.d.ts
    title: Shared API contract type declarations
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: package-json
    resource: ../../../package.json
    title: Root package manifest and Zod runtime dependency
  - id: runtime-composition
    resource: ../../../server/createRuntime.js
    title: Explicit JSON/PostgreSQL runtime composition root
  - id: runtime-cutover
    resource: ../../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: whatsapp-ingress-service
    resource: ../../../server/services/whatsappIngressService.js
    title: Authenticated persist-first WhatsApp webhook service
  - id: whatsapp-ingress-test
    resource: ../../../server/tests/whatsapp-ingress.test.js
    title: Isolated WhatsApp ingress authentication and persistence tests
  - id: conversation-ordering-doc
    resource: ../../../docs/architecture/conversation-ordering.md
    title: Post-commit conversation-processing wake-up boundary
  - id: conversation-ordering-test
    resource: ../../../server/tests/conversation-ordering.test.js
    title: Conversation-ordering integration verification
  - id: telegram-adapter
    resource: ../../../server/integrations/telegram/adapter.js
    title: Telegram admin adapter and normalized update boundary
  - id: telegram-service
    resource: ../../../server/services/telegramAdminService.js
    title: Telegram Webhook authentication and allow-list service
  - id: telegram-config
    resource: ../../../server/config/telegram.js
    title: Telegram admin configuration and exact decimal IDs
  - id: telegram-test
    resource: ../../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin Webhook and provider tests
  - id: telegram-doc
    resource: ../../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin skeleton architecture and operational procedure
  - id: knowledge-service
    resource: ../../../server/services/knowledgeService.js
    title: P5-T01A knowledge lifecycle and customer-safe gateway
  - id: knowledge-contracts
    resource: ../../../shared/contracts/knowledge.js
    title: Versioned knowledge and approved-guidance Zod contracts
  - id: knowledge-api-test
    resource: ../../../server/tests/knowledge-api.test.js
    title: Staff knowledge API authorization and actor-attribution tests
  - id: escalation-queue-doc
    resource: ../../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 escalation queue API and privacy boundary
  - id: escalation-queue-contract
    resource: ../../../shared/contracts/escalationQueue.js
    title: Strict escalation queue request and response contracts
  - id: escalation-queue-service
    resource: ../../../server/services/escalationQueueService.js
    title: Cursor-bound staff queue projection service
  - id: escalation-queue-repository
    resource: ../../../server/repositories/postgres/postgresEscalationQueueRepository.js
    title: PostgreSQL-authoritative escalation queue read model
  - id: escalation-queue-tests
    resource: ../../../server/tests/escalation-queue.test.js
    title: Queue HTTP, authorization, cursor, and redaction tests
  - id: escalation-queue-postgres-tests
    resource: ../../../server/tests/escalation-queue-postgres.integration.test.js
    title: Isolated PostgreSQL queue integration tests
---

## Canonical source

**[`docs/API_CONTRACTS.md`](/docs/API_CONTRACTS.md)** is the maintained, example-rich API contract —
read it for full request/response JSON. This document is a navigation summary; when the two disagree,
trust `docs/API_CONTRACTS.md` first and `server/app.js` (the actual code) second, and flag the drift (see
[AGENTS.md](/AGENTS.md) → "while working").

Base URL: `http://127.0.0.1:8787` (dev). Frontend base path: `VITE_API_BASE_URL`, default
`http://localhost:8787/api`.

## Accepted direction and implementation status

[ADR-002](../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) accepts the Core API
and its authoritative persistence as the production source of truth for catalog data, repair-issue
taxonomy, estimates, service-area decisions, booking creation, booking references, repair status, and
customer-safe booking information. P1-T01 implements the catalog portion, P1-T02 implements the estimate
and booking-price boundary, and P1-T03 implements the backend repair-issue taxonomy contract. P1-T04
removes the frontend booking fallback: the browser now treats only a validated Core API response with a
non-empty backend reference as booking success, and exposes retryable failures without a local reference.

[ADR-009](../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md) accepts
individual staff identities, RBAC, and separate service identities as the production auth direction. P3-T01
implements the individual staff and RBAC portion for the PostgreSQL runtime. P3-T02 implements the
PostgreSQL service identity/credential lifecycle, scoped bearer middleware, staff-only management routes,
and JSON fail-closed behavior; no Agent business endpoint consumes it yet.
[ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md) accepts durable
inbox/outbox records and database idempotency for future channel and Agent side effects. P1-T06 implements
booking-creation idempotency in JSON mode; P2-T06 implements the PostgreSQL booking transaction and
database-backed replay/conflict path. JSON compatibility mode fails closed for protected staff operations;
it does not provide a shared-token fallback.

Accepted conceptual contract direction remains implementation pending for future Agent/tool workflows:
[CONTRACT-004](../../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md) defines future
customer-safe Tool Gateway requests/results, [CONTRACT-005](../../../docs/architecture/contracts/CONTRACT-005-error-envelope.md)
defines a stable error envelope, and [CONTRACT-007](../../../docs/architecture/contracts/CONTRACT-007-health-status.md)
defines normalized health status. P1-T05 adds shared Zod schemas and runtime validation for the current
Core API, including the standard error envelope and legacy health response. P2-T06 adds process liveness
and persistence readiness endpoints without changing the shared legacy health schema; it does not add Tool
Gateway endpoints or API versioning. The frontend parses the same success/error contract shapes after JSON
decoding.

## WhatsApp ingress

`POST /api/integrations/whatsapp/waha/webhook` is a private WAHA ingress boundary, not a customer-facing
API. It accepts only `application/json`, verifies the exact raw request bytes with the configured SHA-512
HMAC headers, and accepts only the implemented `message` and `session.status` event IDs. Authentic but
unsupported events receive a controlled ignored response without persistence. Supported events are persisted
to PostgreSQL before any queue handoff. The ingress transaction creates no outbox record, booking, or Agent
response; when P4-T08 is enabled, a best-effort opaque conversation wake-up is requested only after commit.
Direct first contacts create an unlinked channel identity and conversation under ADR-012; groups and
session-status events are recorded as processed inbound events without customer records. JSON persistence
mode fails closed for enabled ingress, and duplicate event/message deliveries are handled transactionally.
The wake-up is not part of the public API response and does not make Redis authoritative.

## Telegram admin Webhook

`POST /api/integrations/telegram/admin/webhook` is the P4-T07 administration-channel skeleton. It requires
JSON plus `X-Telegram-Bot-Api-Secret-Token`, uses constant-time-safe secret comparison, rejects conflicting
duplicate secret headers, and applies a bounded body and route rate limit. It accepts only `message` text
updates. User and Chat IDs are canonical decimal strings and both exact allow-lists are required; username
and display name are not authorization.

Unsupported updates, bot-authored messages, unauthorized combinations, and duplicate `update_id` values are
handled without business side effects. The bounded duplicate cache is process-local and non-durable because
this task does not create tickets, customers, bookings, inbox/outbox records, Redis jobs, or automatic
replies. Health, Webhook registration, and the fixed approved-Chat test message are explicit adapter/CLI
operations, not public send routes. The Phase 7 escalation foundation now also exposes a staff-only,
read-only queue projection at `GET /api/staff/ai/escalations`; it does not add customer-facing routing or
dashboard UI.

[P0-T04 threat register](../../../docs/security/threat-model/threat-register.md) records REST API risks
for public booking/tracking/chat endpoints, staff/admin endpoints, request size, ad hoc errors,
distributed/database idempotency, and rate limits. P3-T04 implements exact CORS/preflight policy, trusted
proxy and host/protocol checks, HTTPS/HSTS guards, security headers, bounded headers/bodies, method safety,
and category rate limits. P1-T06 verifies the booking key, fingerprint, replay, conflict, and same-process
reservation path; cross-process/database idempotency, distributed limits, edge enforcement, and deployed
proxy/certificate verification remain pending.

[P0-T05 delivery configuration](../../../docs/delivery/configuration-and-secrets.md) and
[deployment architecture](../../../docs/delivery/deployment-architecture.md) add accepted delivery
direction for environment-specific Core API URLs, tracking URL bases, startup/deployment validation,
reverse proxy routing, minimal public health, and detailed private readiness. P3-T04 implements the
application-side exact-origin and production-like HTTPS configuration; API versioning, deployed URL/
certificate validation, and deployment gateway/edge enforcement remain pending.

## Approved knowledge administration

P5-T01A adds PostgreSQL-backed staff routes under `/api/staff/knowledge` for creating stable entries,
creating and editing draft versions, submitting review, approving, rejecting, publishing, scheduling,
archiving, and reading history/audit records. The existing cookie-backed staff session and central RBAC
middleware authorize these routes; the request body cannot provide the actor. JSON compatibility mode fails
closed for staff knowledge mutations.

The internal `getApprovedGuidance` gateway is read-only and is not exposed as a public endpoint in this
task. It returns only exact-locale, currently effective, published content with bounded safe metadata. Draft,
in-review, approved-but-not-published, future, expired, archived, and other-locale records are not returned.
It does not duplicate Core API sources for catalog, pricing, service coverage, availability, booking,
references, or repair status. P5-T01B and later Agent/tool integration remain pending.

## Auth

Public endpoints require nothing. Staff users authenticate with `POST /api/staff/auth/login`, which sets an
opaque `HttpOnly` session cookie. `GET /api/staff/auth/me` returns the authenticated principal and effective
permissions; logout revokes the current session or all sessions. `/api/admin/*`, `/api/technician/*`, and
staff-user administration routes require a PostgreSQL-backed session plus a named permission. Mutations also
require an allowed same-site origin. `401` means no valid session, `403` means the principal lacks permission,
and PostgreSQL-protected staff routes return `503` when the JSON compatibility runtime cannot provide staff
authentication. There is no `STAFF_TOKEN` fallback.

Future internal routes may use the separate service principal boundary with one
`Authorization: Bearer ifix_agent_<opaque-token>` header and server-side scope middleware. Service
credentials are SHA-256 hashed in PostgreSQL, expire, support immediate-revoke rotation, and are invalidated
when an identity is disabled. Query-string, cookie, body, malformed, multiple, empty, and oversized tokens
are rejected. The current public routes remain public and no current Agent/internal business endpoint is
invented by P3-T02. JSON mode returns `503 service_authentication_unavailable` for service middleware.

P3-T03 implements the provider-secret API boundary. `GET /api/admin/settings` returns only provider
configured/source/reference metadata; it never returns previews, hashes, lengths, or values. The AI
settings mutation accepts provider/model changes and bounded secret-reference names, while non-empty
plaintext provider fields are rejected. Runtime provider values come from explicitly injected environment
or platform configuration and are not loaded from JSON or ordinary PostgreSQL settings.

## HTTP transport and abuse controls

P3-T04 adds a centralized transport boundary around the route table. `ALLOWED_ORIGINS` accepts exact
scheme/host/effective-port values only; arbitrary reflection, suffix matches, path-bearing origins, and
credentialed wildcard responses are rejected in production-like environments. Public requests may be
originless. Staff/admin cookie routes use credentials only for approved origins, and production-like staff
login/state changes require an approved `Origin` unless an explicit safe `Referer` fallback is configured. `OPTIONS`
preflight is handled before business routing with explicit methods and headers and `Vary: Origin`.

Trusted proxy hops, Host, forwarding headers, and effective protocol are validated before dispatch. Production
like requests require HTTPS; HSTS is opt-in and emitted only for validated secure requests behind a trusted
TLS-terminating proxy. Responses receive security and cache headers, a request ID, and no server identity
header. `TRACE` is rejected and unsupported methods return `405` with `Allow`.

Request headers and bodies are bounded by category. Rate limits are currently in-process and keyed by hashed
category/identity/address values, with separate controls for login, service-auth failures, staff
administration, service identity, booking, estimates, Repair Chat, and voice traffic. Saturation
returns the standard error envelope with `429` and bounded `Retry-After`; liveness/readiness remain usable.
Redis/distributed enforcement, edge limits, and deployment proxy/certificate configuration remain pending.

## Endpoint index

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | none | Legacy health response; `503` when runtime is not ready |
| GET | `/api/health/live` | none | Process liveness; does not query persistence |
| GET | `/api/health/ready` | none | Persistence readiness; `503` when PostgreSQL is unavailable or migrations are incomplete |
| POST | `/api/integrations/telegram/admin/webhook` | Telegram secret header | Approved Admin text-update acknowledgment; no business side effects |
| GET | `/api/devices` | none | List/filter the backend-owned website catalog (`category=all` for all device types; smartphone default for compatibility) |
| GET | `/api/devices/:deviceId` | none | Fetch one device |
| GET | `/api/repair-issues?deviceCategory=...` | none | List active customer-safe configured repair issues, optionally filtered by device category |
| POST | `/api/estimates` | none | Validate a device + issues and return the authoritative TRY estimate contract |
| POST | `/api/service-areas/validate` | none | Resolve postcode/city/GPS → serviceability |
| POST | `/api/voice/summarize` | none | Voice/transcript → repair summary + detected issues |
| POST | `/api/bookings` | none | Create a booking (accepts ad-hoc devices, doesn't block on area) |
| GET | `/api/bookings/:idOrReference/status` | none | Public booking status + timeline (no customer/intake data) |
| POST | `/api/bookings/:idOrReference/messages` | none | Customer adds a chat message |
| POST | `/api/staff/auth/login` | none | Verify credentials and create a staff session cookie |
| POST | `/api/staff/auth/logout` | staff session if present | Revoke the current session and clear the cookie |
| GET | `/api/staff/auth/me` | staff session | Return the current staff principal and permissions |
| POST | `/api/staff/auth/logout-all` | `staff_session.revoke` | Revoke all sessions for the current staff user |
| GET | `/api/staff/roles` | `staff_user.roles.manage` | List seeded roles and permissions |
| GET/POST | `/api/staff/users` | `staff_user.list` / `staff_user.create` | List or create staff users |
| GET/PATCH | `/api/staff/users/:id` | `staff_user.read` / `staff_user.update` | Read or update a staff user |
| POST/DELETE | `/api/staff/users/:id/roles/:roleId` | `staff_user.roles.manage` | Assign or remove a role |
| POST | `/api/staff/users/:id/disable` | `staff_user.disable` | Disable a staff user |
| POST | `/api/staff/users/:id/enable` | `staff_user.disable` | Re-enable a staff user |
| POST | `/api/staff/users/:id/revoke-sessions` | `staff_session.revoke` | Revoke a user's sessions |
| GET/POST | `/api/staff/service-identities` | `service_identity.list` / `service_identity.create` | List or create separate machine identities |
| GET/PATCH | `/api/staff/service-identities/:id` | `service_identity.read` / `service_identity.update` | Read or update a machine identity and safe credential metadata |
| POST | `/api/staff/service-identities/:id/disable` or `/enable` | `service_identity.disable` | Disable/enable an identity; disablement revokes active credentials |
| POST/DELETE | `/api/staff/service-identities/:id/scopes` or `/scopes/:scopeId` | `service_identity.scopes.manage` | Add or remove an explicit service scope |
| POST | `/api/staff/service-identities/:id/credentials` | `service_credential.create` | Create a credential and return its plaintext token once |
| POST | `/api/staff/service-identities/:id/credentials/:credentialId/rotate` | `service_credential.rotate` | Create replacement and immediately revoke the old credential |
| POST | `/api/staff/service-identities/:id/credentials/:credentialId/revoke` | `service_credential.revoke` | Revoke a credential without returning secret material |
| GET/POST | `/api/staff/knowledge` | `knowledge.read_internal` / `knowledge.create` | List or create governed knowledge entries |
| GET | `/api/staff/knowledge/:entryId` | `knowledge.read_internal` | Read an entry and its version history |
| POST/PATCH | `/api/staff/knowledge/:entryId/versions` or `/:versionId` | `knowledge.edit_draft` | Create or edit a draft version |
| POST | `/api/staff/knowledge/:entryId/versions/:versionId/submit-review` | `knowledge.submit_review` | Submit a draft for review |
| POST | `/api/staff/knowledge/:entryId/versions/:versionId/approve` | `knowledge.approve` | Approve a reviewable version |
| POST | `/api/staff/knowledge/:entryId/versions/:versionId/reject` | `knowledge.review` | Reject a version with a bounded reason |
| POST | `/api/staff/knowledge/:entryId/versions/:versionId/publish` | `knowledge.publish` | Publish immediately or at its scheduled effective time |
| POST | `/api/staff/knowledge/:entryId/archive` or `/:versionId/archive` | `knowledge.archive` | Archive an entry or version while retaining history |
| GET | `/api/admin/settings` | `settings.read` | Read AI/coverage/pricing settings |
| PATCH | `/api/admin/settings/ai` | `settings.update` | Update AI provider/model/safe secret references; plaintext keys are rejected |
| PATCH | `/api/admin/settings/coverage` | `settings.update` | Update service-area coverage |
| PATCH | `/api/admin/settings/pricing` | `settings.update` | Update repair-issue pricing / custom devices |
| GET | `/api/admin/overview` | `settings.read` | Metrics, status breakdown, recent bookings |
| GET | `/api/technician/bookings` | `booking.staff.list` | List/filter bookings (shared admin+technician queue) |
| GET | `/api/technician/bookings/:idOrReference` | `booking.staff.read` | Full booking detail (incl. customer/intake) |
| PATCH | `/api/technician/bookings/:idOrReference/assign` | `booking.assign` | Assign/unassign a technician |
| PATCH | `/api/technician/bookings/:idOrReference/status` | `booking.status.update` | Change booking status (any direction) |
| POST | `/api/technician/bookings/:idOrReference/messages` | `repair_chat.staff.reply` | Staff adds a chat message |

### Catalog response behavior

`GET /api/devices` returns `{ metadata, total, limit, offset, items }`. `metadata.categories` and
`metadata.brands` describe the active backend catalog, while `metadata.customDevice` describes the
bounded `Other / unlisted device` path. Use `category=all` for the complete smartphone/tablet/watch
catalog; omitting it preserves the historical smartphone-only default. Each item includes a stable `id`,
brand/model/category relationships, `active`, and `custom` markers. Known IDs are resolved and validated at
estimate/booking boundaries; explicit custom input omits the known ID and is never treated as reusable
catalog data.

Full request/response bodies, the allowed-status list, and the device schema are in
[`docs/API_CONTRACTS.md`](/docs/API_CONTRACTS.md).

### Repair-issue taxonomy behavior

`GET /api/repair-issues?deviceCategory=smartphone` returns active, customer-safe records in backend
display order. Each record has a stable `id`, separate `label`/`name`, EN/TR translations, active state,
applicable device categories, custom marker, display order, and safe icon metadata. Pricing bases, formulas,
admin storage fields, and secrets are excluded. The category filter accepts `smartphone`, `tablet`, or
`smartwatch` and invalid values receive a controlled `400` response.

Estimate and booking requests should send stable `issueIds`. The backend resolves them against the configured
taxonomy, rejects unknown, inactive, or device-incompatible selections, and derives canonical public issue
summaries for booking records. A narrow compatibility adapter may resolve exact legacy labels, including
`other` to canonical `diagnostics`; arbitrary client labels are not accepted as taxonomy data.

### Estimate response behavior

`POST /api/estimates` requires a known `deviceId` or bounded custom `brand`/`model`, at least one
configured stable `issueId` (or a narrow legacy `issueNames` compatibility input), and one of `pickup`,
`technician`, `dropoff`, or `post`. It returns numeric
`minPrice`/`maxPrice` in TRY, `estimatedMinutes`, `partsAvailability`, public issue summaries,
`assumptions`, `warnings`, a deterministic pricing `version`, a bounded `validUntil`, and
`manualAssessmentRequired`. Custom devices do not receive a guessed price unless complete device-specific
admin overrides exist. Unknown, inactive, or inapplicable issue IDs and mismatched device labels receive
controlled `400` errors. Customer `description` text is bounded intake context and does not add a taxonomy
entry.

The booking endpoint recomputes this estimate from validated request fields. A client-supplied `estimate`
is ignored and is not persisted; the booking response contains the server-generated estimate.

Settings responses are staff-only projections. Provider values are not part of the public or staff API
contract; use `geminiKeyConfigured`, `openaiKeyConfigured`, `keySource`, `secretSource`, and safe reference
names to describe configuration state without exposing credential material.

## Adding or changing an endpoint

1. Implement in [`server/app.js`](/server/app.js) (and a service module if it needs one).
2. Update [`docs/API_CONTRACTS.md`](/docs/API_CONTRACTS.md) with the new contract.
3. Update the frontend client `src/api/client.ts` if the frontend needs to call it.
4. Update this file's endpoint index table and, if it changes response shape meaningfully, the relevant
   [schemas/](../schemas/) doc.
5. Add/update a focused case in `server/tests/catalog.test.js` for catalog changes, in
   `server/tests/pricing.test.js` for estimate/authority changes, or in `server/tests/api.test.js` for
   other endpoint changes, if practical.

This is a **required** OKF update per [AGENTS.md](/AGENTS.md)'s decision table ("Add or change an API endpoint").
