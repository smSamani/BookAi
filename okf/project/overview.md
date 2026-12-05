---
type: Project Overview
title: AtaProject / iFixNow Overview
description: A device-repair booking storefront and staff operations platform for the Turkey market, split into a Claude-owned React frontend and an independent Node.js backend.
resource: ../../
tags: [project, overview]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: readme
    resource: ../../README.md
    title: Repo README (frontend/backend ownership boundary)
  - id: api-contracts
    resource: ../../docs/API_CONTRACTS.md
    title: ATA Repair Backend Contracts
  - id: catalog-data
    resource: ../../server/data/catalog.js
    title: Backend-owned website device catalog records
  - id: catalog-service
    resource: ../../server/services/catalogService.js
    title: Catalog listing, filtering, lookup, and custom-device metadata
  - id: catalog-client
    resource: ../../src/api/client.ts
    title: Frontend Core API client and catalog response types
  - id: catalog-step1
    resource: ../../src/components/Step1DeviceIssue.tsx
    title: Customer device picker consuming the Core API catalog
  - id: catalog-admin
    resource: ../../src/components/dashboard/AdminControlPanel.tsx
    title: Staff pricing selector consuming the Core API catalog
  - id: catalog-test
    resource: ../../server/tests/catalog.test.js
    title: Safe non-destructive catalog contract tests
  - id: estimate-service
    resource: ../../server/services/estimateService.js
    title: Core API authoritative estimate calculation and contract metadata
  - id: booking-context
    resource: ../../src/context/BookingContext.tsx
    title: Frontend estimate request state and booking submission gate
  - id: pricing-test
    resource: ../../server/tests/pricing.test.js
    title: Safe authoritative pricing contract tests
  - id: repair-issues-data
    resource: ../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../server/services/repairIssueService.js
    title: Customer-safe taxonomy projection and stable-ID compatibility resolution
  - id: repair-issue-test
    resource: ../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract tests
  - id: shared-contract-runtime
    resource: ../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-types
    resource: ../../shared/contracts/index.d.ts
    title: Shared API contract type declarations
  - id: shared-contract-test
    resource: ../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: booking-submission-test
    resource: ../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: booking-idempotency-store
    resource: ../../server/services/bookingIdempotencyStore.js
    title: Same-process booking idempotency reservation and replay store
  - id: booking-fingerprint
    resource: ../../server/services/bookingFingerprint.js
    title: Canonical booking request fingerprinting
  - id: idempotency-test
    resource: ../../server/tests/idempotency.test.js
    title: Isolated booking idempotency integration tests
  - id: design-doc
    resource: ../../DESIGN.md
    title: iFixNow Design System — Signal Green
  - id: package-json
    resource: ../../package.json
    title: Root package manifest and npm scripts
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ foundation runbook and limits
  - id: queue-tests
    resource: ../../server/tests/queue-foundation.test.js
    title: Queue foundation unit tests
  - id: queue-integration-tests
    resource: ../../server/tests/queue-redis.integration.test.js
    title: Safe isolated Redis integration tests
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: P4-T03 local WAHA deployment foundation
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: Digest-pinned localhost-only WAHA Compose service
  - id: waha-config-test
    resource: ../../infra/tests/waha-config.test.mjs
    title: Safe WAHA deployment configuration tests
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: P4-T04 WhatsApp adapter boundary
  - id: whatsapp-adapter
    resource: ../../server/integrations/whatsapp/adapter.js
    title: Replaceable WAHA WEBJS adapter
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic WhatsApp adapter tests
  - id: database-readme
    resource: ../../server/db/README.md
    title: PostgreSQL migration and cutover boundary
  - id: json-import
    resource: ../../server/db/JSON_IMPORT.md
    title: Guarded JSON-to-PostgreSQL import contract
  - id: database-runner
    resource: ../../server/db/migrationRunner.js
    title: Versioned migration discovery, checksums, and locking
  - id: database-test
    resource: ../../server/tests/db-migrations.test.js
    title: Safe migration configuration and schema tests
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
  - id: whatsapp-ingress
    resource: ../../server/services/whatsappIngressService.js
    title: Authenticated persist-first WhatsApp ingress service
  - id: whatsapp-ingress-test
    resource: ../../server/tests/whatsapp-ingress.test.js
    title: Synthetic WhatsApp ingress integration tests
  - id: delivery-safety-doc
    resource: ../../docs/architecture/outbox-delivery-safety.md
    title: P4-T06A protected recipient and Outbox delivery-safety boundary
  - id: outbox-dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: outbox-dispatcher-service
    resource: ../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: outbox-dispatcher-test
    resource: ../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher verification
  - id: outbox-dispatcher-redis-test
    resource: ../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher verification
  - id: conversation-ordering-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: P4-T08 conversation-ordering architecture and verification boundary
  - id: conversation-ordering-service
    resource: ../../server/services/conversationProcessing.js
    title: Conversation-processing service and placeholder boundary
  - id: conversation-ordering-test
    resource: ../../server/tests/conversation-ordering.test.js
    title: P4-T08 PostgreSQL and Redis verification
  - id: phase4-acceptance-doc
    resource: ../../docs/architecture/phase4-messaging-acceptance.md
    title: Phase 4 corrective messaging-acceptance boundary and live-gate status
  - id: phase4-acceptance-config
    resource: ../../server/config/phase4Acceptance.js
    title: Fail-closed Phase 4 acceptance configuration
  - id: phase4-acceptance-service
    resource: ../../server/services/phase4Acceptance.js
    title: Deterministic acceptance response processor behind the Outbox boundary
  - id: phase4-acceptance-test
    resource: ../../server/tests/phase4-acceptance.test.js
    title: PostgreSQL and Redis acceptance-boundary verification
  - id: telegram-admin-bot
    resource: ../architecture/components/telegram-admin-bot.md
    title: P4-T07 Telegram admin skeleton architecture and verification boundary
  - id: telegram-adapter
    resource: ../../server/integrations/telegram/adapter.js
    title: Telegram admin adapter boundary
  - id: telegram-test
    resource: ../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin tests
  - id: delivery-safety-test
    resource: ../../server/tests/outbox-delivery-safety.test.js
    title: Isolated Outbox delivery-safety tests
  - id: recipient-protector
    resource: ../../server/security/recipientTargetProtector.js
    title: Authenticated WhatsApp recipient-target protection
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Protected recipient-target runtime configuration
  - id: repository-readme
    resource: ../../server/repositories/README.md
    title: Repository interfaces, implementations, and cutover boundary
  - id: repository-factory
    resource: ../../server/repositories/index.js
    title: JSON and PostgreSQL repository bundle factories
  - id: transaction-helper
    resource: ../../server/db/transaction.js
    title: Explicit PostgreSQL transaction helper
  - id: repository-test
    resource: ../../server/tests/db-repositories.test.js
    title: Repository interface, SQL safety, and optional integration tests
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
  - id: runtime-cutover
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: runtime-api-test
    resource: ../../server/tests/api-postgres-runtime.test.js
    title: Isolated PostgreSQL runtime API verification
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-auth-service
    resource: ../../server/security/staffAuth.js
    title: PostgreSQL staff authentication and session service
  - id: staff-auth-test
    resource: ../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC tests
  - id: service-identity-docs
    resource: ../../server/security/SERVICE_IDENTITIES.md
    title: Implemented scoped service identity and credential boundary
  - id: service-auth-test
    resource: ../../server/tests/service-identities.test.js
    title: Focused isolated service identity lifecycle tests
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Implemented secret injection, redaction, and manual migration boundary
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central provider-secret configuration and validation
  - id: secret-test
    resource: ../../server/tests/secrets.test.js
    title: Fictional-secret boundary and redaction tests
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
    title: HTTP transport security and abuse-control contract
  - id: http-security-test
    resource: ../../server/tests/http-security.test.js
    title: Focused HTTP security boundary tests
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
  - id: agent-foundation-doc
    resource: ../../docs/architecture/langgraph-foundation.md
    title: P5-T01 LangGraph foundation architecture and boundaries
  - id: agent-foundation
    resource: ../../agent/src/index.js
    title: P5-T01 Agent foundation module
  - id: approved-knowledge-doc
    resource: ../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A approved knowledge gateway architecture
  - id: approved-knowledge-service
    resource: ../../server/services/knowledgeService.js
    title: P5-T01A knowledge lifecycle service
  - id: approved-knowledge-test
    resource: ../../server/tests/knowledge-gateway.test.js
    title: P5-T01A knowledge gateway verification
  - id: media-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: P5-T01C secure media processing foundation
  - id: media-component
    resource: ../../okf/architecture/components/media-processing.md
    title: P5-T01C media-processing component record
  - id: media-migration
    resource: ../../server/db/migrations/0012_media_processing_foundation.sql
    title: P5-T01C additive media-processing schema
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware turn assembly architecture
  - id: turn-assembly-component
    resource: ../../okf/architecture/components/turn-assembly.md
    title: P5-T01D turn-assembly component record
  - id: turn-assembly-migration
    resource: ../../server/db/migrations/0013_presence_aware_turn_assembly.sql
    title: P5-T01D additive normalized-turn schema
  - id: turn-assembly-tests
    resource: ../../server/tests/turn-assembly-postgres.test.js
    title: P5-T01D isolated PostgreSQL verification
  - id: agent-tool-gateway-doc
    resource: ../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 Tool Gateway architecture and boundaries
  - id: agent-tool-gateway-component
    resource: ../../okf/architecture/components/agent-tool-gateway.md
    title: P5-T02 Tool Gateway component record
  - id: agent-tool-gateway-core
    resource: ../../server/services/agentToolCoreService.js
    title: Customer-safe Core API Agent tool service
  - id: agent-tool-gateway-tests
    resource: ../../agent/tests/tool-gateway-core-api.integration.test.js
    title: P5-T02 isolated Core API integration verification
  - id: intent-classifier-doc
    resource: ../../docs/architecture/intent-classifier.md
    title: P5-T03 intent classifier architecture
  - id: intent-classifier-tests
    resource: ../../agent/tests/intent-classifier-evaluation.test.js
    title: P5-T03 synthetic classifier evaluation
  - id: booking-flow-doc
    resource: ../../docs/architecture/booking-conversation-flow.md
    title: P5-T04 booking conversation flow architecture
  - id: booking-flow-component
    resource: ../../okf/architecture/components/booking-conversation-flow.md
    title: P5-T04 booking conversation component record
  - id: booking-flow-tests
    resource: ../../agent/tests/booking-flow.test.js
    title: P5-T04 deterministic booking lifecycle and security tests
  - id: booking-flow-postgres-tests
    resource: ../../agent/tests/booking-flow-postgres.integration.test.js
    title: P5-T04 isolated PostgreSQL checkpoint replay test
  - id: status-flow-doc
    resource: ../../docs/architecture/status-conversation-flow.md
    title: P5-T05 status conversation flow architecture
  - id: status-flow-component
    resource: ../../okf/architecture/components/status-conversation-flow.md
    title: P5-T05 status conversation component record
  - id: status-flow-tests
    resource: ../../agent/tests/status-flow.test.js
    title: P5-T05 deterministic status lifecycle verification
  - id: repair-guidance-doc
    resource: ../../docs/architecture/repair-guidance-flow.md
    title: P5-T06 repair-guidance architecture and boundaries
  - id: repair-guidance-component
    resource: ../../okf/architecture/components/repair-guidance-flow.md
    title: P5-T06 repair-guidance component record
  - id: repair-guidance-tests
    resource: ../../agent/tests/guidance-flow.test.js
    title: P5-T06 deterministic repair-guidance verification
  - id: customer-response-doc
    resource: ../../docs/architecture/customer-response-flow.md
    title: P5-T07 customer response flow architecture and deferred production routing
  - id: customer-response-component
    resource: ../architecture/components/customer-response-flow.md
    title: P5-T07 customer response component record
  - id: customer-response-contract
    resource: ../../shared/contracts/customerResponse.js
    title: P5-T07 strict customer response and Outbox command contracts
  - id: customer-response-tests
    resource: ../../agent/tests/customer-response.test.js
    title: P5-T07 deterministic response verification
  - id: required-field-doc
    resource: ../../docs/architecture/required-field-engine.md
    title: P6-T01 required-field engine architecture and boundary
  - id: required-field-component
    resource: ../architecture/components/required-field-engine.md
    title: P6-T01 required-field engine component record
  - id: required-field-contract
    resource: ../../shared/contracts/requiredField.js
    title: P6-T01 strict required-field contracts
  - id: required-field-engine
    resource: ../../agent/src/required-fields/engine.js
    title: P6-T01 deterministic required-field evaluator
  - id: required-field-adapter
    resource: ../../agent/src/required-fields/adapter.js
    title: P6-T01 P5-T04 safe state projection adapter
  - id: required-field-tests
    resource: ../../agent/tests/required-fields.test.js
    title: P6-T01 focused verification
  - id: structured-extraction-doc
    resource: ../../docs/architecture/structured-booking-extraction.md
    title: P6-T02 structured booking extraction architecture and boundaries
  - id: structured-extraction-component
    resource: ../architecture/components/structured-booking-extraction.md
    title: P6-T02 structured extraction component record
  - id: structured-extraction-contract
    resource: ../../shared/contracts/structuredExtraction.js
    title: P6-T02 strict extraction contracts
  - id: structured-extraction-parser
    resource: ../../agent/src/structured-extraction/extractor.js
    title: P6-T02 deterministic candidate parser
  - id: structured-extraction-tests
    resource: ../../agent/tests/structured-extraction.test.js
    title: P6-T02 focused extraction and boundary tests
  - id: structured-extraction-dataset
    resource: ../../agent/tests/evaluation/structured-extraction-dataset.js
    title: P6-T02 synthetic golden extraction dataset
  - id: booking-draft-doc
    resource: ../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 booking draft persistence architecture and boundaries
  - id: booking-draft-component
    resource: ../architecture/components/booking-draft-persistence.md
    title: P6-T03 booking draft persistence component record
  - id: booking-draft-contract
    resource: ../../shared/contracts/bookingDraft.js
    title: P6-T03 strict booking-draft-v1 runtime contract
  - id: booking-draft-service
    resource: ../../server/services/bookingDraftService.js
    title: P6-T03 draft persistence and resume service
  - id: booking-draft-repository
    resource: ../../server/repositories/postgres/postgresBookingDraftRepository.js
    title: P6-T03 PostgreSQL draft repository
  - id: booking-draft-migration
    resource: ../../server/db/migrations/0014_booking_draft_persistence.sql
    title: P6-T03 additive draft migration
  - id: booking-draft-tests
    resource: ../../server/tests/booking-draft-postgres.test.js
    title: P6-T03 isolated PostgreSQL draft tests
  - id: booking-lifecycle-doc
    resource: ../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 booking draft lifecycle architecture and boundaries
  - id: booking-lifecycle-component
    resource: ../architecture/components/booking-draft-lifecycle.md
    title: P6-T05 booking draft lifecycle component record
  - id: booking-lifecycle-contract
    resource: ../../shared/contracts/bookingDraftLifecycle.js
    title: P6-T05 lifecycle command and transition contract
  - id: booking-lifecycle-service
    resource: ../../server/services/bookingDraftLifecycleService.js
    title: P6-T05 lifecycle service
  - id: booking-lifecycle-migration
    resource: ../../server/db/migrations/0015_booking_draft_lifecycle.sql
    title: P6-T05 additive lifecycle migration
  - id: booking-lifecycle-tests
    resource: ../../server/tests/booking-draft-lifecycle.test.js
    title: P6-T05 isolated lifecycle tests
  - id: temporary-switching-doc
    resource: ../../docs/architecture/temporary-intent-switching.md
    title: P6-T06 temporary intent switching architecture and boundaries
  - id: temporary-switching-component
    resource: ../architecture/components/temporary-intent-switching.md
    title: P6-T06 temporary intent switching component record
  - id: temporary-switching-contract
    resource: ../../shared/contracts/conversationWorkflowContext.js
    title: P6-T06 strict conversation workflow context contract
  - id: temporary-switching-service
    resource: ../../server/services/conversationWorkflowContextService.js
    title: P6-T06 context service and P6-T01 return evaluation
  - id: temporary-switching-repository
    resource: ../../server/repositories/postgres/postgresConversationWorkflowContextRepository.js
    title: P6-T06 PostgreSQL context repository
  - id: temporary-switching-migration
    resource: ../../server/db/migrations/0016_conversation_workflow_context.sql
    title: P6-T06 additive context migration
  - id: temporary-switching-tests
    resource: ../../agent/tests/temporary-intent-switching-postgres.integration.test.js
    title: P6-T06 isolated PostgreSQL switching and ownership tests
  - id: customer-language-doc
    resource: ../../docs/architecture/customer-language-behavior.md
    title: P6-T07 deterministic customer language and localization boundary
  - id: customer-language-component
    resource: ../architecture/components/customer-language-behavior.md
    title: P6-T07 customer language component record
  - id: customer-language-contract
    resource: ../../shared/contracts/customerLanguage.js
    title: P6-T07 supported locale and language policy contracts
  - id: customer-language-service
    resource: ../../server/services/conversationLanguageService.js
    title: P6-T07 conversation language persistence service
  - id: customer-language-tests
    resource: ../../agent/tests/language-behavior.test.js
    title: P6-T07 policy, Unicode, routing, and template parity tests
  - id: phase6-acceptance-closure
    resource: ../../docs/architecture/phase6-acceptance-closure.md
    title: Phase 6 acceptance matrix and disposable PostgreSQL closure evidence
  - id: escalation-doc
    resource: ../../docs/architecture/escalation-state-machine.md
    title: P7-T01 durable escalation state foundation and boundaries
  - id: escalation-component
    resource: ../architecture/components/escalation-state-machine.md
    title: P7-T01 escalation component record
  - id: escalation-contract
    resource: ../../shared/contracts/escalationTicket.js
    title: Versioned escalation ticket and transition contracts
  - id: escalation-service
    resource: ../../server/services/escalationService.js
    title: Server-owned escalation creation and transition service
  - id: escalation-repository
    resource: ../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: Conversation-scoped PostgreSQL escalation repository
  - id: escalation-migration
    resource: ../../server/db/migrations/0017_escalation_foundation.sql
    title: P7-T01 additive escalation ticket and event migration
  - id: escalation-tests
    resource: ../../server/tests/escalation-ticket.test.js
    title: P7-T01 contract and boundary tests
  - id: escalation-postgres-tests
    resource: ../../server/tests/escalation-ticket-postgres.integration.test.js
    title: P7-T01 isolated PostgreSQL lifecycle and ownership tests
  - id: unknown-answer-doc
    resource: ../../docs/architecture/unknown-answer-policy.md
    title: P7-T02 deterministic unknown-answer policy and deferred boundaries
  - id: unknown-answer-component
    resource: ../architecture/components/unknown-answer-policy.md
    title: P7-T02 policy component record
  - id: unknown-answer-contract
    resource: ../../shared/contracts/unknownAnswerPolicy.js
    title: Versioned policy input, result, and ticket-handoff contracts
  - id: unknown-answer-policy
    resource: ../../agent/src/policies/unknownAnswerPolicy.js
    title: Deterministic escalation eligibility and clarification policy
  - id: unknown-answer-service
    resource: ../../server/services/unknownAnswerEscalationService.js
    title: Server-owned policy evaluation and P7-T01 creation orchestration
  - id: unknown-answer-tests
    resource: ../../agent/tests/unknown-answer-policy.test.js
    title: P7-T02 strict policy and language-parity tests
  - id: unknown-answer-server-tests
    resource: ../../server/tests/unknown-answer-escalation.test.js
    title: P7-T02 orchestration and non-Telegram boundary tests
  - id: unknown-answer-postgres-tests
    resource: ../../server/tests/unknown-answer-escalation-postgres.integration.test.js
    title: P7-T02 isolated PostgreSQL creation, replay, and ownership tests
  - id: ticket-deduplication-doc
    resource: ../../docs/architecture/ticket-deduplication.md
    title: P7-T03 deterministic active-ticket deduplication boundary
  - id: ticket-deduplication-component
    resource: ../architecture/components/ticket-deduplication.md
    title: P7-T03 component record
  - id: ticket-deduplication-contract
    resource: ../../shared/contracts/ticketDeduplication.js
    title: Strict opaque-fingerprint deduplication contracts
  - id: ticket-deduplication-fingerprint
    resource: ../../server/services/ticketQuestionFingerprint.js
    title: Server-only canonical ticket question fingerprint helper
  - id: ticket-deduplication-service
    resource: ../../server/services/ticketDeduplicationService.js
    title: Policy-to-persistence ticket deduplication service
  - id: ticket-deduplication-migration
    resource: ../../server/db/migrations/0018_escalation_ticket_deduplication.sql
    title: P7-T03 active-ticket partial unique index migration
  - id: ticket-deduplication-tests
    resource: ../../server/tests/ticket-deduplication.test.js
    title: P7-T03 strict contract and service tests
  - id: ticket-deduplication-postgres-tests
    resource: ../../server/tests/ticket-deduplication-postgres.integration.test.js
    title: P7-T03 isolated PostgreSQL concurrency and lifecycle tests
  - id: telegram-escalation-notification-doc
    resource: ../../docs/architecture/telegram-escalation-notification.md
    title: P7-T04 Telegram notification boundary and failure policy
  - id: telegram-escalation-notification-component
    resource: ../architecture/components/telegram-escalation-notification.md
    title: P7-T04 component record
  - id: telegram-escalation-notification-tests
    resource: ../../server/tests/telegram-escalation-notification.test.js
    title: P7-T04 unit and isolated PostgreSQL notification tests
  - id: telegram-admin-reply-doc
    resource: ../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 exact Telegram admin reply correlation and answer persistence boundary
  - id: telegram-admin-reply-component
    resource: ../architecture/components/telegram-admin-reply-correlation.md
    title: P7-T05 component record
  - id: telegram-admin-reply-service
    resource: ../../server/services/telegramAdminReplyService.js
    title: P7-T05 authorized Telegram reply normalization service
  - id: telegram-admin-reply-contract
    resource: ../../shared/contracts/telegramEscalationNotification.js
    title: Versioned Telegram administrator answer contract
  - id: telegram-admin-reply-migration
    resource: ../../server/db/migrations/0020_escalation_ticket_answers.sql
    title: P7-T05 additive answer persistence migration
  - id: telegram-admin-reply-tests
    resource: ../../server/tests/telegram-admin-reply.test.js
    title: P7-T05 Telegram authorization and answer-boundary tests
  - id: telegram-admin-reply-postgres-tests
    resource: ../../server/tests/telegram-admin-reply-postgres.integration.test.js
    title: P7-T05 isolated PostgreSQL correlation, replay, and concurrency tests
  - id: escalation-answer-delivery-doc
    resource: ../../docs/architecture/escalation-customer-answer-delivery.md
    title: P7-T06 background customer answer delivery boundary
  - id: escalation-answer-delivery-component
    resource: ../architecture/components/escalation-customer-answer-delivery.md
    title: P7-T06 component record
  - id: escalation-answer-delivery-service
    resource: ../../server/services/escalationAnswerDeliveryService.js
    title: P7-T06 server-owned scheduling and completion service
  - id: escalation-answer-delivery-contract
    resource: ../../shared/contracts/escalationAnswerDelivery.js
    title: P7-T06 fixed-template and delivery contract
  - id: escalation-answer-delivery-tests
    resource: ../../server/tests/escalation-answer-delivery.test.js
    title: P7-T06 contract and configuration tests
  - id: escalation-answer-delivery-postgres-tests
    resource: ../../server/tests/escalation-answer-delivery-postgres.integration.test.js
    title: P7-T06 isolated PostgreSQL delivery tests
  - id: escalation-pending-follow-up-doc
    resource: ../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 pending follow-up lifecycle and response boundary
  - id: escalation-pending-follow-up-component
    resource: ../architecture/components/escalation-pending-follow-up.md
    title: P7-T07 component record
  - id: escalation-pending-follow-up-service
    resource: ../../server/services/escalationPendingFollowUpService.js
    title: P7-T07 server-owned lifecycle read and directive service
  - id: escalation-pending-follow-up-contract
    resource: ../../shared/contracts/escalationFollowUp.js
    title: P7-T07 strict follow-up contract
  - id: escalation-pending-follow-up-tests
    resource: ../../server/tests/escalation-pending-follow-up.test.js
    title: P7-T07 unit and lifecycle tests
  - id: escalation-pending-follow-up-postgres-tests
    resource: ../../server/tests/escalation-pending-follow-up-postgres.integration.test.js
    title: P7-T07 isolated PostgreSQL reuse and ownership tests
  - id: contracts-index
    resource: ../../docs/architecture/contracts/README.md
    title: Accepted conceptual contract index
  - id: threat-model
    resource: ../../docs/security/threat-model/README.md
    title: Accepted baseline system threat model
  - id: delivery-plan
    resource: ../../docs/delivery/README.md
    title: Accepted delivery and environment baseline
  - id: master-plan
    resource: ../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
  - id: escalation-queue-doc
    resource: ../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 read-only escalation queue foundation
  - id: escalation-queue-component
    resource: ../architecture/components/escalation-dashboard-queue.md
    title: P7-T09 escalation queue component record
  - id: local-run-doc
    resource: ../../docs/architecture/local-run-logging.md
    title: P8-T01 structured local run logging boundary
  - id: local-run-component
    resource: ../architecture/components/local-run-logging.md
    title: P8-T01 local run component record
  - id: local-run-contract
    resource: ../../shared/contracts/localRun.js
    title: P8-T01 strict local run contract
  - id: local-run-migration
    resource: ../../server/db/migrations/0022_local_agent_runs.sql
    title: P8-T01 additive local run migration
  - id: version-metadata-doc
    resource: ../../docs/architecture/agent-version-metadata.md
    title: P8-T04 agent behavior version metadata boundary
  - id: version-metadata-contract
    resource: ../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 strict behavior-version metadata contract
  - id: version-metadata-migration
    resource: ../../server/db/migrations/0023_local_run_version_metadata.sql
    title: P8-T04 additive local-run metadata migration
  - id: golden-dataset-doc
    resource: ../../docs/architecture/agent-golden-dataset.md
    title: P8-T05 synthetic Agent behavior dataset boundary
  - id: golden-dataset-contract
    resource: ../../shared/contracts/agentGoldenDataset.js
    title: P8-T05 strict dataset and coverage contract
  - id: golden-dataset-fixture
    resource: ../../agent/tests/evaluation/agent-golden-dataset.js
    title: P8-T05 version-controlled synthetic cases
  - id: deterministic-evaluators-doc
    resource: ../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 deterministic evaluator boundary
  - id: deterministic-evaluators-component
    resource: ../architecture/components/deterministic-evaluators.md
    title: P8-T06 evaluator component record
  - id: deterministic-evaluators-contract
    resource: ../../shared/contracts/agentEvaluation.js
    title: P8-T06 strict observation and report contract
  - id: deterministic-evaluators-tests
    resource: ../../agent/tests/deterministic-evaluators.test.js
    title: P8-T06 focused evaluator and dataset tests
  - id: online-monitoring-doc
    resource: ../../docs/architecture/online-monitoring-and-alerts.md
    title: P8-T07 online monitoring and alert boundary
  - id: online-monitoring-component
    resource: ../architecture/components/online-monitoring-and-alerts.md
    title: P8-T07 monitoring component record
  - id: online-monitoring-contract
    resource: ../../shared/contracts/onlineMonitoring.js
    title: P8-T07 strict monitoring contracts
  - id: online-monitoring-tests
    resource: ../../server/tests/online-monitoring.test.js
    title: P8-T07 focused monitoring tests
  - id: release-gate-doc
    resource: ../../docs/architecture/release-gate-in-ci.md
    title: P8-T09 release-gate policy and evidence boundary
  - id: release-gate-component
    resource: ../architecture/components/release-gate-in-ci.md
    title: P8-T09 release-gate component record
  - id: release-gate-contract
    resource: ../../shared/contracts/releaseGate.js
    title: P8-T09 strict release policy and manifest contract
  - id: release-gate-runner
    resource: ../../scripts/release/releaseGate.mjs
    title: P8-T09 fixed-command local release verifier
  - id: release-gate-workflow
    resource: ../../.github/workflows/release-gate.yml
    title: P8-T09 least-privilege GitHub Actions workflow
  - id: local-run-tests
    resource: ../../server/tests/local-run.test.js
    title: P8-T01 local run contract and service tests
  - id: local-run-postgres-tests
    resource: ../../server/tests/local-run-postgres.integration.test.js
    title: P8-T01 isolated PostgreSQL local run tests
  - id: langsmith-doc
    resource: ../../docs/architecture/langsmith-tracing.md
    title: P8-T02 LangSmith tracing architecture and privacy boundary
  - id: langsmith-component
    resource: ../architecture/components/langsmith-tracing.md
    title: P8-T02 LangSmith tracing component record
  - id: langsmith-config
    resource: ../../server/config/langsmith.js
    title: P8-T02 tracing configuration and environment separation
  - id: langsmith-tests
    resource: ../../server/tests/langsmith-tracing.test.js
    title: P8-T02 fake-client tracing and no-real-network tests
  - id: trace-redaction-doc
    resource: ../../docs/architecture/pii-redaction.md
    title: P8-T03 trace PII redaction policy and provider leak guard
  - id: trace-redaction-component
    resource: ../architecture/components/trace-pii-redaction.md
    title: P8-T03 trace PII redaction component record
  - id: trace-redaction-policy
    resource: ../../server/security/tracePiiRedaction.js
    title: P8-T03 bounded trace redaction implementation
  - id: trace-redaction-tests
    resource: ../../server/tests/trace-pii-redaction.test.js
    title: P8-T03 privacy, bounds, determinism, and provider-payload tests
---

## What this is

**AtaProject** is the repository; **iFixNow** is the product it implements — a mobile/tablet/smartwatch
repair booking service targeting the Turkey market (bilingual EN/TR UI, with TRY as the authoritative
Core API estimate currency). It has four
user-facing surfaces, all served from one Vite-built single-page app:

1. **Landing page** — marketing entry point, links into booking, tracking, and the staff dashboard.
2. **Booking wizard** — 3-step flow (device & issue → service details → review & submit) ending in a
   success screen with a booking reference.
3. **Repair tracking** — customers look up a booking by reference, see a status timeline, and chat with staff.
4. **Staff dashboard** — a unified admin + technician workspace (queue, approvals, status updates, AI/coverage/pricing settings).

## Ownership boundary (important convention)

The repo is deliberately split into two independently owned halves — do not blur this line without reason:

- `src/` — **frontend, "Claude-owned"** (per [README.md](/README.md)). React 19 + TypeScript + Vite + Tailwind v4 SPA.
- `server/` — **backend**, a Node.js `http` server with shared Zod boundary validation exposing JSON APIs
  under `/api/*`.

They communicate only over HTTP through [`src/api/client.ts`](/src/api/client.ts) and the contract
documented in [`docs/API_CONTRACTS.md`](/docs/API_CONTRACTS.md) — treat that file, not this overview, as
the canonical/most up-to-date API contract when the two disagree.

## High-level architecture

```mermaid
flowchart LR
  UI["React SPA (src/)"] -->|fetch /api/*| API["server/app.js HTTP router"]
  API --> Catalog["catalogService (device catalog + search)"]
  API --> Estimates["estimateService (TRY pricing)"]
  API --> Areas["serviceAreaService (postcode/GPS coverage)"]
  API --> Voice["voiceService (runtime settings + Gemini/OpenAI)"]
  API --> Runtime["explicit runtime composition"]
  Runtime --> Repo["repository bundle"]
  Repo --> DB["Postgres repositories + migrations"]
  Repo -. "explicit dev/test/rollback" .-> JSON["JSON compatibility stores"]
```

See [architecture/system-overview.md](../architecture/system-overview.md) for the fuller breakdown and
[architecture/index.md](../architecture/index.md) for per-component docs.

## Notable product facts

- **Catalog authority is implemented and verified.** P1-T01 expanded the backend catalog to cover the
  device selections used by the website. The customer picker and staff pricing selector consume
  `GET /api/devices`; known selections carry a backend `deviceId`, while an explicit `Other` selection
  remains a bounded custom-device path. `POST /api/estimates` and `POST /api/bookings` validate known
  identifiers and reject unknown or mismatched labels. See [interfaces/schemas/device-catalog.md](../interfaces/schemas/device-catalog.md).
- **Pricing and repair-issue authority are implemented and verified.** P1-T02 makes the Core API estimator
  authoritative for TRY min/max values, assumptions, version, validity, and booking-time recomputation.
  P1-T03 makes the backend taxonomy authoritative for stable issue IDs, canonical labels, existing EN/TR
  translations, active state, applicability, display order, and pricing relationships. The wizard loads
  active issues from `GET /api/repair-issues`, keeps stable IDs in state, and shows taxonomy load errors;
  P1-T04 removes the browser-only booking fallback: production success now requires a valid Core API
  confirmation, while failed submissions remain on the form with a retryable error.
- **Ad-hoc devices are accepted intentionally.** `POST /api/bookings` and `POST /api/estimates` accept
  bounded brand/model text when no `deviceId` is supplied, mark the resulting record as custom, and do
  not turn customer text into reusable catalog data.
- **Out-of-area bookings are not blocked**, they enter the queue for admin approve/reject.
- **Staff auth, RBAC, separate service identities, and the application secret boundary are implemented for PostgreSQL.** P3-T01 adds
  individual staff users, scrypt password verification, opaque database sessions, central role/permission
  enforcement, authenticated actor attribution, final-admin protection, and a permission-aware dashboard
  login. P3-T02 adds hashed opaque machine credentials, explicit scopes, staff-only lifecycle management,
  immediate-revoke rotation, expiry, server-side scope middleware, and JSON fail-closed behavior. The JSON
  compatibility runtime has no credential store. P3-T03 adds environment-based provider injection,
  safe reference metadata, plaintext settings rejection, redacted diagnostics, and a local read-only audit
  plan. Production platform binding, external rotation, Agent endpoint integration, MFA, and password
  recovery remain pending. See [conventions/security.md](../conventions/security.md),
  [SECRETS.md](../../server/security/SECRETS.md), and [SERVICE_IDENTITIES.md](../../server/security/SERVICE_IDENTITIES.md).
- **Accepted architecture direction, implementation status is mixed.** [ADR-001](../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md)
  selects PostgreSQL as future durable production persistence, [ADR-002](../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md)
  makes the Core API the future authoritative business-data boundary, and [ADR-003](../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md)
  requires a future Agent to run as a separate runtime inside the monorepo. The catalog portion of the
  Core API decision is implemented for the catalog, estimate/booking-price boundary, booking retry
  boundary, and the PostgreSQL runtime composition. PostgreSQL production data import/cutover and the
  customer-facing Agent behavior remain pending. P5-T01 now provides only a production-disabled
  deterministic foundation graph and PostgreSQL checkpoint boundary. P1-T04 booking-fallback removal, P1-T06 same-process idempotency, and
  P2-T06 isolated PostgreSQL runtime verification are implemented and verified. Future language expansion,
  localized product copy review, and taxonomy administration UX remain product decisions.
- **Accepted messaging direction, implementation status mixed.** [ADR-004](../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
  selects Redis and BullMQ for operational queues. P4-T01 implements the configuration, registry, retry,
  failed-job retention, lifecycle, health, and safe-test foundation; all 23 queue cases pass against a
  disposable local Redis instance, while no persistent Redis service is provisioned. Production/staging
  and multi-instance operation remain unverified.
  [ADR-005](../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
  selects WAHA Core with WEBJS for a replaceable WhatsApp pilot, and [ADR-006](../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md)
  selects durable escalation tickets with Telegram as the first admin notification/reply channel. P4-T02
  now implements the PostgreSQL persistence foundation for identities, conversations, messages, inbound
  events, and outbox records. P4-T03 implements the local digest-pinned WAHA/WEBJS Compose foundation and
  P4-T04 implements an isolated adapter/client boundary for text, approved normalization, acknowledgements,
  and read-only health. P4-T05 adds a private authenticated persist-first webhook path for supported events,
  unlinked direct identities/conversations, and inbound messages in PostgreSQL. P4-T06A adds authenticated
  protected direct-recipient storage, the canonical outbound-message invariant, explicit Outbox leases,
  send phases, and stale-claim recovery. P4-T06 adds the disabled-by-default PostgreSQL-authoritative
  scanner, opaque `outbound-dispatch` job handoff, delivery Worker, protected-recipient boundary,
  submission-start transition, outcome handling, and internal health. The corrective gate used one controlled
  local WAHA account/message; production customer messaging remains disabled. The dedicated Redis/BullMQ
  Dispatcher suite now passes against a disposable local target, including
  real enqueueing, competing Workers, retry/exhaustion, stale recovery, namespace cleanup, and stop/start
recovery. A hard Redis stop requires a fresh queue runtime and dispatcher restart. P4-T08 adds migration
0009, PostgreSQL-authoritative ordered batch membership, the opaque `conversation-processing` queue, token-owned
per-conversation locks, bounded debounce/max-wait, and post-commit ingress wake-up. Its focused suite passes
9/9 with zero skips against disposable PostgreSQL and Redis targets; the default processor remains a
`ready_for_agent` placeholder, while a disabled-by-default acceptance observer lets the first eligible direct
sender claim one PostgreSQL run using internal UUIDs, create one deterministic Outbox response, and still
return `ready_for_agent`. The live corrective gate verified one inbound path, one fixed WAHA response, and
WAHA/backend restart recovery without duplication; an exact replay of the original provider envelope remains
unverified because raw webhook payloads are not retained. Production Redis, customer linking, general
customer responses, and Agent channel processing remain pending.
P4-T07 adds a disabled-by-default Telegram admin adapter and secret-authenticated Webhook with exact User/
Chat allow-lists, 64-bit-safe decimal IDs, provider health projections, and an explicit fixed approved-Chat
test-message command. Synthetic verification passes, and the 2026-08-04 live gate passed `getMe`,
`getWebhookInfo`, and exactly one fixed non-PII test message with returned-Chat allow-list validation. No
public Webhook was registered and no inbound Update was tested. P7-T01 now provides ticket persistence and
state management; Telegram notification, reply correlation, customer delivery, and future Agent consumption
of conversation batches remain pending.
P5-T06 adds a separate disabled-by-default repair-guidance subgraph over finalized `NormalizedTurn`
inputs. It uses only fixed-key exact-locale `getApprovedGuidance` reads from P5-T01A, preserves evidence
trust/provenance, prioritizes urgent safety, returns source-attributable bounded plans or safe escalation
directives, and persists orchestration state under `ifixnow.guidance.v1`. It does not use the business Tool
Gateway, direct Core API/PostgreSQL access, diagnosis, pricing, booking, status, customer responses, or
channel delivery. No production approved guidance or safety corpus is seeded; model/provider selection,
global routing, and live production delivery remain pending after P5-T07's separate response boundary.

P5-T07 adds a disabled-by-default customer-response boundary for the implemented booking, status, and
repair-guidance directives. It uses fixed versioned `en`/`tr` templates, strict safe-variable projection,
stale-workflow checks, and a transactional PostgreSQL Outbox service that resolves the WhatsApp recipient
server-side. It does not register global routing or perform live delivery; production activation, approved
copy/corpus decisions, and Agent/channel integration remain pending.

P6-T01 adds a pure, disabled-by-default required-field foundation for booking. Its frozen registry and
versioned strict result classify applicability, missing/invalid/blocked/pending/stale/satisfied states,
fixed P5-T04-compatible priority, authority-result freshness, and downstream invalidation targets. The
P5 adapter exposes only safe metadata and opaque fingerprints; no raw customer value, tool call, Core API
access, database write, graph routing, customer response, or production activation was added. P6-T02 now
adds strict deterministic candidate extraction for device, issues, contact, address, schedule, and
corrections from finalized normalized turns. It preserves source ordering and evidence provenance,
prioritizes explicit customer text over generated transcript/image evidence, and never applies candidates
to workflow state. Full address remains candidate-only because P5-T04/Core API has no authoritative full
address field; schedule remains optional. The 90-case synthetic dataset and focused suite pass, with no
provider, model, migration, dependency, tool, Core API, persistence, routing, or customer-response change.
P6-T03 now adds a PostgreSQL-authoritative, conversation-scoped `booking_drafts` persistence foundation
with strict `booking-draft-v1` state, one active or paused draft per conversation, create/update idempotency,
optimistic concurrency, restart/delayed-return resume, and deterministic inactivity expiry. It remains
separate from the LangGraph checkpoint, does not require Redis, and is not wired into P5-T04 production
routing. P6-T04 now adds a deterministic PostgreSQL-backed correction boundary with an immutable dependency
matrix, semantic no-op/idempotency handling, stale review/confirmation invalidation, candidate-only address
state, and P6-T01 re-evaluation. P6-T05 now adds explicit PostgreSQL lifecycle controls: pause/resume
preserve the draft, cancel is terminal, and restart creates a clean child draft with durable lineage.
P6-T06 now adds a bounded PostgreSQL conversation context: one preserved primary booking draft can coexist
with one temporary status workflow, with exact-reference P5-T05 isolation, replay-safe context events,
optimistic concurrency, and P6-T01 evaluation on return. It does not create multiple editable drafts or
activate global routing. P6-T07 now adds a deterministic conversation-level `en`/`tr` language policy,
compare-and-set persistence, resolved-turn metadata, bounded Turkish classifier phrases, and fail-closed
39-key-per-locale response-template parity. The Phase 6 acceptance closure is now complete: the golden
missing-data, PostgreSQL restart, customer-isolation, fragmented-turn, and correction-before-confirmation
criteria all have evidence in [the closure record](../../docs/architecture/phase6-acceptance-closure.md).
Customer-facing activation and the future production integration point remain pending.

Phase 7 has started with P7-T01 through P7-T08. P7-T01 adds the PostgreSQL-authoritative `escalation-ticket-v1` contract,
`escalation-state-machine-v1` registry, conversation/source-turn ownership, append-only safe lifecycle
events, operation idempotency, optimistic concurrency, and restart durability. A pending ticket is
independent side-state: it does not block booking or status, replace P6-T06 context, keep a graph run open,
or require Redis/Telegram for recovery. P7-T02 now adds the versioned policy that keeps supported booking,
status, and approved guidance local, escalates explicit human requests and trusted unsupported questions, and
clarifies ambiguous/noise input without waiting. It creates only the initial pending ticket through P7-T01;
P7-T03 now adds deterministic conversation/category/fingerprint reuse for active tickets, with a PostgreSQL
partial unique index and concurrent-create protection.
P7-T04 adds a disabled-by-default PostgreSQL-backed Telegram notification intent with the opaque
`telegram-notification` queue boundary, configured destination allow-list, bounded retry/lease handling,
trusted source-context redaction, and the P7-T01 `pending` to `notified` transition after provider
acceptance. P7-T05 adds the existing-WebHook reply boundary: an authorized text reply must target the exact
sent notification, is stored once as a versioned answer, and atomically transitions only `notified` to
`answered`. P7-T06 adds a disabled-by-default background delivery boundary that resolves the current trusted
WhatsApp identity server-side, creates one existing PostgreSQL Outbox intent per accepted answer, and completes
only after the existing dispatcher records provider acceptance. P7-T07 now consumes a reused P7-T03 result,
reads the current conversation-owned ticket state, and emits a fixed EN/TR pending or delivery-in-progress
  directive without changing ticket state, resending Telegram, or creating a duplicate Outbox row. P7-T08
  adds the disabled-by-default versioned reminder/expiry/business-hours policy, persists uniquely ordinal
  reminder occurrences beside the existing Telegram notification boundary, and applies expiry only through
  the P7-T01 state machine. Its default Turkey-market timezone is `Europe/Istanbul`, reminders are bounded
  and business-hours constrained, expiry is wall-clock based, and PostgreSQL remains authoritative. P7-T09
  now adds the read-only, staff-authorized PostgreSQL escalation queue projection and API foundation. Phase 7
  acceptance is complete; dashboard UI, global routing, and live customer activation remain unimplemented.

P8-T01 now adds the PostgreSQL-authoritative `local-run-record-v1` contract and additive `0022` persistence
for bounded local execution evidence. The existing customer-response Outbox transaction creates one
correlated local run for one canonical response, with restart, idempotency, terminal-state, and privacy
tests. P8-T02 adds disabled-by-default, metadata-only LangSmith tracing after the response transaction
commits, with stable local-run correlation and failure isolation; it does not add a global Agent route or
fabricated graph/tool/model spans. JSON mode remains fail-closed for this PostgreSQL-only record. P8-T03 now
adds the mandatory versioned, bounded application-owned trace redaction policy and final provider-boundary
leak guard while preserving metadata-only tracing, empty inputs/outputs, PostgreSQL local authority, and
failure isolation. P8-T04 adds immutable release and behavior-version metadata to each new local run,
preserves explicit `used`/`not_used`/`legacy_unknown` semantics, and projects only safe identifiers into
the `langsmith-trace-envelope-v2` payload. Evaluation, dashboards, release gates, and the rest of Phase 8
remain pending. P8-T05 adds a version-controlled synthetic golden dataset with strict coverage, privacy,
deterministic serialization, and declarative side-effect expectations. P8-T06 adds pure observation-only
evaluators for booking, tool, authority, privacy, tracking, and escalation invariants plus a deterministic
aggregate report. P8-T07 adds a bounded process-local monitoring service that observes existing health,
delivery, tracing, and evaluator boundaries, emits versioned safe snapshots/events, and keeps public health
minimal. P8-T08 adds disabled-by-default strict latency/cost policy contracts, authoritative-evidence
semantics, pure bounded evaluation, and safe monitor observations. Current runtime evidence supports latency;
current token/pricing evidence is unavailable or not applicable, so no live cost measurement is claimed.
Budgets remain observations rather than customer enforcement or release decisions. P8-T09 now adds a
repository-owned, fail-closed CI release verifier with pull-request/main profiles and stricter
release-candidate/production evidence profiles. It does not provision staging, execute rollback, publish
deployment artifacts, or change customer behavior. Phase 8 is complete at the numbered-task level; external
deployment and production evidence remain operational work.
- **P5-T01 LangGraph foundation and the backend portion of P5-T01A are implemented; Phase 5 remains in progress.** The deterministic
  `ifixnow_foundation` graph, strict foundation state, opaque conversation-derived thread IDs, read-only
  `ready_for_agent` adapter, explicit PostgreSQL checkpoint setup, real isolated resume/isolation tests,
  and local synthetic Studio export are complete. Production routing, model/provider, tools, customer
  responses, and all business writes remain disabled. The backend P5-T01A foundation now provides
  staff-authorized versioned knowledge, explicit publication windows, same-transaction audit attribution,
  and an internal exact-locale customer-safe gateway. `P5-T01B` adds the strict channel-neutral
  `NormalizedTurn`/`TurnPart` contracts and repository-safe normalizer. `P5-T01C` adds the disabled-by-default
  secure media-processing foundation: migration 0012, PostgreSQL-authoritative assets/jobs/results, a narrow
  provider-media boundary, bounded stream/signature validation, protected development storage, deterministic
  fake providers, and retry/quarantine/retention/deletion services. `P5-T01D` adds a disabled-by-default
  PostgreSQL-authoritative normalized-turn assembler with migration 0013, ordered message membership,
  bounded quiet/max deadlines, optional advisory presence, and an opaque BullMQ wake-up. Production media
  download/provider choices, live WAHA presence, Agent consumption, admin knowledge UI, and multimodal
  customer workflow remain pending. P5-T02 adds a fixed, disabled-by-default Tool Gateway with six
  customer-safe Core API operations, strict Zod contracts, scoped service authentication, trusted booking
  confirmation, and Core API-owned idempotency. It is independently testable but is not connected to the
  production graph, an LLM, a channel, or customer-facing responses. P5-T03 adds a standalone
  disabled-by-default bounded classifier over finalized turns. P5-T04 adds a disabled-by-default deterministic
  booking subgraph over finalized turns, with strict slot state, authoritative tool sequencing, review-version
  confirmation, stable idempotency, and the separate `ifixnow.booking.v1` checkpoint namespace. It remains
  unregistered from global production routing and does not generate customer responses or channel messages.
  P5-T05 adds a separate disabled-by-default status subgraph with strict exact-reference parsing, the
  current reference-only verification policy, bounded lookup retry/timeout/expiry, safe public-status
  projection, and the `ifixnow.status.v1` checkpoint namespace. It uses only `get_public_status`, does not
  mutate status or create customer messages, and remains unregistered from global routing.
- **HTTP transport hardening is implemented at the application boundary.** P3-T04 adds exact-origin
  CORS/preflight handling, credentials only for approved staff/admin cookie routes, trusted-proxy and
  Host/protocol validation, production-like HTTPS enforcement, opt-in HSTS, security headers/CSP, bounded
  request headers and endpoint-specific bodies, safe method handling, and category rate limits with `429`
  responses. The limiter is currently single-process; deployed proxy/certificate provisioning, edge/WAF
  controls, distributed counters, and operational monitoring remain pending. See
  [HTTP_SECURITY.md](../../server/security/HTTP_SECURITY.md).
- **Accepted Agent/governance/security direction, implementation status is mixed.** [ADR-007](../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md)
  selects an explicit typed LangGraph StateGraph for customer orchestration, [ADR-008](../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md)
  selects LangSmith observability only after application-side privacy filtering, [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
  requires individual staff identities plus separate scoped service identities, and [ADR-010](../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
  requires durable inbox/outbox records with database-enforced idempotency. P3-T01 implements individual
  staff identities and RBAC; P3-T02 implements the service identity boundary, while LangGraph, LangSmith,
  inbox/outbox, and future service endpoint integration remain pending.
- **Accepted conceptual contracts, with implementation status mixed.** [Shared contracts](../../docs/architecture/contracts/README.md)
  define version 1 shapes for normalized inbound/outbound messages, booking drafts, Tool Gateway
  requests/results, error envelopes, escalation ticket state, and health status. P1-T05 adds shared Zod
  schemas for the implemented Core API request/response boundaries, P5-T01B implements the normalized
  message contract, P5-T02 implements the fixed Tool Gateway boundary, and P6-T03 implements the
  PostgreSQL booking-draft persistence foundation. Future Agent production integration, escalation, queue,
  and health-readiness contracts remain conceptual and implementation pending.
- **Threat model accepted, runtime controls mixed.** [P0-T04 threat model](../../docs/security/threat-model/README.md)
  documents current prototype risks, target-architecture threats, assets, trust boundaries, abuse cases,
  and mitigation mappings. P3-T03 implements the application provider-secret injection, plaintext
  prevention, and redaction controls; queues, Agent, connectors, deployment, privacy, and observability
  controls remain pending unless explicitly marked implemented above.
- **Delivery baseline accepted, implementation status is mixed.** [P0-T05 delivery plan](../../docs/delivery/README.md)
  defines development, test, staging, and production boundaries plus configuration, deployment, CI/CD,
  migration, backup, rollout, rollback, incident, and readiness gates. It does not create Docker, CI/CD,
  staging, production platform binding, backups, monitoring, or runtime infrastructure; P3-T03 implements
  the current application-side secret boundary and local audit tooling.
- **No production data cutover yet.** `PERSISTENCE_DRIVER=postgres` now selects the PostgreSQL runtime
  repository bundle; `PERSISTENCE_DRIVER=json` is an explicit development/test/rollback compatibility mode.
  No production database was contacted or imported by P2-T06. `server/db/migrations/` is authoritative for
  the implemented relational schema, while `server/db/schema.sql` is now only a legacy pointer.
- **PostgreSQL migration, repository, and runtime composition implemented; production cutover pending.** [ADR-011](../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md)
  selects direct `pg` behind Core API repository interfaces, SQL-first versioned migrations, and
  explicit transaction contexts. `pg@8.22.0`, the guarded migration runner, migration metadata/checksums,
  advisory locking, the initial relational schema, repository interfaces, direct PostgreSQL implementations,
  JSON compatibility adapters, an explicit transaction helper, and an explicit runtime composition root now
  exist. P2-T04 provides a guarded, report-producing JSON import tool. P2-T06 connects the API routes to the
  selected repository bundle, verifies migration readiness without auto-running migrations, and exercises
  PostgreSQL API/concurrency/restart/import/backup paths in isolated environments. There is no dual write or
  runtime fallback to JSON; production import, backup policy, and cutover execution remain pending.

- **Booking idempotency is implemented in both runtime modes with different guarantees.** `POST /api/bookings` requires a
  validated opaque `Idempotency-Key`, computes a canonical SHA-256 fingerprint from materially relevant
  validated booking input, reserves the key before the booking write, replays the original public response
  for the same key/fingerprint, and returns a sanitized `409` conflict for changed input. The frontend
  reuses the key for unchanged retries, clears it after validated success, and creates a new key after a
  material draft change. The new ignored idempotency JSON file and per-key same-process serialization
  prevent duplicate same-key writes in this process. PostgreSQL mode reserves, creates, and completes the
  idempotency record in the same database transaction and is covered by isolated concurrent/replay tests.
  JSON mode remains a compatibility path without distributed locking, cross-file transactions, or exactly-once
  semantics.

## Brand/design system

All UI must consume the semantic design tokens defined in [`DESIGN.md`](/DESIGN.md) ("Signal Green") via
Tailwind `@theme` in [`src/index.css`](/src/index.css) and the primitives in
[`src/components/ui.tsx`](/src/components/ui.tsx). See [references/index.md](../references/index.md).
