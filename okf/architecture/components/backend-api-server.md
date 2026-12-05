---
type: Service
title: Backend API Server
description: The Node http server that implements the /api/* JSON contract with shared Zod validation.
resource: ../../../server/
tags: [architecture, backend, api, node]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: server-index
    resource: ../../../server/index.js
    title: Process entry point (.env load, listen)
  - id: server-app
    resource: ../../../server/app.js
    title: Route table and request handling
  - id: http-security-config
    resource: ../../../server/config/httpSecurity.js
    title: Validated CORS, proxy, TLS, header, body, and rate-limit configuration
  - id: client-address
    resource: ../../../server/security/clientAddress.js
    title: Trusted-proxy, client-address, host, and protocol validation
  - id: rate-limiter
    resource: ../../../server/security/rateLimiter.js
    title: Bounded in-process category rate limiter with hashed keys
  - id: http-security-docs
    resource: ../../../server/security/HTTP_SECURITY.md
    title: HTTP transport and abuse-control security contract
  - id: http-security-test
    resource: ../../../server/tests/http-security.test.js
    title: Focused HTTP security boundary tests
  - id: runtime-composition
    resource: ../../../server/createRuntime.js
    title: Explicit JSON/PostgreSQL runtime composition root
  - id: conversation-ordering-doc
    resource: ../../../docs/architecture/conversation-ordering.md
    title: P4-T08 post-commit conversation-processing boundary
  - id: conversation-ordering-test
    resource: ../../../server/tests/conversation-ordering.test.js
    title: Conversation-ordering integration verification
  - id: runtime-persistence
    resource: ../../../server/services/runtimePersistence.js
    title: Runtime persistence facade and PostgreSQL booking transactions
  - id: runtime-settings
    resource: ../../../server/services/runtimeSettings.js
    title: Runtime settings adapter for JSON/PostgreSQL modes
  - id: secret-config
    resource: ../../../server/config/secrets.js
    title: Central private provider-secret injection and validation
  - id: redaction
    resource: ../../../server/security/redaction.js
    title: Recursive secret and error redaction boundary
  - id: secret-docs
    resource: ../../../server/security/SECRETS.md
    title: Secret classification and manual migration boundary
  - id: secret-test
    resource: ../../../server/tests/secrets.test.js
    title: Secret configuration and settings safety tests
  - id: runtime-cutover
    resource: ../../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: runtime-api-test
    resource: ../../../server/tests/api-postgres-runtime.test.js
    title: Isolated PostgreSQL runtime API verification
  - id: booking-idempotency-store
    resource: ../../../server/services/bookingIdempotencyStore.js
    title: Booking idempotency reservation, replay, and reconciliation store
  - id: booking-fingerprint
    resource: ../../../server/services/bookingFingerprint.js
    title: Canonical booking request fingerprinting
  - id: idempotency-test
    resource: ../../../server/tests/idempotency.test.js
    title: Isolated booking idempotency integration tests
  - id: catalog-service
    resource: ../../../server/services/catalogService.js
    title: Website catalog listing, filtering, lookup, and custom-device metadata
  - id: catalog-data
    resource: ../../../server/data/catalog.js
    title: Backend-owned website device catalog records
  - id: server-app-catalog
    resource: ../../../server/app.js
    title: Catalog validation at estimate and booking boundaries
  - id: catalog-client
    resource: ../../../src/api/client.ts
    title: Frontend catalog response types and client
  - id: catalog-test
    resource: ../../../server/tests/catalog.test.js
    title: Safe catalog contract tests
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: TRY authoritative estimate calculation and contract metadata
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe pricing authority contract tests
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Customer-safe taxonomy projection and stable-ID selection resolution
  - id: repair-issue-client
    resource: ../../../src/api/client.ts
    title: Frontend repair-issue API types and client
  - id: repair-issue-test
    resource: ../../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract tests
  - id: service-area-service
    resource: ../../../server/services/serviceAreaService.js
    title: Postcode/province/GPS coverage resolution
  - id: adr-002
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted direction for Core API authority
  - id: adr-003
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted direction for future Agent runtime boundary
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted direction for Redis/BullMQ asynchronous processing
  - id: adr-005
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted direction for WAHA WhatsApp pilot adapter
  - id: adr-006
    resource: ../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted direction for Telegram escalation tickets
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted direction for explicit LangGraph StateGraph orchestration
  - id: adr-009
    resource: ../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted direction for staff auth and service identities
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: adr-011
    resource: ../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md
    title: Accepted direction for PostgreSQL access and migrations
  - id: adr-012
    resource: ../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md
    title: Accepted WhatsApp unlinked-first identity policy
  - id: outbox-dispatcher-doc
    resource: ../../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: outbox-dispatcher-service
    resource: ../../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: outbox-dispatcher-runtime
    resource: ../../../server/services/outboxDispatcher.js
    title: Dispatcher lifecycle and internal health aggregation
  - id: outbox-dispatcher-test
    resource: ../../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher verification
  - id: outbox-dispatcher-redis-test
    resource: ../../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher verification
  - id: telegram-config
    resource: ../../../server/config/telegram.js
    title: Validated Telegram admin configuration and exact ID allow-lists
  - id: telegram-service
    resource: ../../../server/services/telegramAdminService.js
    title: Telegram Webhook secret and admin authorization service
  - id: telegram-adapter
    resource: ../../../server/integrations/telegram/adapter.js
    title: Telegram provider adapter boundary
  - id: telegram-test
    resource: ../../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin boundary verification
  - id: telegram-doc
    resource: ../../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin skeleton architecture and operational boundary
  - id: staff-auth-docs
    resource: ../../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-auth-service
    resource: ../../../server/security/staffAuth.js
    title: PostgreSQL staff authentication and session service
  - id: staff-permissions
    resource: ../../../server/security/permissions.js
    title: Central staff role and permission registry
  - id: staff-users
    resource: ../../../server/repositories/postgres/postgresStaffUserRepository.js
    title: PostgreSQL staff-user and role repository
  - id: staff-sessions
    resource: ../../../server/repositories/postgres/postgresStaffSessionRepository.js
    title: PostgreSQL hashed-session repository
  - id: staff-auth-migration
    resource: ../../../server/db/migrations/0004_staff_authentication.sql
    title: Staff authentication schema migration
  - id: staff-auth-test
    resource: ../../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC tests
  - id: service-identity-docs
    resource: ../../../server/security/SERVICE_IDENTITIES.md
    title: Implemented scoped service identity and credential boundary
  - id: service-auth
    resource: ../../../server/security/serviceAuth.js
    title: Service bearer authentication and scope middleware helpers
  - id: service-identity-repository
    resource: ../../../server/repositories/postgres/postgresServiceIdentityRepository.js
    title: PostgreSQL service identity and credential lifecycle repository
  - id: service-identity-migration
    resource: ../../../server/db/migrations/0005_service_identities.sql
    title: Service identity schema migration
  - id: service-identity-test
    resource: ../../../server/tests/service-identities.test.js
    title: Isolated service identity and scope tests
  - id: database-readme
    resource: ../../../server/db/README.md
    title: PostgreSQL migration and cutover boundary
  - id: json-import
    resource: ../../../server/db/JSON_IMPORT.md
    title: Guarded JSON-to-PostgreSQL import contract
  - id: database-runner
    resource: ../../../server/db/migrationRunner.js
    title: Versioned migration runner and advisory lock
  - id: repository-readme
    resource: ../../../server/repositories/README.md
    title: Repository interfaces, implementations, and cutover boundary
  - id: messaging-persistence
    resource: ../../../docs/architecture/messaging-persistence.md
    title: P4-T02 messaging persistence foundation and boundaries
  - id: messaging-test
    resource: ../../../server/tests/db-messaging.test.js
    title: Messaging persistence integration tests
  - id: test-safety
    resource: ../../../server/db/testSafety.js
    title: Fail-closed database test-target and destructive-operation guards
  - id: test-storage
    resource: ../../../server/db/testStorage.js
    title: Runtime JSON protection for API tests
  - id: test-server-safety
    resource: ../../../server/tests/api.test.js
    title: API integration suite using isolated temporary JSON fixtures
  - id: api-postgres-test
    resource: ../../../server/tests/api-postgres.test.js
    title: Explicit JSON runtime and PostgreSQL API-boundary test
  - id: repository-factory
    resource: ../../../server/repositories/index.js
    title: JSON and PostgreSQL repository bundle factories
  - id: transaction-helper
    resource: ../../../server/db/transaction.js
    title: Explicit PostgreSQL transaction helper
  - id: contract-004
    resource: ../../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md
    title: Accepted conceptual contract for Tool Gateway requests and results
  - id: contract-001
    resource: ../../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted normalized inbound identity context contract
  - id: contract-005
    resource: ../../../docs/architecture/contracts/CONTRACT-005-error-envelope.md
    title: Accepted conceptual contract for error envelopes
  - id: contract-007
    resource: ../../../docs/architecture/contracts/CONTRACT-007-health-status.md
    title: Accepted conceptual contract for health status
  - id: threat-register
    resource: ../../../docs/security/threat-model/threat-register.md
    title: P0-T04 threat register
  - id: identity-threat-analysis
    resource: ../../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: delivery-config
    resource: ../../../docs/delivery/configuration-and-secrets.md
    title: Accepted delivery baseline for configuration and secrets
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
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
  - id: knowledge-gateway-doc
    resource: ../../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A approved knowledge and policy gateway boundary
  - id: knowledge-service
    resource: ../../../server/services/knowledgeService.js
    title: PostgreSQL knowledge lifecycle and safe guidance service
  - id: knowledge-api-test
    resource: ../../../server/tests/knowledge-api.test.js
    title: Staff knowledge API and actor-attribution verification
  - id: escalation-queue-doc
    resource: ../../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 escalation queue architecture and privacy boundary
  - id: escalation-queue-contract
    resource: ../../../shared/contracts/escalationQueue.js
    title: Strict staff queue request and projection contracts
  - id: escalation-queue-service
    resource: ../../../server/services/escalationQueueService.js
    title: Cursor-bound queue projection service
  - id: escalation-queue-repository
    resource: ../../../server/repositories/postgres/postgresEscalationQueueRepository.js
    title: PostgreSQL escalation queue read repository
  - id: escalation-queue-tests
    resource: ../../../server/tests/escalation-queue.test.js
    title: Staff queue contract and HTTP authorization tests
  - id: escalation-queue-postgres-tests
    resource: ../../../server/tests/escalation-queue-postgres.integration.test.js
    title: Isolated PostgreSQL queue verification
---

## What it is

A single-file HTTP router (`server/app.js`, `createServer()`) built directly on Node's `node:http` — no
Express or other framework. `server/index.js` is the only process entry point: it loads `server/.env` (if
present, Node 20.6+ `loadEnvFile`), then starts listening on `HOST:PORT` (default `127.0.0.1:8787`).

[ADR-002](../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) accepts this Core API
boundary as the authoritative business-data surface for catalog, pricing, bookings, references, status,
and customer-safe projections. P1-T01 implements the catalog portion, P1-T02 implements the estimate and
booking-price boundary, P1-T03 implements the repair-issue taxonomy boundary, and P2-T06 connects the
runtime routes to the explicitly selected JSON/PostgreSQL repository bundle. Production data import and
cutover execution remain pending. [ADR-003](../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md)
requires the future Agent to call typed authenticated Core API interfaces rather than importing server
storage modules. Implementation is pending.

Accepted messaging direction has a partially implemented persistence and delivery foundation:
[ADR-004](../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md) selects
Redis/BullMQ for operational asynchronous processing, [ADR-005](../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
places WAHA behind a replaceable WhatsApp adapter, and [ADR-006](../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md)
models Telegram escalation as durable tickets. P4-T02 implements PostgreSQL tables and repositories for
channel identities, conversations, messages, inbound events, and outbox records. P4-T03/P4-T04/P4-T05/P4-T06A
provide the local WAHA boundary, adapter, authenticated ingress, and delivery-safety prerequisites; P4-T06
adds the disabled-by-default PostgreSQL-authoritative scanner, opaque queue producer, Worker, and Adapter
orchestration. The dedicated Redis/BullMQ Dispatcher suite passes against a disposable local target,
including real enqueueing, competing Workers, retry/exhaustion, stale recovery, namespace cleanup, and
stop/start recovery; a hard stop requires a fresh queue runtime and dispatcher restart. P4-T07 adds a
disabled-by-default Telegram admin adapter, secret-authenticated Webhook, exact User/Chat allow-list,
provider health projections, and an explicit fixed-Chat test-message command. It does not create customer
or ticket state, Redis jobs, Outbox rows, automatic replies, or Phase 7 escalation behavior. Its live
`getMe`, `getWebhookInfo`, and fixed test-message gate passed; Telegram Agent integration, public Webhook
delivery, production Redis, and production operation remain implementation pending. P4-T08 separately adds
the disabled-by-default PostgreSQL-authoritative conversation-processing scanner/Worker, post-commit ingress
wake-up, per-conversation lock, and bounded debounce; its placeholder does not create customer responses or
invoke an Agent.
[ADR-012](../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
accepts an unlinked direct WhatsApp first-contact scope; the Core API remains the only authority for customer
linkage and customer-sensitive operations.

P7-T09 adds the staff-only `GET /api/staff/ai/escalations` read boundary. It reuses the existing
`ai_operations.read` permission and PostgreSQL runtime, validates bounded filters and opaque cursors, and
returns only the versioned `escalation-queue-v1` safe projection. It has no write actions, customer-data
search, dashboard UI, Redis dependency, or provider call; the JSON runtime remains fail-closed for staff
operations.

[ADR-007](../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md) keeps future
Agent orchestration outside the Core API request lifecycle. [ADR-009](../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
replaces the production direction for staff access with individual identities and RBAC. P3-T02 implements
the separate PostgreSQL service-identity repository, credential lifecycle, staff-only management routes,
and server-side scoped bearer middleware. No current Agent/internal business endpoint consumes that
middleware; service endpoint integration remains pending. [ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
requires future inbound/outbound side effects to use durable inbox/outbox records and database
idempotency. P1-T06 separately implements the booking-creation contract in JSON mode; P2-T06 implements
the PostgreSQL path with transaction-bound reservation/completion, replay, conflict, rollback, and
concurrency verification. Messaging connectors, production authentication, and distributed channel safety
remain pending. The P4-T02 repository layer fails closed in JSON mode and does not create a runtime messaging
fallback.

[ADR-011](../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md) accepts
direct `pg` behind repository interfaces, SQL-first versioned migrations, and explicit transaction
contexts. P2-T02 implements the driver, guarded migration runner, metadata/checksum/lock behavior, and
initial schema. P2-T03 adds repository interfaces, direct PostgreSQL implementations, JSON compatibility
adapters, and an explicit transaction helper. P2-T06 adds explicit runtime selection, readiness verification,
repository-backed routes, graceful pool shutdown, and safe failure mapping; it does not auto-run migrations,
dual-write, or fall back to JSON. P2-T04 remains the separate validated JSON import command, and production
data import/cutover remains operator-controlled.

Accepted conceptual contract direction remains implementation pending for future Agent/tool workflows:
[CONTRACT-004](../../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md) defines the
future Tool Gateway request/result boundary for customer-safe Agent access to the Core API,
[CONTRACT-005](../../../docs/architecture/contracts/CONTRACT-005-error-envelope.md) defines a stable
machine-readable error envelope, and [CONTRACT-007](../../../docs/architecture/contracts/CONTRACT-007-health-status.md)
defines normalized health states. P1-T05 now implements shared Zod validation for the current API
surface, including the standard sanitized error envelope, health response, public/staff projections, and
frontend response parsing. It does not add Tool Gateway endpoints, production auth, or future Agent
contracts.

[P0-T04 threat register](../../../docs/security/threat-model/threat-register.md) documents Core API
risks including public booking/tracking/chat abuse, ad hoc errors, distributed/database idempotency, the
historical plaintext admin-key risk, and JSON persistence integrity. P3-T03 implements the application
secret boundary: provider values are injected through the central runtime secret provider, settings responses
expose metadata only, plaintext writes are rejected, and diagnostics are redacted. P3-T04 implements the
current HTTP boundary: exact origin allow-listing, trusted-proxy and host/protocol validation, HTTPS/HSTS
guards, security headers, bounded request headers/bodies, method safety, and category rate limits. Deployment
platform binding, certificate verification, distributed enforcement, and external rotation remain operational
work. The former client-submitted-estimate authority risk is mitigated at the booking boundary by P1-T02
recomputation, and P1-T06 verifies the booking key/fingerprint/replay path within one process.

[P0-T05 delivery configuration](../../../docs/delivery/configuration-and-secrets.md) and
[deployment architecture](../../../docs/delivery/deployment-architecture.md) add accepted delivery
direction for production startup validation, environment-specific URLs, minimal public health, detailed
private health, release identity, and reverse-proxy deployment. P3-T04 now implements the application-side
HTTP controls and production-like fail-closed origin/HTTPS configuration. Actual proxy/certificate
provisioning, deployment topology, WAF/edge enforcement, and distributed rate-limit storage remain pending.

## P5-T01A approved knowledge boundary

The Master Plan keeps the Core API authoritative for structured operational facts and customer-safe
approved-guidance reads. `P5-T01A` implements the typed PostgreSQL gateway, staff authorization/audit
contract, lifecycle state machine, exact `en`/`tr` locale handling, effective/expiry enforcement, and
customer-safe read projection. Staff routes live under `/api/staff/knowledge`; the gateway is internal and
the production-disabled Agent graph does not consume it yet. `P5-T01B` adds a strict shared normalized-turn
contract and repository-safe normalizer without media processing or Agent routing; `P5-T01C` and `P5-T01D`
remain planned processing/assembly work.

`knowledge_entries` owns stable `(knowledgeKey, locale)` identity while `knowledge_versions` owns draft,
review, approval, publication, rejection, and archive history. Submitted and published versions are not
edited in place. A future publication remains hidden until its inclusive `effectiveAt`; `expiresAt` is
exclusive. Retrieval selects one deterministic currently eligible published version and never falls back to
another locale. Internal notes, review metadata, staff IDs, version IDs, and audit records are omitted from
the customer-safe projection. Structured service methods, coverage, availability, pricing, booking, and
repair-status facts remain with their existing Core API sources and are not duplicated as free-form FAQ
content.

## Catalog authority (P1-T01)

`GET /api/devices` is the customer-safe Core API catalog endpoint. It serves the backend-owned website
catalog across `smartphone`, `tablet`, and `smartwatch` categories, with stable `id`, brand/model,
category, series, availability, and repair-routing fields. `category=all` returns all active categories;
the historical default remains `category=smartphone`. Query, brand, status, limit, and offset filters are
handled by `catalogService`, and the response includes deterministic metadata describing categories,
brands, and the explicit bounded `Other` custom-device path.

`GET /api/devices/:deviceId` resolves only active backend records. `POST /api/estimates` and
`POST /api/bookings` validate a submitted known `deviceId` and reject unknown identifiers or mismatched
brand/model/category labels. When no ID is supplied, bounded brand/model text may create a per-request
`custom: true` record; it is not added to the reusable catalog and remains untrusted customer input.

## Pricing authority (P1-T02)

`POST /api/estimates` validates `issueIds` against the configured backend repair-issue set and validates
the four supported service methods before calling `estimateService`. The response is a customer-safe TRY
estimate with numeric `minPrice`/`maxPrice`, `estimatedMinutes`, `partsAvailability`, public issue
summaries, assumptions, warnings, a deterministic pricing version, a 30-minute `validUntil`, and
`manualAssessmentRequired`. Active per-device admin ranges are applied consistently; their internal
source metadata is not exposed. Unlisted devices return a bounded manual-assessment result unless every
selected issue has an explicit device-specific override.

The booking route recomputes this estimate from the validated device, issue IDs, service method, and
current settings. Any client-supplied estimate is ignored and is not persisted. Repair issue IDs are
resolved against the backend taxonomy, with inactive or device-incompatible selections rejected. P1-T04
now requires the frontend to receive a valid Core API booking response before showing success; the backend
route remains the only booking persistence boundary.

## Repair-issue taxonomy authority (P1-T03)

`GET /api/repair-issues` returns active, customer-safe records from the configured backend taxonomy, in
stable display order and optionally filtered by device category. `server/data/repairIssues.js` defines the
seed records; `adminSettingsStore` normalizes persisted pricing configuration against that taxonomy, and
`repairIssueService` owns the public projection and narrow legacy-label resolution. Stable IDs, canonical
labels, EN/TR translations, applicability, active state, and pricing relationships are backend-owned.

Estimate and booking requests resolve stable `issueIds` server-side and derive canonical issue summaries for
stored bookings. Legacy labels can be accepted only through the compatibility resolver and are never the
authoritative client contract. Bounded customer description text is intake context for an unlisted problem;
it does not create a taxonomy record or bypass pricing validation. Existing stored bookings remain readable;
no historical migration was performed.

## Shared API validation (P1-T05)

`server/app.js` validates covered JSON request bodies and response projections with the shared Zod modules
in `shared/contracts/`. `sendError()` emits the standard versioned error envelope with a request ID,
stable code/category, safe message, and optional field errors; stack traces and arbitrary internal objects
are not serialized. `src/api/client.ts` parses the same success/error envelopes after JSON decoding. The
public booking/tracking/chat projection is allow-listed, while staff/admin responses use explicit staff
schemas and do not expose provider secrets. Implementation is **Implemented** and **Verified** for the
current endpoints; API versioning, PostgreSQL transaction/constraint hardening, production provisioning,
distributed enforcement, and future Tool Gateway contracts remain pending.

## Request handling

- Every response goes through the centralized HTTP security boundary. It emits exact allow-listed CORS
  headers only for approved origins, never reflects arbitrary origins, returns explicit preflight methods and
  headers, and exposes credentials only for approved staff/admin cookie routes. Host/proxy/protocol checks,
  request IDs, security headers, cache controls, method safety, and body/header bounds run before business
  handlers. Production-like cookie mutations require an approved Origin (or an explicitly configured safe
  Referer fallback); public originless requests remain possible.
- `route()` is a long if-chain matching `(method, path)` — there is no path-param framework; ids are
  pulled out of `path.split('/')` by index. When adding a route, follow the existing pattern and add it
  to [interfaces/apis/rest-api.md](../../interfaces/apis/rest-api.md) and `docs/API_CONTRACTS.md`.
- The Telegram admin Webhook is a separate `POST /api/integrations/telegram/admin/webhook` branch. It
  requires JSON and the `X-Telegram-Bot-Api-Secret-Token` header; exact User/Chat allow-list checks and
  bounded non-durable `update_id` deduplication happen in `telegramAdminService.js`, not in the router.
- Request bodies use category-specific limits (including smaller login, estimate, booking, chat, settings,
  and voice bounds); oversized bodies throw `PayloadTooLarge` → `413 request_body_too_large` before JSON
  parsing. Category rate limits return the standard error envelope with `429` and bounded `Retry-After`;
  the current limiter is intentionally in-process and health endpoints are exempt from disruptive categories.
  Redis or distributed enforcement remains pending.
- Covered request bodies are parsed through shared Zod schemas before service calls. Successful response
  objects are projected and parsed before serialization; legacy error codes remain available inside the
  new standard error envelope for client compatibility.
- Uncaught errors in `route()` are caught once in `createServer()`'s wrapper and mapped to
  `500 internal_error` (or controlled `400`/`404`/`409`/`503` persistence responses for known error types) — handlers do not need their own try/catch
  for unexpected errors, only for expected failure paths they want to report specifically.

## Services (all pure-ish modules, no framework coupling)

| Service | Responsibility | Depends on |
|---|---|---|
| `catalogService.js` | Website catalog listing/filtering/lookup over static + active admin custom devices, with custom capability metadata | `server/data/catalog.js`, `adminSettingsStore` |
| `estimateService.js` | Authoritative TRY estimate, validity/version metadata, admin per-device overrides, and safe custom-device handling | `adminSettingsStore` |
| `serviceAreaService.js` | Resolves a postcode, province code, city name, or lat/lng into a serviceable area | `server/data/serviceAreas.js`, `server/data/istanbulServicePolygons.js`, `adminSettingsStore` |
| `repairIssueService.js` | Customer-safe issue listing, stable-ID selection resolution, and canonical booking summaries | `adminSettingsStore`, `server/data/repairIssues.js` |
| `voiceService.js` | Voice-note/transcript → repair description + detected issues | Selected runtime settings adapter — see [gemini-voice.md](../integrations/gemini-voice.md) |
| `runtimePersistence.js` | Booking, tracking, staff, status/history, Repair Chat, and idempotency facade over selected repositories | `server/repositories/*`, transaction helper |
| `serviceAuth.js` | Separate service principal authentication, lifecycle orchestration, and scope checks | `postgresServiceIdentityRepository`, shared service contracts |
| `outboxDispatcher.js` | Starts the bounded Outbox scanner and Worker when explicitly enabled; aggregates safe internal delivery health | PostgreSQL Outbox repository, queue runtime, WhatsApp Adapter, recipient protector |
| `telegramAdminService.js` | Verifies Telegram Webhook secrets, exact User/Chat allow-lists, supported text updates, and bounded skeleton deduplication | Telegram Admin Adapter, process configuration |
| Telegram adapter/client | Maps official Telegram Bot API health, Webhook registration, and the fixed approved-Chat test message | native `fetch`, Telegram process configuration |
| `runtimeSettings.js` | Runtime-configurable settings over selected JSON/PostgreSQL settings repository | `adminSettingsStore` in JSON mode or settings repository in PostgreSQL mode |
| `bookingStore.js` | JSON compatibility booking CRUD over `storage/bookings.json` | none (fs only) — see [booking-store.md](booking-store.md) |
| `adminSettingsStore.js` | JSON compatibility settings over `storage/admin-settings.json` | none (fs only) — see [admin-settings-store.md](admin-settings-store.md) |

`server/createRuntime.js` is the explicit composition root. It constructs the selected repository bundle,
settings adapter, persistence facade, and service bundle; when the dispatcher is enabled it starts the
Worker before the scanner and closes the scanner before queue resources. No dependency-injection framework
is used.
`server/app.js` receives the runtime as a dependency, while the compatibility JSON runtime remains available
only through explicit configuration or test injection.

## Staff auth

P3-T01 implements PostgreSQL-backed staff authentication and RBAC in `app.js` through the
`staffAuth` service. Login verifies scrypt password hashes and creates an opaque hashed session cookie;
central permission middleware protects admin, technician, and staff-user routes. The authenticated principal
is the only source of actor identity for protected mutations. The JSON compatibility runtime receives an
unavailable auth service and fails closed rather than reverting to `STAFF_TOKEN` or open staff routes.

The implementation includes role/permission projections, final-admin protection, failed-login lockout,
session revocation/cleanup, same-site origin checks for credentialed mutations, and a minimal frontend login
surface. Service identities are now implemented separately from staff users: PostgreSQL stores explicit
scopes and credential hashes, service middleware creates a `principalType: "service"` principal, and
staff-only management routes support create/update/disable/scope/rotate/revoke operations. JSON mode
fails closed for service auth as well as staff auth. MFA/SSO, production provisioning, production
secret-platform binding and external rotation, AI Operations routes, Agent endpoint integration, and
broader operational monitoring remain pending. P3-T03's application injection boundary is implemented.

Service action attribution uses staff actor columns on the identity/credential lifecycle. Existing booking
status and assignment foreign keys remain human-staff-only because the current route table has no internal
Agent business endpoint; future service actions must introduce an explicit actor boundary rather than
reusing a staff ID.

## Testing

`server/tests/catalog.test.js` uses Node's built-in `node:test` + `assert/strict` against a real
`createServer()` instance on an ephemeral port without creating bookings or mutating storage. The broader
`server/tests/repair-issues.test.js` verifies the stable customer-safe issue contract, category filtering,
inactive-selection handling, and narrow legacy-label compatibility without modifying storage. The broader
`server/tests/pricing.test.js` uses the same safe harness for the estimate contract, validation, admin
override behavior, custom-device uncertainty, and source-level booking/frontend authority checks. The
broader `server/tests/api.test.js` suite uses the same harness and covers the existing booking, service-area,
and voice paths - see
[workflows/testing.md](../../workflows/testing.md). It redirects booking, idempotency, and settings
writes to fictional temporary JSON files, restores the default paths, and verifies the active runtime
storage checksums remain unchanged.

`server/tests/staff-auth.test.js` exercises scrypt verification, generic credential failures, lockout,
opaque-cookie sessions, RBAC, admin CRUD, final-admin protection, actor attribution, logout, and JSON
fail-closed behavior against an explicitly isolated PostgreSQL test database. `server/tests/service-identities.test.js`
exercises token format and location rejection, safe projections, scope enforcement, credential lifecycle,
rotation/revocation/expiry, disablement, restart persistence, CLI safeguards, and JSON fail-closed behavior
against another generated schema.

`server/tests/http-security.test.js` independently verifies production-like configuration rejection, exact
CORS/preflight behavior, trusted-proxy and host/protocol handling, security headers, `TRACE`/405 method
safety, body limits, rate-limit expiry/key bounds, 429 behavior, and HSTS under a trusted proxy.

`server/tests/secrets.test.js` exercises fictional-secret validation, safe settings references, legacy
plaintext detection, redaction, import handling, and the read-only audit/migration-plan tooling without
contacting providers or printing secret values.

`server/tests/db-json-import.test.js` covers the safe import boundary: fixed source loading, checksums,
external backup verification, transformations, duplicate/conflict blocking, report redaction, and apply
guards. PostgreSQL integration remains opt-in through the centralized fail-closed test-target helper and
generated schema lifecycle. `api-postgres.test.js` keeps database environment variables from implicitly
selecting PostgreSQL; `api-postgres-runtime.test.js` verifies the explicitly selected PostgreSQL runtime,
and `db-runtime-cutover.test.js` rehearses import-to-runtime and backup/restore behavior with fictional data.

P4-T06 adds `outbox-dispatcher.test.js` for configuration, opaque job payloads, lease/submission ordering,
outcome classification, scanner enqueue failure, and disabled lifecycle. Its isolated PostgreSQL suite
verifies canonical acceptance, duplicate no-op, PostgreSQL preservation when Redis enqueue fails, and
ambiguous-outcome quarantine with a synthetic Adapter. The dedicated Redis suite passes with zero skips
against an explicit disposable target and verifies real queue processing; these suites do not pair WAHA or
send a real message.

## Common mistakes to avoid

- Keep the shared Zod dependency and contract modules focused on boundary validation; do not add a second
  request/response schema system. Check `package.json` before assuming other packages are available.
- Don't write directly to `server/storage/*.json` from a new code path — always go through
  `bookingStore.js` / `adminSettingsStore.js` so reads stay consistent (they re-read the file on every
  call; there is no in-memory cache to invalidate, but also no locking — concurrent writes can race).
- Don't bypass the centralized HTTP security boundary with route-specific CORS reflection, permissive
  forwarding-header parsing, unbounded body parsing, or raw rate-limit keys. Use the validated runtime
  configuration and request helpers so public and staff credential policies stay consistent.
- Don't put provider values in settings, diagnostics, or logs. Use the central environment/platform
  injection boundary and expose only safe configured/source/reference metadata.
