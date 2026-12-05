---
type: System Overview
title: AtaProject System Overview
description: How the React frontend and Node.js backend are structured and communicate.
resource: ../../
tags: [architecture, system-overview]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: app-tsx
    resource: ../../src/App.tsx
    title: App shell and view switch
  - id: server-app-js
    resource: ../../server/app.js
    title: Backend HTTP router
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: Validated HTTP transport and abuse-control configuration
  - id: client-address
    resource: ../../server/security/clientAddress.js
    title: Trusted-proxy and effective protocol validation
  - id: rate-limiter
    resource: ../../server/security/rateLimiter.js
    title: Bounded in-process category rate limiter
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: HTTP transport security contract
  - id: http-security-test
    resource: ../../server/tests/http-security.test.js
    title: Focused HTTP security boundary tests
  - id: catalog-data
    resource: ../../server/data/catalog.js
    title: Backend-owned website device catalog records
  - id: catalog-service
    resource: ../../server/services/catalogService.js
    title: Catalog listing and validation service
  - id: catalog-client
    resource: ../../src/api/client.ts
    title: Frontend Core API client and catalog types
  - id: catalog-step1
    resource: ../../src/components/Step1DeviceIssue.tsx
    title: Customer catalog picker and visible API failure handling
  - id: catalog-admin
    resource: ../../src/components/dashboard/AdminControlPanel.tsx
    title: Staff catalog consumer
  - id: estimate-service
    resource: ../../server/services/estimateService.js
    title: Core API authoritative estimator and pricing contract metadata
  - id: booking-context
    resource: ../../src/context/BookingContext.tsx
    title: Frontend API-driven estimate state and submit gate
  - id: booking-idempotency-store
    resource: ../../server/services/bookingIdempotencyStore.js
    title: Same-process booking idempotency reservation and replay store
  - id: booking-fingerprint
    resource: ../../server/services/bookingFingerprint.js
    title: Canonical booking request fingerprinting
  - id: idempotency-test
    resource: ../../server/tests/idempotency.test.js
    title: Isolated booking idempotency integration tests
  - id: booking-submission-test
    resource: ../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: pricing-test
    resource: ../../server/tests/pricing.test.js
    title: Safe pricing authority contract tests
  - id: repair-issues-data
    resource: ../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../server/services/repairIssueService.js
    title: Customer-safe taxonomy projection and compatibility resolution
  - id: repair-issue-client
    resource: ../../src/api/client.ts
    title: Frontend repair-issue API types, fetch, and localization helper
  - id: repair-issue-test
    resource: ../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract tests
  - id: test-safety
    resource: ../../server/db/testSafety.js
    title: Fail-closed PostgreSQL test-target and destructive-operation guards
  - id: test-database
    resource: ../../server/db/testDatabase.js
    title: Generated-schema PostgreSQL test lifecycle and cleanup
  - id: test-storage
    resource: ../../server/db/testStorage.js
    title: Protected runtime JSON and temporary fixture storage helper
  - id: test-runbook
    resource: ../../server/db/TEST_DATABASE.md
    title: PostgreSQL test isolation and migration recovery runbook
  - id: runtime-composition
    resource: ../../server/createRuntime.js
    title: Explicit JSON/PostgreSQL runtime composition root
  - id: runtime-persistence
    resource: ../../server/services/runtimePersistence.js
    title: Runtime persistence facade and PostgreSQL booking transactions
  - id: runtime-cutover
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: runtime-api-test
    resource: ../../server/tests/api-postgres-runtime.test.js
    title: Isolated PostgreSQL runtime API verification
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central private provider-secret injection and validation
  - id: redaction
    resource: ../../server/security/redaction.js
    title: Secret and diagnostic redaction boundary
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Secret classification and migration boundary
  - id: secret-test
    resource: ../../server/tests/secrets.test.js
    title: Secret boundary and audit tests
  - id: api-contracts
    resource: ../../docs/API_CONTRACTS.md
    title: Backend architecture diagram and endpoint contracts
  - id: adr-001
    resource: ../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md
    title: Accepted direction for PostgreSQL production persistence
  - id: adr-002
    resource: ../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted direction for Core API authority
  - id: adr-003
    resource: ../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted direction for future Agent runtime boundary
  - id: adr-004
    resource: ../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted direction for Redis/BullMQ asynchronous processing
  - id: adr-005
    resource: ../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted direction for WAHA WhatsApp pilot adapter
  - id: adr-006
    resource: ../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted direction for Telegram escalation tickets
  - id: adr-007
    resource: ../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted direction for explicit LangGraph StateGraph orchestration
  - id: adr-008
    resource: ../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted direction for LangSmith observability and redaction
  - id: adr-009
    resource: ../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted direction for staff auth and service identities
  - id: adr-010
    resource: ../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: adr-011
    resource: ../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md
    title: Accepted direction for PostgreSQL access and migrations
  - id: adr-012
    resource: ../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md
    title: Accepted WhatsApp unlinked-first identity policy
  - id: agent-foundation-doc
    resource: ../../docs/architecture/langgraph-foundation.md
    title: P5-T01 LangGraph foundation architecture and boundary
  - id: agent-foundation
    resource: ../../agent/src/graph/graph.js
    title: Deterministic P5-T01 StateGraph
  - id: agent-checkpointer
    resource: ../../agent/src/checkpoint/createCheckpointer.js
    title: PostgreSQL Agent checkpoint lifecycle and namespace boundary
  - id: agent-tests
    resource: ../../agent/tests/checkpoint-postgres.integration.test.js
    title: Real isolated PostgreSQL Agent checkpoint verification
  - id: knowledge-gateway
    resource: components/approved-knowledge-gateway.md
    title: P5-T01A approved knowledge and policy gateway boundary
  - id: knowledge-service
    resource: ../../server/services/knowledgeService.js
    title: Transactional knowledge lifecycle and customer-safe retrieval
  - id: knowledge-migration
    resource: ../../server/db/migrations/0011_approved_knowledge_gateway.sql
    title: Additive knowledge and audit schema migration
  - id: knowledge-tests
    resource: ../../server/tests/knowledge-gateway.test.js
    title: Knowledge lifecycle, visibility, audit, and concurrency tests
  - id: multimodal-contracts
    resource: components/multimodal-message-contracts.md
    title: P5-T01B normalized multimodal message contract boundary
  - id: multimodal-runtime-contract
    resource: ../../shared/contracts/multimodal.js
    title: Strict NormalizedTurn and TurnPart runtime contracts
  - id: multimodal-normalizer
    resource: ../../server/services/multimodalMessageNormalizer.js
    title: Repository-safe persisted inbound message normalizer
  - id: multimodal-tests
    resource: ../../server/tests/multimodal-message-contracts.test.js
    title: Multimodal contract and security tests
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-auth-service
    resource: ../../server/security/staffAuth.js
    title: PostgreSQL staff authentication and session service
  - id: staff-permissions
    resource: ../../server/security/permissions.js
    title: Central staff role and permission registry
  - id: staff-auth-migration
    resource: ../../server/db/migrations/0004_staff_authentication.sql
    title: Staff authentication schema migration
  - id: staff-auth-test
    resource: ../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC tests
  - id: service-identity-docs
    resource: ../../server/security/SERVICE_IDENTITIES.md
    title: Implemented scoped service identity and credential boundary
  - id: service-auth
    resource: ../../server/security/serviceAuth.js
    title: Service principal authentication and scope middleware helpers
  - id: service-identity-repository
    resource: ../../server/repositories/postgres/postgresServiceIdentityRepository.js
    title: PostgreSQL service identity and credential lifecycle repository
  - id: service-identity-migration
    resource: ../../server/db/migrations/0005_service_identities.sql
    title: Service identity schema migration
  - id: service-identity-test
    resource: ../../server/tests/service-identities.test.js
    title: Isolated service identity lifecycle and authorization tests
  - id: database-readme
    resource: ../../server/db/README.md
    title: PostgreSQL migration and cutover boundary
  - id: json-import
    resource: ../../server/db/JSON_IMPORT.md
    title: Guarded JSON-to-PostgreSQL import contract
  - id: database-runner
    resource: ../../server/db/migrationRunner.js
    title: Versioned migration runner and advisory lock
  - id: repository-readme
    resource: ../../server/repositories/README.md
    title: Repository interfaces, implementations, and cutover boundary
  - id: messaging-persistence
    resource: ../../docs/architecture/messaging-persistence.md
    title: P4-T02 messaging persistence foundation and boundaries
  - id: messaging-migration
    resource: ../../server/db/migrations/0006_messaging_persistence.sql
    title: Additive messaging schema migration
  - id: unlinked-messaging-migration
    resource: ../../server/db/migrations/0007_unlinked_messaging_identity.sql
    title: Nullable unlinked WhatsApp ownership migration
  - id: delivery-safety-migration
    resource: ../../server/db/migrations/0008_outbound_delivery_prerequisites.sql
    title: Protected recipient and Outbox delivery-safety migration
  - id: messaging-test
    resource: ../../server/tests/db-messaging.test.js
    title: Messaging persistence integration tests
  - id: delivery-safety-test
    resource: ../../server/tests/outbox-delivery-safety.test.js
    title: Outbox delivery-safety integration tests
  - id: whatsapp-ingress
    resource: ../../server/services/whatsappIngressService.js
    title: Authenticated persist-first WhatsApp ingress service
  - id: whatsapp-ingress-test
    resource: ../../server/tests/whatsapp-ingress.test.js
    title: Synthetic WhatsApp ingress integration tests
  - id: recipient-target-protector
    resource: ../../server/security/recipientTargetProtector.js
    title: AES-256-GCM protected WhatsApp recipient-target service
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Validated protected recipient-target configuration
  - id: recipient-target-test
    resource: ../../server/tests/recipient-target-protector.test.js
    title: Protected recipient-target unit tests
  - id: outbox-dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: outbox-dispatcher-config
    resource: ../../server/config/outboxDispatcher.js
    title: Validated Outbox dispatcher configuration
  - id: outbox-delivery-service
    resource: ../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: outbox-scanner
    resource: ../../server/services/outboxScanner.js
    title: Bounded Outbox scanner and opaque queue producer
  - id: outbox-worker
    resource: ../../server/workers/outboxDeliveryWorker.js
    title: Outbox Worker delegation boundary
  - id: outbox-dispatcher-test
    resource: ../../server/tests/outbox-dispatcher.test.js
    title: Outbox dispatcher unit and queue contract tests
  - id: outbox-dispatcher-postgres-test
    resource: ../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher tests
  - id: outbox-dispatcher-redis-test
    resource: ../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher tests
  - id: inbound-contract
    resource: ../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted normalized inbound identity context contract
  - id: identity-threat-analysis
    resource: ../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: repository-factory
    resource: ../../server/repositories/index.js
    title: JSON and PostgreSQL repository bundle factories
  - id: transaction-helper
    resource: ../../server/db/transaction.js
    title: Explicit PostgreSQL transaction helper
  - id: contracts-index
    resource: ../../docs/architecture/contracts/README.md
    title: Accepted conceptual contract index
  - id: shared-contract-runtime
    resource: ../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-types
    resource: ../../shared/contracts/index.d.ts
    title: Shared API contract type declarations
  - id: shared-contract-test
    resource: ../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: package-json
    resource: ../../package.json
    title: Root package manifest and runtime dependencies including BullMQ
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-runtime
    resource: ../../server/queues/runtime.js
    title: Explicit queue runtime lifecycle and safe operational health
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ foundation runbook and limits
  - id: queue-tests
    resource: ../../server/tests/queue-foundation.test.js
    title: Queue foundation unit tests
  - id: queue-integration-tests
    resource: ../../server/tests/queue-redis.integration.test.js
    title: Safe isolated Redis integration tests
  - id: conversation-ordering-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: P4-T08 conversation-ordering architecture and verification boundary
  - id: conversation-ordering-migration
    resource: ../../server/db/migrations/0009_conversation_processing.sql
    title: Durable conversation-processing schema
  - id: conversation-ordering-service
    resource: ../../server/services/conversationProcessing.js
    title: Conversation lock, debounce, batch, and placeholder processing service
  - id: conversation-ordering-tests
    resource: ../../server/tests/conversation-ordering.test.js
    title: Conversation-ordering PostgreSQL and Redis verification
  - id: threat-model
    resource: ../../docs/security/threat-model/README.md
    title: Accepted baseline system threat model
  - id: delivery-plan
    resource: ../../docs/delivery/README.md
    title: Accepted delivery and environment baseline
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: P4-T03 local WAHA deployment foundation and boundary
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: Digest-pinned localhost-only WAHA Compose service
  - id: waha-health-probe
    resource: ../../infra/scripts/check-waha-health.mjs
    title: Authenticated WAHA health and session probe
  - id: waha-config-test
    resource: ../../infra/tests/waha-config.test.mjs
    title: Safe static WAHA deployment configuration tests
  - id: whatsapp-adapter-docs
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: P4-T04 WhatsApp adapter boundary and workflow limits
  - id: whatsapp-adapter
    resource: ../../server/integrations/whatsapp/adapter.js
    title: Replaceable WAHA WEBJS adapter implementation
  - id: whatsapp-client
    resource: ../../server/integrations/whatsapp/wahaClient.js
    title: Bounded native-fetch WAHA client
  - id: whatsapp-config
    resource: ../../server/config/whatsapp.js
    title: Validated WAHA adapter configuration
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic adapter boundary and health tests
  - id: telegram-admin-bot
    resource: components/telegram-admin-bot.md
    title: P4-T07 Telegram admin skeleton component boundary
  - id: telegram-adapter
    resource: ../../server/integrations/telegram/adapter.js
    title: Telegram admin adapter
  - id: telegram-service
    resource: ../../server/services/telegramAdminService.js
    title: Telegram admin Webhook service
  - id: telegram-test
    resource: ../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin verification
  - id: escalation-answer-delivery-component
    resource: components/escalation-customer-answer-delivery.md
    title: P7-T06 background customer answer delivery component boundary
  - id: escalation-answer-delivery-service
    resource: ../../server/services/escalationAnswerDeliveryService.js
    title: P7-T06 server-owned answer scheduling and completion service
  - id: escalation-answer-delivery-tests
    resource: ../../server/tests/escalation-answer-delivery-postgres.integration.test.js
    title: P7-T06 isolated PostgreSQL delivery evidence
  - id: escalation-pending-follow-up-component
    resource: components/escalation-pending-follow-up.md
    title: P7-T07 pending follow-up component boundary
  - id: escalation-pending-follow-up-service
    resource: ../../server/services/escalationPendingFollowUpService.js
    title: P7-T07 server-owned follow-up decision service
  - id: escalation-pending-follow-up-contract
    resource: ../../shared/contracts/escalationFollowUp.js
    title: P7-T07 strict follow-up contract
  - id: escalation-queue-component
    resource: components/escalation-dashboard-queue.md
    title: P7-T09 read-only escalation queue component boundary
  - id: escalation-queue-doc
    resource: ../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 queue projection and staff API boundary
  - id: escalation-queue-service
    resource: ../../server/services/escalationQueueService.js
    title: P7-T09 cursor-bound queue projection service
  - id: escalation-queue-repository
    resource: ../../server/repositories/postgres/postgresEscalationQueueRepository.js
    title: P7-T09 PostgreSQL queue read model
  - id: escalation-queue-tests
    resource: ../../server/tests/escalation-queue-postgres.integration.test.js
    title: P7-T09 isolated PostgreSQL queue evidence
  - id: media-processing-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: P5-T01C secure media-processing foundation
  - id: media-processing-component
    resource: components/media-processing.md
    title: P5-T01C media-processing component record
  - id: media-processing-migration
    resource: ../../server/db/migrations/0012_media_processing_foundation.sql
    title: P5-T01C additive media-processing schema
  - id: media-processing-service
    resource: ../../server/services/mediaProcessingService.js
    title: PostgreSQL-authoritative media-processing service
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware turn assembly boundary
  - id: turn-assembly-component
    resource: components/turn-assembly.md
    title: P5-T01D turn-assembly component record
  - id: turn-assembly-migration
    resource: ../../server/db/migrations/0013_presence_aware_turn_assembly.sql
    title: Additive normalized-turn and presence schema
  - id: turn-assembly-service
    resource: ../../server/services/turnAssembly.js
    title: PostgreSQL-authoritative normalized-turn assembly service
  - id: turn-assembly-tests
    resource: ../../server/tests/turn-assembly-postgres.test.js
    title: Isolated PostgreSQL turn-assembly verification
  - id: agent-tool-gateway-doc
    resource: ../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 Tool Gateway architecture and boundaries
  - id: agent-tool-gateway-component
    resource: components/agent-tool-gateway.md
    title: P5-T02 Tool Gateway component record
  - id: agent-tool-gateway-core
    resource: ../../server/services/agentToolCoreService.js
    title: Customer-safe Core API Agent tool service boundary
  - id: agent-tool-gateway-tests
    resource: ../../agent/tests/tool-gateway-core-api.integration.test.js
    title: Isolated PostgreSQL Agent tool integration verification
  - id: intent-classifier
    resource: components/intent-classifier.md
    title: P5-T03 bounded intent classifier component
  - id: intent-classifier-runtime
    resource: ../../agent/src/classification/classifier.js
    title: Standalone classifier orchestration and safe fallback
  - id: master-plan
    resource: ../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
---

## Shape

Two application processes plus a separately testable foundation module with a shared contract source:

1. **Frontend** — a Vite-built React SPA (`npm run dev`, default `http://localhost:5173`). Single entry
   point [`src/main.tsx`](/src/main.tsx) → [`src/App.tsx`](/src/App.tsx). No URL-based router; views are
   an in-memory state switch (`landing` | `booking` | `tracking` | `dashboard`) backed by browser history
   for the Back button. See [components/frontend-app.md](components/frontend-app.md).
2. **Backend** — a Node `http` server with shared Zod runtime validation (`npm run server`, default
   `http://127.0.0.1:8787`). One router file, [`server/app.js`](/server/app.js), dispatches to service
   modules under `server/services/`. See [components/backend-api-server.md](components/backend-api-server.md).
3. **Agent foundation** — the `agent/` module exports the production-disabled P5-T01 deterministic
   LangGraph graph. It is separately testable and later-startable, but is not imported by the Core API,
   not invoked by Phase 4 workers, and has no model, tool, channel, or customer-response behavior.

The frontend talks to the backend exclusively via `fetch` through
[`src/api/client.ts`](/src/api/client.ts) (`VITE_API_BASE_URL`, default `http://localhost:8787/api`).
There is no server-side rendering or shared frontend/backend process. Request/response JSON over HTTP
remains the only frontend/Core API integration surface. P4-T01 adds an internal Redis/BullMQ operational
queue foundation and P4-T06 adds a disabled-by-default `outbound-dispatch` producer/Worker path whose jobs
contain only `{ outboxId }`. The dispatcher is connected to PostgreSQL and the Adapter only after durable
claim and submission-start transitions. P4-T03 adds an independently started local WAHA container on a
localhost-only port, P4-T04 adds the separate adapter client/normalizer, and P4-T08 adds a disabled-by-default
`conversation-processing` producer/Worker path whose jobs contain only `{ conversationId }`. The P4-T08
wake-up is requested only after a PostgreSQL ingress transaction commits; it does not create a frontend
integration surface or customer-facing behavior.

The Core API now wraps that integration surface in a centralized HTTP security boundary. P3-T04 implements
exact-origin CORS and preflight handling, credentials only for approved staff/admin cookie routes, trusted
proxy/Host/protocol validation, production-like HTTPS enforcement, opt-in HSTS, security headers/CSP,
bounded headers and endpoint-specific bodies, safe method handling, and in-process category rate limits.
The application-side limiter is not distributed, and real reverse-proxy/TLS provisioning, edge/WAF controls,
and shared counters remain deployment/operations work.

## Component map

```mermaid
flowchart TB
  subgraph Frontend [src/ — React SPA]
    App[App.tsx shell] --> Nav[NavigationContext]
    App --> Locale[LocaleContext]
    App --> Booking[BookingContext]
    Nav --> Landing[LandingPage]
    Nav --> Wizard[Booking wizard: Step1/2/3 + SuccessScreen]
    Nav --> Tracking[RepairTrackingPage]
    Nav --> Dashboard[DashboardPage: AdminPanel + TechnicianPanel]
    Wizard --> Client[api/client.ts]
    Tracking --> Client
    Dashboard --> Client
  end

  subgraph Backend [server/ — Node http API]
    Router[app.js router] --> CatalogSvc[catalogService]
    Router --> EstimateSvc[estimateService]
    Router --> AreaSvc[serviceAreaService]
    Router --> VoiceSvc[voiceService]
    Router --> TelegramAdmin[Telegram admin Webhook]
    Router --> Runtime[createRuntime composition root]
    Runtime --> Services[runtime services + settings adapter]
    Services --> KnowledgeSvc[approved knowledge service/gateway]
    Runtime --> RepositoryBoundary[repository bundle]
    RepositoryBoundary --> KnowledgePG[knowledge + audit PostgreSQL tables]
    Services --> TelegramService[telegramAdminService + adapter]
  end

  Client -- "fetch /api/*" --> Router
  RepositoryBoundary --> RepositoryPG[PostgreSQL repositories]
  RepositoryBoundary -. "explicit dev/test/rollback" .-> JSON[(JSON compatibility stores)]
  MigrationRunner[server/db/migrate.js] -. "deployment-controlled only" .-> Postgres[(PostgreSQL schema)]
  VoiceSvc -.-> Gemini[(Gemini API)]
  VoiceSvc -.-> OpenAI[(OpenAI API, fallback)]
  TelegramService -.-> TelegramAPI[(Official Telegram Bot API)]
```

## Why this split

`README.md` and `docs/API_CONTRACTS.md` establish an explicit ownership boundary: `src/` is
Claude-owned frontend work, `server/` is independent backend work, and the two must only interact through
the documented `/api/*` JSON contract — never by reaching into each other's internals. Preserve this
boundary; see [conventions/coding.md](../conventions/coding.md).

## Implemented catalog authority

P1-T01 implements and verifies the catalog portion of the Core API boundary. The customer Step 1 picker
and staff pricing selector load catalog records through `src/api/client.ts` from
`GET /api/devices?category=all`. `catalogService` owns the static website catalog plus active persisted
custom entries, returns customer-safe metadata, and supports category/brand/query filtering. Known
selections carry a backend `deviceId`; estimate and booking requests validate that ID and any supplied
labels. An explicit `Other` selection omits the known ID and sends bounded untrusted brand/model text.

The frontend no longer maintains an independent production device catalog. API failure is visible in the
picker and does not silently substitute the removed static catalog. The repair-issue taxonomy follows the
same boundary after P1-T03: Step 1 loads active backend-owned records, stores stable IDs, renders backend
translations, and shows a visible taxonomy error instead of restoring a hardcoded issue list. The
  P1-T04 removes the browser-only booking fallback. P1-T06 adds same-process idempotency, canonical
  fingerprinting, conflict handling, and uncertain-outcome replay; booking failure remains visible and
  retryable, and the success screen is entered only after a valid Core API confirmation with a
  backend-generated reference.

## Implemented pricing authority (P1-T02)

The Core API now owns the production estimate path. `POST /api/estimates` validates the device, repair
issue IDs, and service method, then uses the configured backend repair issues, device tiers, service fees,
and admin price overrides to return TRY `minPrice`/`maxPrice`, `estimatedMinutes`, customer-safe issue
summaries, assumptions, warnings, a pricing-rule version, a bounded `validUntil`, and an explicit
`manualAssessmentRequired` flag. Custom devices receive no guessed price unless complete device-specific
overrides exist.

The booking wizard calls this endpoint through the existing API client, displays the returned currency,
and blocks submission until the current estimate request is ready. `POST /api/bookings` recomputes the
estimate from the validated request and does not trust or persist a client-supplied estimate. Stable
repair-issue IDs are resolved against the backend taxonomy; the exact legacy `other` label is accepted only
by a narrow server compatibility adapter and resolves to `diagnostics`. P1-T04 removes the browser mock
booking fallback, validates the Core API response, and keeps failed submissions on the form for retry.

## Repair-issue taxonomy authority (P1-T03)

`server/data/repairIssues.js` is the backend seed for the known taxonomy. Each known issue has a stable ID,
canonical English label, existing Turkish translation, explicit `active` state, supported device categories,
pricing key, display order, and safe icon metadata. `adminSettingsStore` enriches legacy persisted records
with these fields without rewriting storage. `repairIssueService` exposes only active customer-safe records
through `GET /api/repair-issues`, optionally filtered by `deviceCategory`.

Estimate and booking boundaries resolve issue IDs server-side, reject unknown or inactive issues for new
operations, enforce supported device categories, and derive canonical booking issue summaries instead of
trusting client labels. Existing stored bookings remain readable because no historical data migration occurs.
Bounded customer `description` text is intake context for a custom/unlisted problem; it never inserts a new
taxonomy entry or receives a fabricated precise price. The frontend uses the API response for selectors and
all issue summaries; no production issue list or translation map remains in `src/`.

## Accepted direction; implementation status mixed

Twelve ADRs now define the architecture direction; implementation status is tracked explicitly below:

- [ADR-001](../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md) selects
  PostgreSQL as durable production persistence. The runtime can now select PostgreSQL explicitly; JSON
  remains an explicit development/test/rollback compatibility mode and no production data cutover has
  been executed.
- [ADR-002](../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) makes the Core API and
  its authoritative persistence the source of truth for catalog, pricing, booking references, repair
  status, service-area decisions, and customer-safe booking projections. Catalog and estimate/booking-price
  authority plus the repair-issue taxonomy boundary are implemented; PostgreSQL runtime persistence is
  implemented behind the composition root, while production data import/cutover and other business-data
  migrations remain pending.
- [ADR-003](../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md) requires the future
  conversational Agent to run as a separately started runtime inside the monorepo, not inside the
  frontend or unrestricted Core API request handlers.
- [ADR-004](../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md) selects
  Redis and BullMQ for future operational queues, retries, delayed work, worker coordination, and
  dead-letter workflows. PostgreSQL remains authoritative for business records and idempotency. P4-T01
  implements validated configuration, environment-namespaced queue creation, bounded retry/failed-job
  retention defaults, explicit Redis lifecycle, internal health, and graceful shutdown integration.
- [ADR-005](../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md) selects WAHA Core
  with WEBJS for the initial WhatsApp pilot behind a replaceable, channel-neutral adapter boundary.
- [ADR-006](../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md) selects
  durable escalation tickets, with Telegram as the initial non-authoritative admin notification and reply
  channel.
- [ADR-007](../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md) selects an
  explicit typed LangGraph StateGraph with deterministic routing for future customer orchestration.
- [ADR-008](../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md) selects LangSmith
  observability and evaluation only after application-side privacy filtering; local audit remains
  mandatory and authoritative.
- [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md) requires
  individual staff identities, server-side RBAC, and separate scoped service identities. P3-T01 implements
  the individual staff and RBAC portion for the PostgreSQL runtime; P3-T02 implements PostgreSQL service
  identity storage, scoped bearer authentication, credential lifecycle, staff-only management, and JSON
  fail-closed behavior. No Agent/internal business endpoint consumes the service boundary yet.
- [ADR-010](../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md) requires durable
  inbox/outbox records with database-enforced idempotency for future channel and Agent side effects.
- [ADR-011](../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md) selects
  direct `pg` behind repository interfaces, SQL-first versioned migrations, and explicit transaction
  boundaries. The `pg` dependency, guarded runner, migration metadata, checksums, lock, initial schema,
  repository implementations, JSON adapters, transaction helper, and runtime repository composition are
  implemented. Production data import, hosting, and cutover execution remain pending.
- [ADR-012](../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
  accepts unlinked direct WhatsApp identities and conversations for first contact. Customer linkage requires
  explicit verification evidence or an audited staff-assisted action; group chats remain outside the initial
  customer workflow. Migration 0007, nullable repository support, and the authenticated persist-first ingress
  implementation are complete; verification handoff and customer linking remain pending.

P4-T03 implements only a local WAHA/WEBJS Compose foundation with digest pinning, localhost binding,
secret injection, named session persistence, and bounded container health/resource controls. P4-T04 adds a
separate replaceable adapter for text, approved event normalization, acknowledgements, and read-only
health. P4-T05 connects the adapter to a private raw-body-authenticated webhook and PostgreSQL persistence
for supported events; it does not pair WAHA to a real account or create customer links.
P4-T02 and migration 0007 provide the PostgreSQL persistence foundation for channel identities,
conversations, messages, inbound events, and outbox records, including unlinked direct first contact.
P4-T06A adds migration 0008, AES-256-GCM protected direct WhatsApp recipient targets, authenticated ingress
refresh, canonical outbound-message enforcement, explicit Outbox leases/send phases, and deterministic stale
recovery primitives. P4-T06 adds the scanner, opaque queue handoff, delivery Worker, canonical validation,
protected-target decryption, submission boundary, outcome handling, and internal dispatcher health. Its
dedicated Redis/BullMQ suite passes against a disposable local target, including real queue processing,
competing Workers, retry/exhaustion, stale recovery, namespace cleanup, and stop/start recovery; a hard
stop requires a fresh queue runtime and dispatcher restart. P4-T08 adds migration 0009, the PostgreSQL
conversation batch/membership repository, a token-owned Redis lock, bounded debounce/max-wait, an opaque
conversation-processing Worker, and post-commit ingress wake-up. Its focused suite passes 9/9 with zero
skips against disposable PostgreSQL and Redis targets; a Redis hard stop requires a fresh queue runtime and
service restart. The current processor is a `ready_for_agent` placeholder. P5-T01 adds a read-only
foundation graph boundary and PostgreSQL checkpoint module without production routing. Telegram escalation
ticket workflows, Agent workers, production operation, and live customer activation remain pending. P4-T07 adds the disabled-by-default
Telegram admin skeleton with a secret-authenticated Webhook, exact User/Chat allow-lists, safe decimal IDs,
provider health, and an explicit fixed-Chat test command; it does not add escalation tickets, Agent behavior,
Redis/Outbox work, or Phase 7 behavior. Its live operator gate passed `getMe`, `getWebhookInfo`, and one
fixed non-PII test message with returned-Chat allow-list validation; no public Webhook was registered and no
inbound Telegram Update was tested. P7-T01 through P7-T05 add the durable ticket, policy, deduplication,
Telegram notification, and authorized admin-answer boundaries. P7-T06 adds a disabled-by-default background
customer-answer boundary that resolves the current trusted WhatsApp identity server-side, creates one existing
PostgreSQL Outbox intent per accepted answer, and completes only after the existing dispatcher records provider
acceptance. P7-T07 consumes reused-ticket evidence and emits a fixed EN/TR follow-up directive from the
current conversation-owned lifecycle state without changing the ticket, resending Telegram, or creating a
duplicate Outbox row. P7-T08 adds the disabled-by-default PostgreSQL-authoritative reminder/expiry/business-
hours policy with bounded reminder occurrences, injected-clock/DST handling, and state-machine-mediated
expiry. P7-T09 now adds the PostgreSQL-authoritative, read-only staff escalation queue API foundation.
Phase 7 acceptance is complete; global routing, live customer activation, dashboard UI, and production
operations remain pending.
P4-T01 does not provision a persistent Redis service or implement messaging behavior. Its unit suite and
23-case Redis integration suite are verified against a disposable localhost-only pinned Redis instance;
this does not cover production provisioning or multi-instance deployment. P3-T01 now implements PostgreSQL staff users, scrypt passwords, opaque database sessions,
central RBAC, protected staff routes, authenticated actor attribution, final-admin protection, and a
permission-aware dashboard login. P3-T02 implements separate service identities, hashed credentials,
scoped middleware, management routes, lifecycle controls, and isolated verification; P3-T03 implements
central provider-secret injection, plaintext settings prevention, redacted diagnostics, and read-only
secret auditing. Future Agent endpoint integration, LangGraph, LangSmith, inbox/outbox tables, production
secret-platform binding, and external provider rotation remain pending. The JSON runtime remains an
explicit compatibility mode and fails closed for protected staff and service operations because it has no
credential stores.

## Secret injection boundary (P3-T03)

Provider values are private runtime inputs resolved by `server/config/secrets.js` from explicitly injected
`GEMINI_API_KEY` or `OPENAI_API_KEY` values. `server/createRuntime.js` passes the non-enumerable secret
provider to the voice/model services; JSON and PostgreSQL settings may retain only validated reference names
and never resolve or return provider values. Staff settings expose configured/source/reference metadata, and
the shared error/log boundaries redact provider-shaped values, authorization headers, credentials in URLs,
and secret-like fields. The repository scanner and migration-plan command report paths and classifications
without values. Deployment-platform injection, rotation, and incident response are operator work; no
provider platform was contacted by this implementation.

## Repository persistence boundary (P2-T03/P2-T06/P4-T02)

P2-T03 implements a reviewable persistence boundary. The repository interfaces cover bookings,
channel-neutral messages, admin settings, booking idempotency, staff users/sessions, and service
identities/credentials; PostgreSQL implementations use explicit columns, parameterized values, row mappers,
stable errors, and transaction contexts. P2-T06 adds the composition root and runtime facade:
`server/app.js` consumes services backed by the explicitly selected repository bundle. PostgreSQL mode
covers booking, tracking, staff views, status/history, website Repair Chat, settings, idempotency, and
service identity lifecycle/authentication without JSON fallback or dual writes. P3-T02 records staff actor
IDs on service administration but leaves future service business-action attribution to a later internal API
contract. P4-T02 adds PostgreSQL repositories for channel identities, conversations, channel-neutral
messages, inbound events, and outbox records; JSON mode fails closed for those operations. P2-T04 remains
an explicit one-time validated import operation. Production data cutover and deployment remain pending.

## Shared API contract boundary (P1-T05)

The current Core API boundary uses the browser/Node-safe modules in
[`shared/contracts/index.js`](../../shared/contracts/index.js), with frontend type declarations in
[`shared/contracts/index.d.ts`](../../shared/contracts/index.d.ts). `server/app.js` validates covered
request inputs and response projections; `src/api/client.ts` validates parsed JSON on the frontend. The
  same allow-listed public and staff shapes cover catalog, taxonomy, estimates, bookings, tracking/chat,
  service areas, voice summaries, health, standard errors, and the idempotency-key primitive. This is
  **Implemented** and **Verified** by
the focused contract suite and frontend build.

## Accepted conceptual contracts, runtime implementation pending

[Shared contracts](../../docs/architecture/contracts/README.md) define the version 1 conceptual shapes
that later runtime schemas must implement: inbound and outbound channel messages, booking drafts, Tool
Gateway requests/results, the error envelope, escalation ticket state, and normalized health status.
They preserve the accepted ADR boundaries: Core API authority, PostgreSQL authority, outbox-only channel
delivery, customer-safe Agent tools, durable escalation tickets, and non-authoritative Redis, Telegram,
LangSmith, Agent memory, and frontend preview values. P1-T05 implements only the current HTTP API
contract layer; future Agent/tool/draft/message schemas, tables, workers, and readiness behavior remain
implementation pending.

## Phase 5 Agent foundation and multimodal contract boundary

Phase 4 is Complete. P5-T01 and the backend portion of P5-T01A are Complete and Phase 5 is In progress. The foundation graph is local,
deterministic, model-free, production-disabled, and reads only PostgreSQL `ready_for_agent` batches through
a narrow adapter. It uses graph version `ifixnow-customer-agent-foundation-v1`, derives opaque
`conv_<conversation UUID>` thread IDs, and persists operational checkpoints in a dedicated PostgreSQL
schema/namespace. It does not invoke automatically from Phase 4, write business tables, or produce replies.

P5-T01A implements the PostgreSQL-backed, staff-authorized, versioned knowledge lifecycle and a read-only
customer-safe approved-guidance gateway. It uses exact `en`/`tr` locale matching, trusted effective/expiry
windows, immutable-after-review versions, and same-transaction audit attribution. It does not seed business
content, duplicate catalog/pricing/coverage truth, expose internal notes, or connect the gateway to the
production-disabled Agent graph. P5-T01B provides the strict, model-free `NormalizedTurn`/`TurnPart`
contract and repository-safe normalizer. P5-T01C now adds the disabled-by-default, PostgreSQL-authoritative
media asset/job/result foundation: persist-first media records, opaque queue payloads, bounded provider
download/storage validation, deterministic fakes, retry/dead-letter/quarantine, and explicit retention and
deletion services. P5-T01D now adds a separate disabled-by-default normalized-turn assembler using migration
0013, PostgreSQL-owned membership/deadlines, optional advisory WAHA presence hints, and the opaque
`turn-assembly` queue. The WAHA media-download implementation, production media providers, live WAHA
presence verification, and Agent consumer remain pending. P5-T02 adds a disabled-by-default fixed Tool
Gateway under `agent/src/tools/` and authenticated `/api/internal/agent-tools/` routes. It exposes only
six customer-safe operations, reuses existing Core API services, enforces service scopes and trusted
booking confirmation/idempotency, and returns strict safe projections. It is independently testable but
is not registered with this foundation graph, does not select tools, and does not generate replies.

P5-T03 adds a separate strict five-intent classifier over finalized normalized turns. It preserves ordered
safe content, marks generated media text as untrusted, applies deterministic rules and unknown fallback, and
has no persistence or model provider call. It is not registered with this foundation graph and does not
invoke the Tool Gateway or produce customer responses.

PostgreSQL remains authoritative for persisted messages, media assets/jobs/results, and turn membership. Redis
may wake/lock/queue work but is not the sole state authority. Presence is optional advisory connector input
with a hard maximum wait, and WAHA-specific payloads stop at the adapter boundary. Future LangGraph consumes
normalized turns and completed safe media results, not raw WAHA events. The assembler is not a customer-facing
Agent consumer: no Agent routing, Admin knowledge UI, or multimodal customer workflow is enabled yet. The
Tool Gateway likewise does not access repositories or JSON storage directly; PostgreSQL/Core API authority
remains the only business-data path.

## Threat Model Accepted, Runtime Controls Mixed

[P0-T04 threat model](../../docs/security/threat-model/README.md) documents assets, actors, entry
points, trust boundaries, data flows, threat scenarios, abuse cases, and control roadmap for the current
prototype and accepted target architecture. P3-T03 implements the provider-secret boundary and redaction
controls described above; CORS/TLS/headers/rate limits, platform provisioning, and other controls remain
pending.

## Delivery Baseline Accepted, Implementation Pending

[P0-T05 delivery plan](../../docs/delivery/README.md) defines the accepted delivery baseline for
development, test, staging, production, configuration, deployment topology, CI/CD, migrations, backups,
rollout, rollback, incidents, and readiness gates. P4-T03 adds the local Docker Compose WAHA foundation,
P4-T04 adds the isolated adapter boundary, P4-T05 adds the private authenticated persistence ingress, P4-T06A
adds the protected-recipient and delivery-safety prerequisites, and P4-T06 adds the Outbox dispatcher code.
The current repository still has no project CI workflow, production infrastructure, production PostgreSQL
cutover or Redis provisioning, staging or production deployment, real-account pairing, Agent/worker business
processes, Telegram deployment, external secret platform binding, backup automation, or monitoring stack.
P4-T06 Redis/BullMQ operational integration is verified locally against a disposable target, including
real enqueueing, competing Workers, retry/exhaustion, stale recovery, namespace cleanup, and stop/start
recovery. A hard Redis stop requires a fresh queue runtime and dispatcher restart; production and
multi-instance operation remain unverified.
The P4-T01 queue foundation is implemented but remains disabled by default locally and has no deployed
service.

## What is intentionally NOT unified

- `src/api/mockApi.ts` retains its historical filename as a thin frontend API adapter; `submitBooking` calls
  the Core API only. It does not generate references, store bookings, or convert API failures into success.
- Booking idempotency and uncertain-outcome reconciliation are implemented for the current website path
  within same-process JSON limits; refresh recovery, distributed protection, and database-backed replay
  remain deferred to Phase 2.
