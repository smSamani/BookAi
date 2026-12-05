---
type: Reference
title: Open Questions and Known Gaps
description: Unresolved or undocumented matters discovered while building this knowledge bundle — treat as uncertain, not fact.
resource: ../../
tags: [project, draft, risk]
status: draft
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: api-contracts
    resource: ../../docs/API_CONTRACTS.md
    title: ATA Repair Backend Contracts (see "What a real system still needs")
  - id: mock-api
    resource: ../../src/api/mockApi.ts
    title: Frontend Core API adapter with no booking fallback
  - id: repair-issues-data
    resource: ../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../server/services/repairIssueService.js
    title: Taxonomy projection and stable-ID compatibility resolution
  - id: repair-issue-test
    resource: ../../server/tests/repair-issues.test.js
    title: Safe taxonomy contract tests
  - id: admin-settings-store
    resource: ../../server/services/adminSettingsStore.js
    title: Admin settings persistence with non-secret provider metadata
  - id: p0-t01-audit
    resource: ../../docs/architecture/current-system-baseline-audit.md
    title: P0-T01 current system baseline audit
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
  - id: langsmith-tracing
    resource: ../../docs/architecture/langsmith-tracing.md
    title: P8-T02 metadata-only LangSmith tracing implementation boundary
  - id: agent-version-metadata
    resource: ../../docs/architecture/agent-version-metadata.md
    title: P8-T04 behavior-version metadata authority and privacy boundary
  - id: agent-version-contract
    resource: ../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 strict release and artifact usage contract
  - id: agent-golden-dataset
    resource: ../../docs/architecture/agent-golden-dataset.md
    title: P8-T05 synthetic dataset authority and evaluator boundary
  - id: agent-golden-dataset-contract
    resource: ../../shared/contracts/agentGoldenDataset.js
    title: P8-T05 strict case and coverage contract
  - id: deterministic-evaluators
    resource: ../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 deterministic evaluator responsibility boundary
  - id: deterministic-evaluator-contract
    resource: ../../shared/contracts/agentEvaluation.js
    title: P8-T06 strict observation and report contract
  - id: online-monitoring
    resource: ../../docs/architecture/online-monitoring-and-alerts.md
    title: P8-T07 online monitoring and alert boundary
  - id: online-monitoring-contract
    resource: ../../shared/contracts/onlineMonitoring.js
    title: P8-T07 strict monitoring snapshot and alert contracts
  - id: online-monitoring-service
    resource: ../../server/services/onlineMonitoring.js
    title: P8-T07 bounded process-local monitoring service
  - id: release-gate-doc
    resource: ../../docs/architecture/release-gate-in-ci.md
    title: P8-T09 release-gate policy and evidence boundary
  - id: release-gate-contract
    resource: ../../shared/contracts/releaseGate.js
    title: P8-T09 strict release policy and manifest contract
  - id: release-gate-runner
    resource: ../../scripts/release/releaseGate.mjs
    title: P8-T09 fixed-command local release verifier
  - id: database-readme
    resource: ../../server/db/README.md
    title: PostgreSQL migration and cutover boundary
  - id: json-import
    resource: ../../server/db/JSON_IMPORT.md
    title: Guarded JSON-to-PostgreSQL import contract
  - id: database-config
    resource: ../../server/db/config.js
    title: Fail-closed database URL and SSL configuration
  - id: database-test
    resource: ../../server/tests/db-migrations.test.js
    title: Safe migration configuration and schema tests
  - id: test-safety
    resource: ../../server/db/testSafety.js
    title: Fail-closed PostgreSQL test-target and destructive-operation guards
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Validated Redis and BullMQ queue configuration
  - id: queue-foundation
    resource: ../../server/queues/README.md
    title: Redis/BullMQ foundation status and deferred operations
  - id: queue-tests
    resource: ../../server/tests/queue-redis.integration.test.js
    title: Explicit-target isolated Redis integration coverage
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: P4-T03 local WAHA deployment foundation and open production work
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: Digest-pinned localhost-only WAHA Compose service
  - id: waha-config-test
    resource: ../../infra/tests/waha-config.test.mjs
    title: Safe static WAHA deployment checks
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: P4-T04 WhatsApp adapter boundary and pending workflows
  - id: whatsapp-adapter
    resource: ../../server/integrations/whatsapp/adapter.js
    title: WAHA WEBJS adapter implementation
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic adapter behavior tests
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
  - id: conversation-processing-migration
    resource: ../../server/db/migrations/0009_conversation_processing.sql
    title: Durable conversation-processing batch and membership migration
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
  - id: outbox-dispatcher-config
    resource: ../../server/config/outboxDispatcher.js
    title: Validated Outbox dispatcher configuration
  - id: outbox-dispatcher-service
    resource: ../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: outbox-dispatcher-tests
    resource: ../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher verification
  - id: outbox-dispatcher-redis-tests
    resource: ../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher verification
  - id: conversation-ordering-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: P4-T08 conversation-ordering architecture and verification boundary
  - id: conversation-ordering-config
    resource: ../../server/config/conversationProcessing.js
    title: Validated conversation-processing configuration
  - id: conversation-ordering-tests
    resource: ../../server/tests/conversation-ordering.test.js
    title: PostgreSQL and Redis conversation-ordering verification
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
  - id: telegram-config
    resource: ../../server/config/telegram.js
    title: Telegram admin configuration and exact ID validation
  - id: telegram-test
    resource: ../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin verification
  - id: recipient-target-protector
    resource: ../../server/security/recipientTargetProtector.js
    title: AES-256-GCM protected WhatsApp recipient-target service
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Validated protected recipient-target configuration
  - id: recipient-target-test
    resource: ../../server/tests/recipient-target-protector.test.js
    title: Protected recipient-target unit tests
  - id: identity-threat-analysis
    resource: ../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: test-database
    resource: ../../server/db/testDatabase.js
    title: Generated-schema PostgreSQL test lifecycle and cleanup
  - id: test-storage
    resource: ../../server/db/testStorage.js
    title: Protected runtime JSON and temporary fixture storage helper
  - id: test-runbook
    resource: ../../server/db/TEST_DATABASE.md
    title: PostgreSQL test isolation and migration recovery runbook
  - id: runtime-config
    resource: ../../server/config/runtime.js
    title: Explicit persistence-driver and environment validation
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central provider-secret injection and validation
  - id: redaction
    resource: ../../server/security/redaction.js
    title: Secret redaction for diagnostics and errors
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Secret classification and manual migration boundary
  - id: secret-test
    resource: ../../server/tests/secrets.test.js
    title: Secret configuration, settings, redaction, and audit tests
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
  - id: secret-audit
    resource: ../../scripts/security/audit-secrets.js
    title: Read-only redacted repository secret audit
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
  - id: service-identity-test
    resource: ../../server/tests/service-identities.test.js
    title: Focused service identity lifecycle and security tests
  - id: runtime-composition
    resource: ../../server/createRuntime.js
    title: Explicit JSON/PostgreSQL runtime composition root
  - id: runtime-cutover
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: postgres-safety-test
    resource: ../../server/tests/db-postgres-safety.test.js
    title: PostgreSQL concurrency and restart persistence tests
  - id: backup-restore-test
    resource: ../../server/tests/db-backup-restore.test.js
    title: PostgreSQL backup and restore reconciliation test
  - id: api-postgres-test
    resource: ../../server/tests/api-postgres.test.js
    title: Explicit JSON runtime and PostgreSQL API-boundary test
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
  - id: contracts-index
    resource: ../../docs/architecture/contracts/README.md
    title: Accepted conceptual contract index
  - id: threat-model
    resource: ../../docs/security/threat-model/README.md
    title: Accepted baseline system threat model
  - id: delivery-plan
    resource: ../../docs/delivery/README.md
    title: Accepted delivery and environment baseline
  - id: delivery-open-readiness
    resource: ../../docs/delivery/operational-readiness-checklist.md
    title: Operational readiness gates and open decisions
  - id: catalog-data
    resource: ../../server/data/catalog.js
    title: Backend-owned website device catalog records
  - id: catalog-service
    resource: ../../server/services/catalogService.js
    title: Catalog authority, filtering, lookup, and custom-device metadata
  - id: catalog-api
    resource: ../../server/app.js
    title: Catalog validation for estimates and bookings
  - id: catalog-client
    resource: ../../src/api/client.ts
    title: Frontend catalog response types and API client
  - id: catalog-step1
    resource: ../../src/components/Step1DeviceIssue.tsx
    title: Frontend catalog picker and visible API failure handling
  - id: catalog-test
    resource: ../../server/tests/catalog.test.js
    title: Safe catalog contract tests
  - id: estimate-service
    resource: ../../server/services/estimateService.js
    title: Authoritative estimate calculation, versioning, and custom-device handling
  - id: booking-context
    resource: ../../src/context/BookingContext.tsx
    title: API-driven estimate state and submit gate
  - id: pricing-test
    resource: ../../server/tests/pricing.test.js
    title: Safe pricing contract tests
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
    title: Zod runtime dependency declaration
  - id: media-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: P5-T01C secure media-processing foundation
  - id: media-component
    resource: ../../okf/architecture/components/media-processing.md
    title: P5-T01C media-processing component record
  - id: media-migration
    resource: ../../server/db/migrations/0012_media_processing_foundation.sql
    title: P5-T01C additive media-processing schema
  - id: media-tests
    resource: ../../server/tests/media-processing-postgres.test.js
    title: P5-T01C isolated media lifecycle verification
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware turn assembly boundary
  - id: turn-assembly-component
    resource: ../../okf/architecture/components/turn-assembly.md
    title: P5-T01D turn-assembly component record
  - id: turn-assembly-config
    resource: ../../server/config/turnAssembly.js
    title: P5-T01D turn-assembly configuration
  - id: turn-assembly-migration
    resource: ../../server/db/migrations/0013_presence_aware_turn_assembly.sql
    title: P5-T01D additive normalized-turn schema
  - id: turn-assembly-tests
    resource: ../../server/tests/turn-assembly-postgres.test.js
    title: P5-T01D isolated turn-assembly verification
  - id: master-plan
    resource: ../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
  - id: agent-foundation-doc
    resource: ../../docs/architecture/langgraph-foundation.md
    title: P5-T01 LangGraph foundation architecture and boundaries
  - id: agent-foundation
    resource: ../../agent/src/index.js
    title: P5-T01 Agent foundation module
  - id: agent-checkpoint-test
    resource: ../../agent/tests/checkpoint-postgres.integration.test.js
    title: Real isolated PostgreSQL checkpoint verification
  - id: approved-knowledge-doc
    resource: ../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A approved knowledge gateway boundary
  - id: approved-knowledge-component
    resource: ../../okf/architecture/components/approved-knowledge-gateway.md
    title: P5-T01A governed knowledge component record
  - id: approved-knowledge-service
    resource: ../../server/services/knowledgeService.js
    title: P5-T01A knowledge lifecycle and customer-safe gateway service
  - id: approved-knowledge-migration
    resource: ../../server/db/migrations/0011_approved_knowledge_gateway.sql
    title: P5-T01A additive knowledge and audit migration
  - id: approved-knowledge-tests
    resource: ../../server/tests/knowledge-gateway.test.js
    title: P5-T01A lifecycle, visibility, audit, and concurrency verification
  - id: agent-tool-gateway-doc
    resource: ../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 Tool Gateway architecture and boundaries
  - id: agent-tool-gateway-component
    resource: ../../okf/architecture/components/agent-tool-gateway.md
    title: P5-T02 Tool Gateway component record
  - id: agent-tool-gateway-registry
    resource: ../../agent/src/tools/registry.js
    title: P5-T02 fixed tool registry and authorization policy
  - id: agent-tool-gateway-context
    resource: ../../agent/src/tools/context.js
    title: P5-T02 trusted context and booking idempotency derivation
  - id: agent-tool-gateway-core
    resource: ../../server/services/agentToolCoreService.js
    title: P5-T02 customer-safe Core API tool service
  - id: agent-tool-gateway-tests
    resource: ../../agent/tests/tool-gateway-core-api.integration.test.js
    title: P5-T02 isolated Core API tool verification
  - id: intent-classifier-doc
    resource: ../../docs/architecture/intent-classifier.md
    title: P5-T03 bounded intent classifier architecture and boundaries
  - id: intent-classifier-component
    resource: ../../okf/architecture/components/intent-classifier.md
    title: P5-T03 classifier component record
  - id: intent-classifier-contract
    resource: ../../shared/contracts/intentClassification.js
    title: P5-T03 strict classifier contracts
  - id: intent-classifier-tests
    resource: ../../agent/tests/intent-classifier.test.js
    title: P5-T03 classifier security and behavior tests
  - id: intent-classifier-evaluation
    resource: ../../agent/tests/intent-classifier-evaluation.test.js
    title: P5-T03 synthetic evaluation verification
  - id: booking-flow-doc
    resource: ../../docs/architecture/booking-conversation-flow.md
    title: P5-T04 booking conversation flow architecture
  - id: booking-flow-component
    resource: ../../okf/architecture/components/booking-conversation-flow.md
    title: P5-T04 booking conversation component record
  - id: booking-flow-contract
    resource: ../../shared/contracts/bookingConversation.js
    title: P5-T04 strict booking workflow contracts
  - id: booking-flow-tests
    resource: ../../agent/tests/booking-flow.test.js
    title: P5-T04 deterministic booking flow verification
  - id: status-flow-doc
    resource: ../../docs/architecture/status-conversation-flow.md
    title: P5-T05 status conversation flow architecture
  - id: status-flow-contract
    resource: ../../shared/contracts/statusConversation.js
    title: P5-T05 strict status workflow contract
  - id: status-flow-tests
    resource: ../../agent/tests/status-flow.test.js
    title: P5-T05 deterministic status flow verification
  - id: repair-guidance-doc
    resource: ../../docs/architecture/repair-guidance-flow.md
    title: P5-T06 repair-guidance architecture and deferred boundaries
  - id: repair-guidance-component
    resource: ../../okf/architecture/components/repair-guidance-flow.md
    title: P5-T06 repair-guidance component record
  - id: repair-guidance-tests
    resource: ../../agent/tests/guidance-flow.test.js
    title: P5-T06 repair-guidance focused verification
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
  - id: structured-extraction-doc
    resource: ../../docs/architecture/structured-booking-extraction.md
    title: P6-T02 structured booking extraction architecture and boundaries
  - id: structured-extraction-contract
    resource: ../../shared/contracts/structuredExtraction.js
    title: P6-T02 strict extraction input/result contracts
  - id: structured-extraction-parser
    resource: ../../agent/src/structured-extraction/extractor.js
    title: P6-T02 deterministic candidate parser
  - id: structured-extraction-tests
    resource: ../../agent/tests/structured-extraction.test.js
    title: P6-T02 focused extraction and security tests
  - id: booking-draft-doc
    resource: ../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 booking draft persistence architecture and boundaries
  - id: booking-draft-contract
    resource: ../../shared/contracts/bookingDraft.js
    title: P6-T03 strict booking-draft-v1 contract
  - id: booking-draft-service
    resource: ../../server/services/bookingDraftService.js
    title: P6-T03 draft service and stable error mapping
  - id: booking-draft-repository
    resource: ../../server/repositories/postgres/postgresBookingDraftRepository.js
    title: P6-T03 PostgreSQL draft repository
  - id: booking-draft-migration
    resource: ../../server/db/migrations/0014_booking_draft_persistence.sql
    title: P6-T03 additive booking draft schema migration
  - id: booking-draft-tests
    resource: ../../server/tests/booking-draft-postgres.test.js
    title: P6-T03 isolated PostgreSQL lifecycle and concurrency tests
  - id: booking-lifecycle-doc
    resource: ../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 booking draft lifecycle architecture and boundaries
  - id: booking-lifecycle-contract
    resource: ../../shared/contracts/bookingDraftLifecycle.js
    title: P6-T05 strict lifecycle contracts
  - id: booking-lifecycle-service
    resource: ../../server/services/bookingDraftLifecycleService.js
    title: P6-T05 lifecycle transition service
  - id: booking-lifecycle-migration
    resource: ../../server/db/migrations/0015_booking_draft_lifecycle.sql
    title: P6-T05 additive lifecycle migration
  - id: booking-lifecycle-tests
    resource: ../../server/tests/booking-draft-lifecycle.test.js
    title: P6-T05 isolated PostgreSQL lifecycle tests
  - id: temporary-switching-doc
    resource: ../../docs/architecture/temporary-intent-switching.md
    title: P6-T06 temporary intent switching architecture and boundaries
  - id: temporary-switching-service
    resource: ../../server/services/conversationWorkflowContextService.js
    title: P6-T06 bounded context service
  - id: temporary-switching-repository
    resource: ../../server/repositories/postgres/postgresConversationWorkflowContextRepository.js
    title: P6-T06 PostgreSQL context repository
  - id: temporary-switching-migration
    resource: ../../server/db/migrations/0016_conversation_workflow_context.sql
    title: P6-T06 additive context migration
  - id: temporary-switching-tests
    resource: ../../agent/tests/temporary-intent-switching-postgres.integration.test.js
    title: P6-T06 isolated context integration tests
  - id: phase6-acceptance-closure
    resource: ../../docs/architecture/phase6-acceptance-closure.md
    title: Phase 6 acceptance matrix and disposable PostgreSQL closure evidence
  - id: escalation-doc
    resource: ../../docs/architecture/escalation-state-machine.md
    title: P7-T01 durable escalation state foundation and boundaries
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
    resource: ../../server/tests/escalation-ticket-postgres.integration.test.js
    title: P7-T01 isolated PostgreSQL lifecycle, ownership, and concurrency tests
  - id: unknown-answer-doc
    resource: ../../docs/architecture/unknown-answer-policy.md
    title: P7-T02 deterministic unknown-answer policy and deferred boundaries
  - id: unknown-answer-contract
    resource: ../../shared/contracts/unknownAnswerPolicy.js
    title: Versioned unknown-answer policy contracts
  - id: unknown-answer-policy
    resource: ../../agent/src/policies/unknownAnswerPolicy.js
    title: Trusted policy evaluation without raw-question authority
  - id: unknown-answer-service
    resource: ../../server/services/unknownAnswerEscalationService.js
    title: P7-T01 ticket-creation orchestration for eligible policy results
  - id: unknown-answer-tests
    resource: ../../agent/tests/unknown-answer-policy.test.js
    title: P7-T02 policy contract and decision tests
  - id: unknown-answer-server-tests
    resource: ../../server/tests/unknown-answer-escalation.test.js
    title: P7-T02 orchestration and security-boundary tests
  - id: unknown-answer-postgres-tests
    resource: ../../server/tests/unknown-answer-escalation-postgres.integration.test.js
    title: P7-T02 isolated PostgreSQL ownership and replay tests
  - id: ticket-deduplication-doc
    resource: ../../docs/architecture/ticket-deduplication.md
    title: P7-T03 deterministic active-ticket deduplication boundary
  - id: ticket-deduplication-contract
    resource: ../../shared/contracts/ticketDeduplication.js
    title: Strict opaque-fingerprint deduplication contracts
  - id: ticket-deduplication-service
    resource: ../../server/services/ticketDeduplicationService.js
    title: Policy-to-persistence ticket deduplication service
  - id: ticket-deduplication-migration
    resource: ../../server/db/migrations/0018_escalation_ticket_deduplication.sql
    title: P7-T03 active-ticket partial unique index migration
  - id: ticket-deduplication-tests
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
  - id: escalation-queue-doc
    resource: ../../docs/architecture/escalation-dashboard-queue-foundation.md
    title: P7-T09 queue projection, staff authorization, and privacy boundary
  - id: escalation-queue-component
    resource: ../architecture/components/escalation-dashboard-queue.md
    title: P7-T09 escalation queue component record
  - id: escalation-queue-contract
    resource: ../../shared/contracts/escalationQueue.js
    title: P7-T09 strict queue query and projection contracts
  - id: escalation-queue-service
    resource: ../../server/services/escalationQueueService.js
    title: P7-T09 cursor-bound queue projection service
  - id: escalation-queue-repository
    resource: ../../server/repositories/postgres/postgresEscalationQueueRepository.js
    title: P7-T09 PostgreSQL queue read model
  - id: escalation-queue-tests
    resource: ../../server/tests/escalation-queue.test.js
    title: P7-T09 queue contract, HTTP, and redaction tests
  - id: escalation-queue-postgres-tests
    resource: ../../server/tests/escalation-queue-postgres.integration.test.js
    title: P7-T09 isolated PostgreSQL queue tests
---

These are things this investigation could not resolve from the repository alone, or risks worth a human
decision. Do not present them as settled fact; verify against current code before acting on them.

## Catalog, pricing, issue-taxonomy, and booking authority boundaries are implemented

P1-T01 implemented and verified the catalog portion of the Core API source-of-truth direction. The
backend now exposes the website's smartphone, tablet, and smartwatch selections through
`GET /api/devices?category=all`, including stable identifiers, active/custom markers, relationships for
category and brand filters, and explicit custom-device capability metadata. The customer Step 1 picker
and staff pricing selector consume those backend responses; they no longer import a separate production
catalog. Known `deviceId` values are validated by the backend, and omitted IDs are treated as explicit
custom input rather than as a known model.

This is **Implemented** and **Verified** by the focused non-destructive catalog tests and the production
frontend build.

P1-T02 now makes the backend's repair-issue configuration and estimator the authoritative pricing path.
`POST /api/estimates` returns numeric TRY `minPrice`/`maxPrice`, `estimatedMinutes`, assumptions,
customer-safe issue summaries, a pricing version, a bounded `validUntil`, warnings, and an explicit
manual-assessment flag. The frontend requests this estimate through the existing API client, displays
the returned currency, and blocks booking submission until the estimate request is ready. `POST
/api/bookings` recomputes the estimate from the validated device, issue IDs, service method, and current
server settings; client preview values are not persisted.

P1-T03 now makes the backend taxonomy authoritative. `server/data/repairIssues.js` defines stable IDs,
canonical English labels, existing Turkish translations, active state, supported device categories,
display order, icon metadata, and pricing relationships. `GET /api/repair-issues` returns active,
customer-safe records; the frontend loads them through the existing API client and does not keep a second
production issue list. `diagnostics` is the canonical ID for the legacy `other` label, with exact legacy
labels resolved only by a narrow server compatibility adapter.

Custom repair context remains bounded untrusted `description` text on a booking intake, not an entry in the
known taxonomy and not a fabricated precise price. Inactive definitions remain in backend configuration so
legacy stored booking records remain readable, while new estimates and bookings reject inactive IDs. The
P1-T04 now removes the browser-only booking fallback. The frontend adapter sends booking creation only
to the Core API, validates the returned reference, and keeps the form open with a retryable error when
the request fails. No browser-generated booking reference or in-memory confirmed booking remains.

[ADR-002](../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) resolves the
architectural authority question: the Core API must become the production source of truth for catalog,
repair-issue taxonomy, pricing, estimates, service-area decisions, booking references, repair status,
and customer-safe booking information. Catalog, pricing, issue-taxonomy, production booking success, and
same-process booking retry authority are implemented; API versioning, PostgreSQL transaction/constraint
hardening, future language expansion, and final quote/legal wording remain open.

## P1-T01 through P1-T05 follow-ups

- **Implemented:** backend catalog coverage, `/api/devices` metadata and filtering, frontend catalog
  consumption, stable known-device IDs, and bounded explicit custom-device input.
- **Verified:** unknown IDs and mismatched labels receive controlled errors; catalog responses are
  deterministic and customer-safe; catalog failure is visible and does not substitute a second production
  catalog.
- **Implemented and verified in P1-T02:** Core API TRY estimator authority, numeric estimate bounds,
  assumptions/version/validity metadata, server-side booking recomputation, admin override application,
  and safe custom-device manual assessment.
- **Implemented and verified in P1-T03:** backend repair-issue taxonomy authority, stable IDs, EN/TR
  translations already present in the product, active-state handling, applicability, pricing links,
  customer-safe API projection, frontend consumption, and legacy label compatibility.
- **Implemented and verified in P1-T04/P1-T06:** production booking requires a valid Core API response
  and backend-generated reference; API/network failures are visible, retryable, and do not create a
  browser booking. P1-T06 keeps the same opaque key for unchanged retries, replays completed results,
  rejects changed reuse, and reconciles a persisted booking by its server ID/reference where the JSON
  result write was interrupted.
- **Implemented and verified in P1-T05/P1-T06:** current Core API requests and responses use shared Zod
  runtime schemas from `shared/contracts/`, including the idempotency-key primitive; the frontend derives
  its API types from the shared declarations, and public/staff projections plus the standard error
  envelope are explicitly validated. Future conceptual Agent/tool/draft/message contracts, API versioning,
  production auth, and PostgreSQL transaction enforcement remain open.

## Provider secret migration status

P3-T03 resolves the architectural question: provider values must not be stored in JSON or ordinary
PostgreSQL admin settings. `GEMINI_API_KEY` and `OPENAI_API_KEY` are now resolved only from the injected
runtime environment/platform boundary. Admin settings may retain only safe reference identifiers, and
staff responses expose configured/source/reference metadata without previews or values. Legacy JSON
plaintext is detected, excluded from provider resolution, and protected from destructive settings writes.

Still open: the deployment platform that owns production secret injection, promotion/rollback procedure,
external provider rotation ownership, and whether a future approved secret manager is introduced. No
production value was transferred or rotated by Codex.

## Staff authentication and service identity follow-ups

P3-T01 implements PostgreSQL staff users, Node `scrypt` password verification, opaque database-backed
sessions, central RBAC, protected staff/admin routes, authenticated actor attribution, login lockout, and
JSON fail-closed behavior. P3-T02 implements separate PostgreSQL service identities, explicit scopes,
hashed opaque credentials, staff-only lifecycle management, immediate-revoke rotation, expiry/cleanup,
service bearer middleware, CLI safeguards, and JSON fail-closed service auth. See
[conventions/security.md](../conventions/security.md), [STAFF_AUTH.md](../../server/security/STAFF_AUTH.md),
and [SERVICE_IDENTITIES.md](../../server/security/SERVICE_IDENTITIES.md).

Still open: production account and service-credential provisioning, external identity or SSO, MFA, password
recovery/invites, session refresh policy, the final production secret-management platform and external
rotation workflow, distributed login/service rate limiting, service-action audit record design, internal
Agent endpoint contracts, and public tracking/Repair Chat verification. P3-T04 implements the application
HTTP boundary and in-process category limits; distributed counters, production proxy/certificate binding,
edge/WAF enforcement, external monitoring delivery, and deployment-level monitoring remain open; P8-T07
implements only the bounded process-local metrics, health, and alert foundation.

## P3-T04 HTTP boundary

P3-T04 implements and verifies the current application-side transport controls: exact-origin CORS and
preflight handling, credentials only for approved staff/admin cookie routes, production-like Origin/Referer
CSRF checks for state-changing cookie requests, trusted-proxy and Host/protocol validation, HTTPS/HSTS
guards, security headers/CSP, bounded request headers and endpoint-specific bodies, `TRACE`/405 method
safety, and category rate limits with `429`/`Retry-After`. The limiter is in-process and intentionally not
a substitute for Redis/distributed enforcement. P8-T07 adds process-local metrics and deterministic alert
evaluation without changing the public health projection. Actual TLS termination, certificate management,
edge limits, WAF, external alert delivery, and deployment-specific origins remain undecided or operational.

## Production deployment and CI configuration remain open

No production `Dockerfile`, IaC, or GitHub Actions workflow was found in the repository. `.github/` and
`.claude/` contain only bundled AI-coding-tool skill/prompt packs (design, UI styling, etc.), not project
CI. P4-T03 adds a local `infra/compose/compose.waha.yml` foundation only; it does not document or prove a
production deployment process. Hosting, production topology, CI, certificates, and release ownership
remain open.

## No frontend automated tests

There is no frontend unit/component/e2e test setup. The backend has safe catalog and pricing contract
suites plus the broader destructive API suite. UI changes should be manually verified in a browser (see
[workflows/testing.md](../workflows/testing.md)).

## JSON compatibility and PostgreSQL runtime persistence

`server/db/schema.sql` is a legacy pointer; versioned migrations and PostgreSQL repositories define the
implemented relational runtime path. `bookingStore.js` and `adminSettingsStore.js` still read/write flat
JSON files in `server/storage/` when `PERSISTENCE_DRIVER=json` is selected. Treat the SQL migration history
as authoritative for PostgreSQL persistence and `BackendBooking` in [`src/api/client.ts`](/src/api/client.ts)
as the public API shape.

[ADR-001](../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md) resolves the
architectural persistence direction: PostgreSQL is the intended durable production source of truth, and
JSON files may remain only as temporary prototype/local compatibility until migration. P2-T02 implements
the approved `pg` dependency, guarded migration runner, migration metadata/checksums/advisory lock, and
initial core schema. P2-T03 implements repository contracts, direct `pg` repositories, JSON compatibility
adapters, and an explicit transaction helper. P2-T04 provides validated dry-run/apply tooling,
checksum-verified backups, conflict reporting, and one-transaction import through those repositories.
P2-T06 adds explicit runtime repository selection, readiness checks, and isolated cutover verification;
production import, production backup operations, and the production cutover decision remain deferred.

## P0-T01 through P0-T03 decisions still open

The 2026-08-01 baseline audit confirmed the existing gaps above and added these human-decision points:

- Resolved by [ADR-002](../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) and
  implemented in P1-T04/P1-T06: production must not silently show a browser-only mock booking reference
  when the Core API is unavailable. The current booking path has no automatic or explicit browser booking
  mock; unchanged retries reuse the server idempotency key.
- Resolved by [ADR-003](../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md): the future
  conversational Agent must be a separately started runtime inside the monorepo. Exact package layout,
  hosting, authentication method, and deployment pipeline remain deferred.
- Resolved by [ADR-004](../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md):
  future operational asynchronous processing will use Redis and BullMQ, while PostgreSQL remains
  authoritative for business records and idempotency. P4-T01 implements the bounded queue registry,
  environment-specific namespaces, default retry/retention options, explicit lifecycle, internal health,
  and safe test-target rules. Its 23-case integration suite is verified against a disposable localhost-only
  Redis instance. Redis hosting and provisioning, worker concurrency, production retry and
  retention policy, lock/debounce implementation, queue monitoring, and business producers/workers remain
  deferred.
- Resolved by [ADR-005](../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md): the
  WhatsApp pilot will use WAHA Core with WEBJS behind a replaceable adapter, with unofficial connector
  risk accepted for the pilot. Exact WAHA version, Docker topology, session backup, media/voice support,
  reconnection thresholds, official API migration timing, opt-in wording, and legal/compliance review
  remain deferred.
- Resolved by [ADR-006](../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md):
  unknown/non-authoritative Agent questions will use durable escalation tickets, and Telegram is the
  initial non-authoritative admin notification/reply channel. One-admin-versus-group, topics, categories,
  priority, SLA, business hours, reminders, expiry, claim/reopen flow, human takeover integration,
  localized copy, and staff dashboard task behavior remain deferred.
- Resolved by [ADR-007](../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md): the
  future customer Agent orchestration will use an explicit typed LangGraph StateGraph instead of a
  free-running generic Agent for the full lifecycle. Exact graph package versions, node boundaries,
  checkpoint schema/retention, runtime mode, model provider, prompts, confidence thresholds, migration
  strategy, human takeover routing, and FAQ retrieval remain deferred.
- Resolved by [ADR-008](../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md):
  LangSmith is accepted for observability/evaluation only after application-side privacy filtering, with
  local audit remaining authoritative. Cloud versus hybrid/self-hosted mode, retention, sampling,
  redaction library, encryption, access roles, evaluator thresholds, dataset approval, costs, regional
  requirements, and privacy wording remain deferred.
- P8-T02 now implements the narrower application-owned tracing boundary: disabled by default, explicitly
  configured, metadata-only, post-commit, stably correlated to the PostgreSQL local run, and isolated from
  customer processing when the provider fails. It does not resolve the hosting, retention, sampling,
  access-role, or broader PII-redaction questions above; P8-T03 and later Phase 8 work remain open.
- P8-T04 resolves the provenance shape and authority boundary: new local runs persist an immutable
  `agent-behavior-version-metadata-v1` snapshot with explicit `used`, `not_used`, or `legacy_unknown`
  semantics, production-like releases come from explicit `APP_RELEASE_VERSION`, and LangSmith receives
  only the persisted safe projection. Model/provider selection, prompt authoring, graph production routing,
  datasets, evaluators, budgets, and release gates remain deferred to later Phase 8 work; P8-T07 now owns
  the bounded process-local online monitoring boundary.
- P8-T05 resolves the initial dataset authority and coverage boundary: the repository owns a synthetic,
  versioned `agent-golden-dataset-v1` manifest covering every Master Plan section 20.5 scenario. Case
  assertions remain declarative, P8-T04 release expectations remain symbolic, and evaluators, thresholds,
  budgets, release gates, and external LangSmith dataset administration remain deferred; P8-T07 consumes
  validated evaluator results without rerunning them.
- P8-T06 resolves the deterministic evaluator boundary: structured observations are evaluated by stable
  booking, tool, authority, tracking, privacy, and escalation rules with bounded safe evidence and an
  aggregate report. Missing evidence is `unavailable`, not a pass. No LLM judge, provider call, persistence,
  budget, CI release gate, or dashboard was added; P8-T07 consumes these results as bounded online
  observations while threshold governance, external operations, and durable monitoring remain deferred.
- P8-T08 resolves the first cost/latency policy boundary: strict `latency-budget-policy-v1`,
  `cost-budget-policy-v1`, observation, and `budget-evaluation-result-v1` contracts use UTC windows,
  bounded deterministic aggregation, explicit missing-evidence statuses, and no customer/business IDs.
  Local-run and Outbox timing are authoritative latency sources. The current LangSmith/runtime boundary
  has no authoritative normalized token pricing, so cost remains `unavailable` or `not_applicable`; no
  pricing table, token estimate, persistence, provider call, alert rule, customer enforcement, or CI release
  verdict was added. Reviewed policy thresholds, pricing authority, and durable retention remain open.
- P8-T09 resolves the repository release-verification boundary: `release-gate-policy-v1` defines
  `pull_request`, `main`, `release_candidate`, and `production_promotion` profiles; `release-evidence-manifest-v1`
  records bounded gate results; checked-in dataset integrity, deterministic evaluator evidence, privacy
  redaction, and budget contracts are validated without raw logs or secrets. Required production evidence
  is fail-closed, including authoritative cost evidence, while pull-request/main jobs require no production
  credentials or live providers. GitHub Actions uses read-only permissions and pinned action commits; staging,
  deployment, rollback execution, dashboards, and external provider operations remain outside P8-T09.
- Resolved for the P5-T01 foundation by the implementation and current official package review: the exact
  LangGraph package set, root `agent/` module layout, deterministic foundation graph/version, opaque
  conversation-derived thread format, fixed checkpoint namespace, explicit setup command, and local Studio
  export are selected and verified. Checkpoint retention/cleanup, production Agent startup and deployment,
  model/provider, tools, Studio operator access, and customer-facing routing remain deferred to later work.
- Resolved by [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md) and
  implemented for the PostgreSQL runtime by P3-T01/P3-T02: production staff access uses individual
  identities, Node `scrypt` password hashes, opaque database-backed cookie sessions, centralized RBAC,
  seeded roles, failed-login lockout, final-admin protection, authenticated actor attribution, and a
  separate scoped service-principal boundary with hashed expiring credentials, rotation, revocation,
  disablement, and JSON fail-closed behavior. MFA/SSO, password reset and invites, session rotation and
  refresh policy, production provisioning, final secret-management platform and external rotation workflow,
  service action audit records, distributed login/service rate limiting, and public tracking verification
  remain deferred. P3-T03 implements the application secret-injection and plaintext-prevention boundary;
  P3-T04 implements the application-side rate-limit, TLS/protocol, CORS, header, and request-boundary
  controls. Distributed and deployment-level enforcement remain deferred.
- Resolved by [ADR-010](../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md): future
  inbound/outbound channel processing must use durable inbox/outbox records and database-enforced
  idempotency. Exact schemas, retention, encryption, claiming, isolation, retry/backoff, dead-letter UI,
  receipt mapping, reconciliation, payload limits, media outbox, and archival remain deferred.
- Resolved by [ADR-012](../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md):
  a previously unseen direct WhatsApp identity may remain unlinked to a customer and may have an unlinked
  conversation. Customer linkage requires an authenticated website handoff or an audited staff-assisted
  action; display names, phone equality, tracking references alone, message content, and LLM inference are
  not ownership proof. Group chats are unsupported for initial customer operations. The additive nullable
  migration, nullable-aware repositories, verification handoff, dispute/relink workflow, retention,
  deletion, consent, and legal/privacy approval remain pending.
- Partially resolved by [P0-T03 shared contracts](../../docs/architecture/contracts/README.md) and
  [P1-T05 shared Zod API contracts](../../docs/API_CONTRACTS.md): version 1 conceptual contracts still
  define normalized inbound/outbound messages, booking drafts, Tool Gateway requests/results, error
  envelopes, escalation ticket state, and health status, while P1-T05 implements shared Zod validation
  for the current HTTP API. Exact database schemas, connector mappings, future Agent/tool schemas,
  authorization mechanisms, thresholds, localized copy, and product/legal details remain deferred.
- Documented by [P0-T04 threat model](../../docs/security/threat-model/README.md): current and future
  security risks, abuse cases, trust boundaries, and mitigation ownership are now mapped. P3-T04 implements
  and verifies the current application HTTP controls; unresolved security/privacy/product/infrastructure
  decisions below remain open rather than silently resolved.
- Framed by [P0-T05 delivery plan](../../docs/delivery/README.md): development, test, staging, and
  production boundaries are now accepted delivery direction, with deployment, CI/CD, configuration,
  migration, backup, rollout, rollback, incident, and readiness rules documented. Runtime implementation
  is pending; staging, production, CI/CD, backups, health monitoring, and infrastructure do not exist yet.
- Whether public tracking should keep returning repair-chat `messages` and `assignedTechnician`.
- What customer verification/provenance is required before public Repair Chat writes remain enabled.
- Whether the `brand === 'Other'` step-2 direct-submit path is intended while submit validation still
  requires customer name and phone.

## P1-T06 implementation status

The booking endpoint now requires `Idempotency-Key`, uses a canonical validated-input fingerprint, and
returns the completed public booking response for safe same-key retries. Changed reuse returns
`idempotency_key_conflict`; an active reservation returns `idempotency_request_in_progress`. The browser
stores the key only in the in-memory booking context, reuses it for an unchanged retry, and clears it after
success. Browser refresh still loses that in-memory key and draft state, so refresh recovery and production
database-backed idempotency remain open Phase 2 hardening questions. The current mechanism is **Implemented**
and **Verified** for same-process isolated tests, but is not distributed or exactly-once.
- Whether the frontend may fetch USD/TRY rates from a third-party public endpoint in production.
- Which hosting provider, region, single-host versus multi-host topology, Node runtime pinning policy,
  CI/CD provider, container registry, secret-management platform, DNS provider, TLS management, backup
  provider, backup retention, RPO, RTO, log/monitoring/alerting platform, exact staging and production
  domains, tracking URL policy, branch protection, production approval roles, deployment frequency,
  maintenance windows, migration tooling, blue/green versus rolling deployment, canary percentage,
  incident severity model, data residency, LangSmith region/hosting, WAHA hosting topology, and connector
  recovery ownership will be approved.
- Which external authentication provider/SSO and MFA policy, password recovery/invite policy, service
  credential mechanism, secret-management platform, public tracking and Repair Chat verification policy,
  distributed rate-limit
  thresholds, retention/deletion policy, LangSmith hosting/region/sampling/access roles, WAHA opt-in and
  pilot risk wording, Telegram admin topology/SLA, security monitoring platform, incident-response
  ownership, hosting topology, key rotation frequency, and backup recovery objectives will be approved.

## P2-T01 database access approach

[ADR-011](../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md) accepts
direct `pg` behind repository interfaces, SQL-first versioned migrations under
`server/db/migrations/`, explicit transaction contexts, isolated PostgreSQL testing, and controlled JSON
import/cutover. P2-T01 and the access decision are **Implemented** as direction: `pg@8.22.0` is installed
and P2-T02 provides the migration runner, while P2-T03 provides repository interfaces, direct `pg`
implementations, JSON compatibility adapters, and explicit transaction handling. P2-T06 implements the
explicit runtime driver selection and composition boundary. Provider/topology, pool sizing policy,
transaction isolation tuning, production import approval, and production cutover remain open.

## P2-T02 core schema migrations

P2-T02 is **Implemented** for the database foundation. `pg@8.22.0`, `npm run db:migrate`,
`npm run db:migrate:status`, SQL migrations under `server/db/migrations/`, the `schema_migrations` table,
checksum mismatch detection, advisory locking, explicit migration transactions, fail-closed URL/SSL
configuration, safe static tests, and an isolated PostgreSQL test lifecycle now exist. P2-T03 repository
implementation and P2-T06 runtime composition are complete; JSON import rehearsal and production cutover
remain separate operator-controlled work.

## P2-T03 repository interfaces

P2-T03 is **Implemented** for the persistence boundary. `server/repositories/` now defines booking,
message, settings, and idempotency interfaces; direct parameterized `pg` implementations; explicit row
mappers; stable repository errors; and JSON compatibility adapters around the existing stores.
`server/db/transaction.js` provides explicit begin/commit/rollback/release handling, and atomic repository
operations use one transaction context. P2-T06 makes the composition root select either PostgreSQL or JSON
explicitly; PostgreSQL mode is used for runtime API verification and has no JSON fallback or dual write.
JSON remains available only as an explicit compatibility mode.

Static interface, SQL-safety, mapper, JSON-compatibility, and fake-transaction tests pass. P2-T05 provides
the explicit safe `TEST_DATABASE_URL` guard, generated-schema integration lifecycle, runtime JSON protection,
concurrency/restart coverage, and strict-mode handling for missing prerequisites. P2-T06 adds runtime API,
concurrency, restart, import-to-runtime, and backup/restore verification against isolated targets. Production
cutover and production backup operations remain open.

## P2-T04 JSON import tooling

P2-T04 is **Implemented** as a guarded migration tool, not as a runtime cutover. `server/db/JSON_IMPORT.md`
defines the fixed source files, read-only source policy, checksum-verified external backup, safe report
format, conservative customer matching, duplicate/conflict policy, status-history/message/idempotency/
settings transformations, explicit `IMPORT_DATABASE_URL` target, and transaction/reconciliation behavior.
`npm run db:import-json:dry-run` performs no database or source write. Apply mode remains an operator-controlled
operation requiring an explicit source directory, backup confirmation, and safe target confirmation.
Production execution, production restore drills, and the production cutover decision remain deferred.

## P2-T05 test database safety

P2-T05 is **Implemented** for the test-safety boundary. `server/db/testSafety.js` accepts only an explicit
`TEST_DATABASE_URL`, rejects production-like environments/hosts and unsafe target names, and prevents test
helpers from falling back to `DATABASE_URL` or `IMPORT_DATABASE_URL`. `server/db/testDatabase.js` creates
owner-verified generated schemas, sets `search_path` on checked-out clients, applies the immutable
migrations, and drops only the generated schema on success or failure. `server/db/testStorage.js` protects
the active JSON files with byte and SHA-256 checksums while API tests use fictional temporary files.

The PostgreSQL safety tests cover constraints, repository persistence, import reruns, concurrent bookings,
same-key idempotency, transaction failure isolation, pool recreation, and backup/restore reconciliation.
The repository's active JSON storage remains protected by the test helpers. The latest serial-safe aggregate
over the complete `server/tests/*.test.js` set passed 260/260 with zero failures and zero skips. Node's
package-script argument ordering does not force file-level serialization when a concurrency flag is appended
after the glob, so Redis stop/start suites that share one disposable target must use the repository's
file-serial invocation; no test is hidden or skipped. `REQUIRE_POSTGRES_TESTS=true` makes missing PostgreSQL
or backup-tool prerequisites fail rather than skip. P2-T06 verifies the runtime composition and isolated
cutover path; CI provisioning, production backup policy, production import/cutover, production Redis,
multi-instance behavior, and broader Redis/messaging/Agent test infrastructure remain open. P4-T01 now
verifies its 23-case Redis integration suite against a disposable localhost-only Redis target.

## P4-T02 messaging persistence foundation

P4-T02 is **Implemented** for the PostgreSQL persistence foundation. Migration 0006 adds customer-scoped
channel identities, conversations, inbound events, and outbox records, and extends the existing messages
table with channel-neutral fields and constraints. Direct `pg` repositories implement ownership checks,
database-backed deduplication, safe projections, conversation-local replies, retryable outbox claims, and
caller-owned transaction composition. The focused suite uses only a generated schema and fictional fixtures.
ADR-012 accepts an additive nullable-ownership shape for direct WhatsApp first contact. Migration 0007
implements that shape without rewriting migration 0006; repository support and P4-T05 tests cover unlinked
identity/conversation/message persistence and explicit identity linking without rewriting conversation history.

The following remain open and are not implied by the schema: production PostgreSQL cutover, message-payload
encryption/key management, retention and archival, Telegram notification/reply handling, Agent integration,
customer linking authorization, and public or staff API exposure. P4-T08 implements the accepted
conversation-ordering/debounce infrastructure with a default placeholder processor. The corrective Phase 4
acceptance observer can let the first eligible direct sender claim one durable run using internal UUIDs, create
one idempotent Outbox response, and preserve `ready_for_agent`; its live local WAHA gate passed, while general
Agent/customer response behavior remains open.
P4-T06A implements the protected direct recipient-target and Outbox delivery-safety prerequisites;
P4-T06 implements the dispatcher code and its live Redis/BullMQ gate passed against a disposable local
target. The gate verified real enqueueing, competing Workers, PostgreSQL-owned retry/exhaustion, stale
recovery, namespace cleanup, and Redis stop/start recovery; a hard stop requires a fresh queue runtime and
dispatcher restart. Production Redis provisioning and production delivery remain pending. P4-T05 implements
the authenticated private WhatsApp ingress and persist-first path; JSON
mode remains a website-only compatibility path and fails closed for enabled channel ingress.

## P4-T05A WhatsApp customer identity policy

[ADR-012](../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
resolves the policy blocker that prevented P4-T05 from handling a new direct WhatsApp identity safely.
The accepted direction is unlinked-first: persist an authenticated direct identity and conversation
without inventing a customer, then link only through an approved website handoff or audited staff action.
Group chats cannot create customer operations. The policy and its additive persistence prerequisite are now
implemented; customer-link verification and audited staff workflows remain open.

## P4-T05 authenticated WhatsApp ingress

P4-T05 is **Implemented** for the private PostgreSQL ingress boundary. The route verifies WAHA's raw-body
SHA-512 HMAC before parsing JSON, applies bounded body/header/rate controls, accepts only `message` and
`session.status`, persists the inbound event before resolving direct identity/conversation/message records,
and deduplicates event IDs, payload hashes, and message IDs transactionally. Direct first contacts remain
unlinked; groups and session-status events create no customer records. JSON mode fails closed, and the
ingress transaction creates no Outbox record, booking, Agent run, response, media download, or real WhatsApp
traffic. When P4-T08 is enabled, a best-effort opaque conversation wake-up occurs only after PostgreSQL commit.

Still open: production WAHA registration and webhook provisioning, secret rotation and deployment binding,
message-payload encryption/key management, retention and archival, customer-link verification, Redis
provisioning, outbound media/voice handling, monitoring, and production rollback/runbook ownership. P4-T06A
implements the recipient-target and delivery-safety prerequisites; P4-T06 adds the disabled-by-default
durable text Outbox dispatcher but does not perform real WhatsApp delivery.

## P4-T06A Outbox delivery-safety prerequisites

P4-T06A is **Implemented** for the narrow persistence and security foundation that was blocking a safe
dispatcher. Deterministic channel-identity hashes remain lookup and uniqueness material; direct WhatsApp
recipient targets are validated and stored only as versioned AES-256-GCM envelopes bound to the identity
context. The application-injected encryption key is distinct from the webhook HMAC key, is never persisted
or included in projections, and is required when protected WhatsApp ingress is enabled. Group targets remain
unsupported and historical identities without a protected target remain non-sendable.

Migration 0008 requires every sendable Outbox row to reference one matching canonical outbound message and
adds explicit lease ownership, expiry, processing-start timing, and send-phase fields. Repository primitives
support claim, pre-submission recovery, submission-start marking, provider-acceptance recording, safe
transient rescheduling, ambiguous-outcome quarantine, and post-submission stale recovery. P4-T06 consumes
these primitives through the PostgreSQL-authoritative scanner, opaque `outbound-dispatch` job, delivery
Worker, and Adapter boundary; no automatic ambiguous-outcome replay exists.

Still open: key rotation and erasure operations, message-body protection, protected-target backfill and
reconciliation policy, production lease/debounce values, Redis provisioning and operational verification,
Provider receipt reconciliation, production cutover, retention/legal policy, and operational monitoring.
These remain implementation or product decisions rather than claims of completed real delivery.

## P4-T07 Telegram admin bot skeleton

P4-T07 implements the Phase 4 administration-channel foundation only. The native Telegram adapter is
disabled by default, uses process-injected token/secret configuration, requires both exact decimal User and
Chat allow-lists, accepts only authenticated `message` text updates, and provides read-only `getMe`/
`getWebhookInfo` health plus explicit registration and fixed approved-Chat test-message operations.
Synthetic tests pass. The duplicate `update_id` cache is intentionally bounded and process-local because
the skeleton creates no business state.

The 2026-08-04 live operator gate passed with injected credentials: `getMe`, `getWebhookInfo`, and exactly
one fixed non-PII test message through the existing CLI. The returned Chat was validated against the
configured allow-listed test Chat. No public HTTPS Webhook was registered and no inbound Telegram Update
was tested. Still open: deployment/rotation, operational monitoring, and public Webhook delivery. Phase 7
escalation tickets, Telegram reply correlation, customer answer delivery, Agent behavior, and Telegram
Redis/Outbox effects and the later Telegram ticket workflows remain outside this skeleton. P4-T08 conversation
ordering is implemented separately; P7-T01 now provides the separate durable ticket foundation.

## P4-T06 Outbox dispatcher

P4-T06 is **Implemented for the verified local dispatcher boundary**: the code path, focused unit suite,
isolated PostgreSQL suite, and dedicated Redis/BullMQ suite pass with a synthetic Adapter. The scanner uses
bounded batches and stable `outbox-<UUID>` job IDs on `outbound-dispatch`; jobs contain only `{ outboxId }`.
The Worker claims through the existing lease protocol, commits `submission_started` before `sendText`,
keeps recipient plaintext out of Redis/logs, and persists accepted, safe transient, permanent, or ambiguous
outcomes. Public health only exposes safe dispatcher enabled/status fields.

Still open: production Redis provisioning, connector/session operational runbooks, ACK processing, manual
reconciliation of future `outcome_unknown` records, delivery/read state handling, real-account operations,
and production rollout. The separate Phase 4 corrective gate used one controlled live session/message; this
does not establish production delivery or general customer messaging.

## P4-T08 conversation ordering

P4-T08 is **Implemented for the verified local ordering boundary**. Migration 0009 adds durable
`conversation_processing_batches` and `conversation_processing_batch_messages` records. The scanner and
Worker use the fixed `conversation-processing` queue, `process-conversation` job name, stable
`conversation-<UUID>` job ID, one BullMQ attempt, and the exact `{ conversationId }` payload. PostgreSQL
owns message membership, deterministic `created_at ASC, id ASC` ordering, batch leases, retry availability,
and stale recovery. Redis provides only the namespaced token-owned lock and operational queue wake-up.

The service applies bounded rapid-message debounce and maximum wait, serializes one conversation across two
Workers, and allows different conversations to proceed concurrently. The WhatsApp ingress requests a wake-up
only after its PostgreSQL transaction commits. A Redis hard stop leaves PostgreSQL work eligible and requires
a fresh queue runtime/service restart; automatic reconnect is not claimed. The focused suite passed 9/9 with
zero skips against disposable PostgreSQL and Redis targets, including lock renewal, ownership protection,
Worker restart, namespace cleanup with a surviving sentinel, and stop/start recovery. The default processor
only produces `ready_for_agent`; the acceptance observer is a separate local gate. Its first eligible direct
sender claim uses internal UUIDs and does not establish Agent consumption or production customer responses.
The live acceptance run and WAHA/backend restart matrix completed without a duplicate reply. Production Redis,
retention, monitoring, and cross-host load behavior remain open.

## Phase 4 messaging acceptance corrective gate

The corrective acceptance boundary is implemented and the local live gate is closed. The
`server/tests/phase4-acceptance.test.js` suite passed 19/19 with zero skips against disposable PostgreSQL and
Redis, proving the durable internal first-sender claim, one deterministic canonical response, one idempotent
Outbox row, opaque queue work, and `ready_for_agent`. The live gate accepted one controlled direct message,
created one acceptance Outbox action, and produced one fixed reply through WAHA. WAHA container restart,
session stop/start, and backend runtime restart recovered without a duplicate reply; acceptance mode was then
disabled.

The original provider envelope is not retained by the current inbox schema. A safe reconstructed
provider-shaped payload was replayed twice with the same event ID and returned duplicate success without a new
message, batch, Outbox row, or reply. This is not exact byte replay of the original provider event. Production
deployment, general customer replies, Agent behavior, and Phase 5 remain pending. The complete external
identity must remain outside source, tests, OKF, logs, queue payloads, and database metadata.

## Phase 5 Agent foundation and knowledge/multimodal planning

The root Master Plan remains the long-term plan: Phase 4 is complete and Phase 5 is in progress. P5-T01 is
complete as a production-disabled deterministic LangGraph foundation with a read-only `ready_for_agent`
adapter, explicit PostgreSQL checkpoints, real isolated resume/isolation verification, and synthetic local
Studio export. The backend portion of P5-T01A is complete: it provides a PostgreSQL-backed, staff-authorized,
versioned knowledge lifecycle and an internal customer-safe approved-guidance gateway. The Admin UI, seeded
content, and Agent consumption remain planned. P5-T01B is now implemented as a strict shared
`NormalizedTurn`/`TurnPart` contract and repository-safe normalizer. P5-T01C is implemented as a
disabled-by-default secure media foundation: migration 0012, PostgreSQL-authoritative assets/jobs/results,
trusted provider-reference resolution, bounded stream/signature validation, protected development storage,
deterministic fake providers, and explicit retry/quarantine/retention/deletion behavior. The WAHA media
download implementation and approved production transcription/image providers remain pending. P5-T01D is
implemented as a disabled-by-default PostgreSQL-authoritative assembler with bounded quiet/max deadlines,
optional advisory presence input, and an opaque queue wake-up. Live WAHA presence, production provider
readiness, Agent consumption, semantic grouping, and production deployment remain open.

The implemented knowledge scope separates admin-managed, versioned, approved, and auditable explanatory
guidance from structured operational facts, while keeping catalog, pricing, coverage, booking, and status
authority in their existing services. It uses exact `en`/`tr` locale matching, trusted effective/expiry
windows, immutable-after-review versions, same-transaction audit attribution, and bounded content
validation. No customer-facing Agent or public knowledge route consumes it yet. Future normalized turns may
contain text, voice, image, caption, document, and reply relationships. Presence is optional advisory input
only; PostgreSQL remains authoritative for durable messages, media assets/jobs/results, and turn membership,
while Redis is limited to operational wake-up/locking/queue use. The P5-T01C foundation is bounded,
validated, idempotent, access-controlled, auditable, and retention-governed, but it does not claim a production
media provider or object-storage deployment.

Production object storage and key-management topology, malware scanning, approved production transcription
and image-description providers, exact production MIME/codec policy, legal retention periods, provider cost
and data-region policy, provider live acceptance testing, checkpoint retention/cleanup, Agent deployment,
presence compatibility, semantic grouping policy, and production turn-assembly rollout remain open for
dedicated tasks. P5-T01B closed the normalized part type list, strict field boundary, ordering validation,
internal reply-reference shape, and no-migration decision for contracts; P5-T01C and P5-T01D add local/test
foundations without claiming those production decisions are settled.

P5-T02 is now implemented and closes the initial Tool Gateway boundary questions: the registry contains
exactly `search_device`, `list_issues`, `calculate_estimate`, `validate_service_area`, `create_booking`, and
`get_public_status`; each has strict request/result schemas, a fixed Core API route, a required service
scope, and bounded timeout/retry metadata. The gateway injects the configured PostgreSQL-backed service
identity, keeps the token out of context/logs, and exposes no generic HTTP, database, staff, file, shell,
WhatsApp, or Telegram operation. Booking creation requires trusted confirmation and a stable key derived
from opaque conversation context; Core API persistence, reference generation, and idempotency remain
authoritative. `validate_service_area` reuses `catalog.read` because the existing scope registry has no
separate service-area scope; adding one is deferred.

Still open are production service-credential provisioning/rotation, exact deployment topology, a separate
service-area scope, graph adapter shape, model/provider selection, LLM tool selection, production Agent
startup, and customer-facing conversation behavior. The final isolated gateway and Agent verification passed
without a migration or dependency; the serial server aggregate had zero failures with only the two existing
named-container Redis outage checks skipped.

P5-T03 is now implemented as a standalone, stateless, disabled-by-default intent classifier. It accepts a
finalized `NormalizedTurn`, projects ordered safe content without raw media, channel identities, phone
numbers, addresses, secrets, or provider payloads, and returns only `booking`, `status`, `repair_guidance`,
`human_help`, or `unknown` through a strict result schema. Explicit human, status, booking, and narrow
guidance rules are deterministic and precedence-ordered; low confidence, ambiguity, unsupported language,
prompt injection, invalid provider output, and missing providers fall back to `unknown`. A strict provider
interface and deterministic fake exist, but no approved production model adapter or live provider call was
added. The 100-example synthetic evaluation reports 100% accuracy, complete per-class recall, 100% injection
schema compliance, and zero unsafe route escapes. No persistence or migration was needed, and no Tool
Gateway, Core API, database, Outbox, customer response, or production LangGraph route is invoked.

Still open for later tasks are approved model/provider selection and calibration, durable classification
results, global graph routing, supported-language expansion, customer-facing response generation, and
channel/outbox delivery. P5-T04 is implemented as a separate disabled-by-default booking subgraph: it
requires trusted booking intent or an explicit internal invocation, accepts finalized `NormalizedTurn`
input, uses only the five booking-safe Tool Gateway operations, persists resumable state under
`ifixnow.booking.v1`, and requires a subsequent customer-authored confirmation tied to the current review
version. It does not use `get_public_status`, write Core API tables directly, calculate prices, create
references, send messages, or register global production routing. Address, consent, payment, localized copy,
and later status/escalation flows remain open product and implementation decisions.

P5-T05 now provides a separate disabled-by-default status subgraph: it requires trusted status intent or
explicit internal invocation, accepts only an exact customer-authored booking reference, uses only
`get_public_status`, persists resumable state under `ifixnow.status.v1`, and emits safe internal directives.
The current gateway contract has no verification field, so the flow deliberately does not invent one; public
tracking verification policy remains open and the reserved `awaiting_verification` state is not reachable.
Global routing, customer responses, status mutation, and channel delivery remain pending.

P5-T06 now provides a separate disabled-by-default repair-guidance subgraph. It accepts a finalized
`NormalizedTurn`, uses only fixed-key exact-locale P5-T01A Knowledge Gateway reads, preserves multimodal
evidence trust, prioritizes narrow urgent-safety signals, and returns bounded source-attributable plans or
safe directive-only escalation. It does not use the business Tool Gateway, direct Core API/PostgreSQL
access, diagnosis, pricing, booking, status mutation, ticket creation, or channel delivery. No production
guidance or safety corpus is seeded. The P6-T07 policy supplies only `en`/`tr` locale selection; approved
production corpus ownership/content, model/provider selection, global routing, customer-facing response
activation, human escalation integration, and live provider delivery remain open.

P5-T07 now provides a separate disabled-by-default customer response boundary. It maps every implemented
P5-T04, P5-T05, and P5-T06 directive to an immutable `v1` template in the complete `en`/`tr` locale set,
projects only bounded customer-safe variables, rejects stale workflow versions, and queues through a
transactional PostgreSQL Outbox service that resolves the WhatsApp recipient server-side. Booking
confirmation requires authoritative completed booking data; status uses only public projection; guidance
uses only validated approved Knowledge Gateway content. The Agent response layer does not call WAHA,
Telegram, a model, or business repositories directly, and no migration or dependency was needed.
Production global routing, approved corpus population, live customer delivery, and product/legal copy
approval remain open; P5-T07 delivery verification is local/synthetic unless an explicit safe PostgreSQL
test target is supplied. P6-T07 now supplies the separate deterministic `en`/`tr` locale policy, so
supported-locale selection is no longer an open implementation question; expansion beyond these locales and
production copy approval remain open.

## P6-T01 required-field engine

P6-T01 now provides a pure, versioned booking required-field engine with a frozen registry, strict safe
context/result contracts, fixed service-mode applicability, P5-T04-compatible customer-field priority,
dependency blocking, authority-result freshness states, and deterministic invalidation targets. It accepts
only booking workflow `booking-flow-v1`; status and repair-guidance reports are unsupported. The adapter
projects existing P5-T04 state into presence/source/version/fingerprint metadata without returning raw
customer values or authority payloads. The engine does not call tools, Core API, PostgreSQL, Redis, a model,
Outbox, graph routing, or channels, and it has no runtime activation flag because it is not composed into
production yet.

P6-T03 draft persistence/resume is now implemented as a tested PostgreSQL foundation. The explicit
`booking_drafts` record complements the separate LangGraph checkpoint, uses one active or paused draft per
conversation in v1, and supports strict state validation, versioned updates, duplicate-turn idempotency,
restart/delayed-return resume, and deterministic inactivity expiry. P5-T04 is not wired to the service yet.
P6-T04 correction/recalculation is complete as a separate validated correction service: the immutable
dependency matrix, semantic no-op policy, stale authority/review/confirmation state, candidate-only address
state, PostgreSQL concurrency, and P6-T01 re-evaluation are implemented and tested. P6-T05 lifecycle
controls are now implemented and tested: pause/resume preserve the draft, cancel is terminal, and restart
creates a clean child with durable lineage. Still open are multiple-booking intent switching, language
behavior, global routing, customer-facing response activation, product-approved expiry/retention policy,
and the future production integration point.

## P6-T02 structured extraction

P6-T02 now provides a strict bounded extraction input/result contract and deterministic candidate parser for
device, issues, contact, address, schedule, and corrections. It is not authoritative and does not apply
values to P5-T04 state. Explicit customer text/captions take precedence over generated transcript and image
observations; generated content remains tagged and cannot create corrections. The 90-case dataset is
synthetic fixture coverage, not model-quality evidence.

The full address candidate remains downstream-unmapped because P5-T04 and the Core API currently expose
postcode but no authoritative full-address booking field. Schedule remains optional and preference-only.
The provider boundary is explicit but disabled because no approved production model provider exists. P6-T02
does not persist raw extraction output; P6-T04 consumes its validated correction envelope and persists only
bounded correction state through P6-T03. Provider selection and production routing remain open.

## P6-T03 booking draft persistence and resume

P6-T03 is complete as a PostgreSQL-authoritative persistence foundation. Migration `0014` adds a bounded
`booking_drafts` table with a base partial unique active-per-conversation invariant, indexed expiry, workflow
and draft schema versions, last normalized turn, safe extraction/evaluation metadata, and UTC lifecycle
timestamps. Additive migration `0015` extends that invariant to one active-or-paused draft and stores restart
lineage. The repository uses parameterized SQL, transactions, row locks, expected-version updates, and
conversation ownership checks. The service never looks drafts up by phone, email, JID, postcode, or name.

Resume returns an absent/resumable/expired/terminal result and never creates a draft implicitly. Expiry is
based on inactivity, defaults to a bounded technical 24-hour TTL, and creates no booking, response, Outbox,
tool, or channel side effect. Duplicate initial turns and duplicate applied turns are idempotent; concurrent
conflicting updates surface a version conflict. The focused contract and isolated PostgreSQL suites cover
schema rejection, restart simulation, delayed return, expiry boundary, isolation, concurrent create/update,
terminal immutability, P6-T01 projection, and no-booking/no-Outbox side effects.

P6-T04 correction/recalculation is complete as a disabled-by-default foundation. P6-T05 explicit lifecycle
controls are implemented as a separate disabled-by-default foundation. P6-T06 temporary intent switching
is now implemented as a bounded disabled-by-default context foundation. P6-T07 language behavior is now a
separate deterministic disabled-by-default policy foundation; direct P5-T04 production wiring remains open.

## P6-T04 correction and recalculation

P6-T04 applies only strict, validated correction evidence to a conversation-scoped P6-T03 draft. The
versioned `booking-invalidation-v1` matrix follows the audited P5-T04 dependencies: device changes clear
issue selection and estimate but preserve service area; issue changes clear estimate; service mode changes
clear service area and estimate; postcode changes clear service area; contact and schedule changes clear
review only; address is a candidate-only draft value. Review-changing corrections clear the trusted
confirmation, and the P5-T04 version/fingerprint booking guard prevents stale authorization. No Tool Gateway
operation, booking, Outbox, WAHA, Telegram, or customer response is created by the mutator.

Correction commands use expected draft versions, normalized-turn/fingerprint idempotency, atomic bounded
state replacement, and stable conflict/expiry/terminal errors. A fresh P6-T01 evaluation returns the next
system action; recalculation execution remains outside this persistence mutation. Real isolated PostgreSQL
tests verify restart reload, stale-state persistence, same-turn race deduplication, optimistic concurrency,
and cross-conversation isolation. Migration `0015` additively expands the persisted status/index boundary
for paused drafts and restart lineage; migration `0014` remains unchanged.

## P6-T06 multiple bookings and temporary intent switching

P6-T06 resolves the bounded architecture question for the explicit Master Plan requirement to preserve a
booking draft while tracking another booking. Migration `0016` adds one conversation-owned primary booking
workflow reference, one temporary status workflow reference, a context version, and replay-safe context
events. PostgreSQL verifies draft ownership and resumability; a switch does not pause, mutate, or refresh
the booking draft. Return clears only the temporary context and re-evaluates P6-T01. Multiple bookings are
interpreted as serial exact-reference status lookups for historical bookings, not multiple active editable
creation drafts.

The context service does not call business tools, create responses, write Outbox data, send through WAHA or
Telegram, or enable global routing. P6-T07 keeps locale at conversation scope and does not alter the context
service's booking/status ownership. Customer-facing activation and production workflow registration remain
open.

## P6-T07 language behavior

P6-T07 closes the implementation question for first-release customer language: only exact `en` and `tr` are
accepted. `customer-language-policy-v1` uses explicit language choice, clear authored text/captions,
established conversation locale, trusted transcript metadata, and safe fallback in that order. Neutral
tokens, references, postcodes, device names, and weak borrowed words cannot oscillate a conversation. Locale
is persisted by the existing PostgreSQL `conversations.language` field with compare-and-set updates; no new
migration or booking-draft field is needed. The immutable customer-response registry now has fail-closed
structural parity across all 39 EN/TR directives. No translation provider, arbitrary locale expansion,
frontend i18n, global production routing, or Phase 7 behavior was added.

Still open are expansion beyond EN/TR, final product/legal copy approval, approved production guidance corpus
coverage in each locale, global workflow registration, and live customer delivery. The Phase 6 acceptance
matrix was separately audited and is now complete based on the evidence recorded in
[phase6-acceptance-closure.md](../../docs/architecture/phase6-acceptance-closure.md). These open product and
production-activation questions remain unchanged.

## P7-T01 escalation state foundation

P7-T01 is complete as a durable foundation, while Phase 7 remains in progress. The strict
`escalation-ticket-v1` contract persists server-generated opaque ticket UUIDs, trusted conversation/source-turn
ownership, optional opaque workflow/run correlation, bounded categories, safe context, a server-generated
question fingerprint, UTC timestamps, and `escalation-state-machine-v1`. Migration `0017` adds the ticket and
append-only event tables; PostgreSQL is authoritative and the repository uses transaction locks, expected
state versions, and operation IDs for replay safety.

The initial state is `pending`. Explicit transitions support future notification, answer, delivery, failure,
cancel, and expiry workflows; terminal `completed`, `cancelled`, and `expired` tickets cannot reactivate.
This task does not choose semantic deduplication, Telegram correlation, admin authorization, customer delivery,
pending copy, reminders, business hours, or dashboard behavior. Pending escalation remains independent from
booking/status context and does not keep a graph run open. P7-T03 now resolves active-ticket semantic
deduplication; P7-T04 now owns the disabled-by-default Telegram notification intent and provider correlation;
P7-T05 now owns exact authorized admin reply correlation and answer persistence; P7-T06 owns background answer
delivery. P7-T07 now consumes reused-ticket evidence and emits a read-only fixed customer directive. P7-T08
now owns the separate versioned reminder/expiry/business-hours policy; dashboard behavior remains assigned
to P7-T09.

## P7-T02 unknown-answer policy

P7-T02 is complete as `unknown-answer-policy-v1`. The policy consumes only the strict P5-T03 intent result,
trusted P5-T06 guidance outcome metadata, bounded workflow context, language, and content-trust metadata. It
keeps booking, status, and approved guidance local; escalates explicit human requests and trusted unsupported
questions; and clarifies ambiguous, malformed, low-signal, generated-only, or provider-failure evidence.
Security-boundary and prompt-injection evidence receives a safe denial and cannot choose ticket category or
state. P7-T02 creates only a server-owned `pending` ticket through P7-T01, returns normally without waiting,
and preserves booking/status context. Exact operation replay remains P7-T01 infrastructure idempotency.

P7-T03 now provides bounded semantic repeated-question suppression: a server-produced opaque fingerprint is
matched only within the trusted conversation and policy category, and only active `pending`, `notified`,
`answered`, or `delivery_pending` tickets are reused. Terminal tickets are not reused, and concurrent
creation is protected by additive migration `0018`. P7-T04 now adds a separately disabled Telegram
notification intent and worker with additive migration `0019`; provider delivery is bounded and correlated
to the same ticket. P7-T05 now accepts only an authorized text reply to an exact sent notification, stores
one `escalation-admin-answer-v1` record through additive migration `0020`, and atomically transitions only
`notified` tickets to `answered`. P7-T06 now adds a disabled-by-default background customer-answer boundary:
the accepted answer is rendered with fixed EN/TR wrappers, the current trusted WhatsApp identity is resolved
from the ticket conversation, and one existing PostgreSQL Outbox intent is created before the ticket moves to
`delivery_pending`. The existing dispatcher may complete it only after provider acceptance; the design does not
claim distributed exactly-once delivery and does not perform live provider calls in tests. P7-T07 now handles
reused-ticket follow-up using the current server-owned state: `pending` and `notified` receive distinct safe
responses, while `answered` and `delivery_pending` are described as answer delivery in progress. The service
does not mutate tickets, resend Telegram, read answer text, or create Outbox work. P7-T09 remains pending
for dashboard behavior. No product-wide routing or live customer activation is enabled by this task.

## P7-T05 Telegram admin reply correlation

P7-T05 is complete as a narrow inbound Telegram boundary. The existing authenticated Webhook route
normalizes text replies with a required `reply_to_message` target. The reply service rechecks the configured
escalation Chat and stable numeric User allow-list, treats usernames as display metadata only, and passes
only opaque provider identifiers plus bounded normalized answer text to the PostgreSQL repository. The
repository correlates the reply exactly to a sent P7-T04 notification by provider, Chat, and external
message ID, stores one versioned answer, and applies `notified -> answered` in one transaction. Update
replay, message replay, competing replies, terminal tickets, wrong Chat/User, and restart reload are covered
by synthetic and isolated PostgreSQL tests.

P7-T06 consumes the accepted answer through a separate server-owned scheduling callback. It places the
rendered answer in the existing PostgreSQL Outbox and leaves the Telegram reply transaction free of provider
calls; the existing WhatsApp dispatcher owns external submission. Raw Telegram updates, tokens, secrets,
usernames, provider payloads, answer text in Redis, and recipient targets in queue jobs are not persisted.
Live customer activation remains disabled by configuration, while P7-T09 dashboard behavior remains
implementation-pending. P7-T08's reminder/expiry/business-hours behavior is documented separately.

## P7-T06 background customer answer delivery

P7-T06 is complete as a disabled-by-default implementation boundary, not as a live production rollout. A
server-generated callback accepts only opaque ticket, answer, conversation, operation, and timestamp data.
The service reloads the immutable P7-T05 answer, verifies ticket/conversation ownership, resolves the active
WhatsApp identity and protected recipient from PostgreSQL, renders the fixed `escalation-customer-answer-v1`
English/Turkish wrapper without translation or silent truncation, and creates one existing Outbox row under
`escalation-answer-delivery-v1:<answer UUID>`. Scheduling atomically applies `answered -> delivery_pending`;
the Outbox outcome hook applies `delivery_pending -> completed` only after an existing dispatcher records a
sent result.

Focused isolated PostgreSQL tests cover answer-source and recipient authority, one-answer idempotency,
competing workers, restart recovery before and after provider acceptance, duplicate no-op behavior, and
provider-timeout quarantine with a synthetic Adapter. PostgreSQL is authoritative; Redis/BullMQ remains only
operational. Provider-side distributed exactly-once delivery is not claimed, and P7-T07 pending follow-up,
P7-T09 dashboard behavior, global routing, and live customer delivery remain open. P7-T08 now provides the
versioned reminder/expiry/business-hours policy with isolated PostgreSQL evidence and remains disabled by
default.

## P7-T09 escalation dashboard queue foundation

P7-T09 is complete as the final Phase 7 read-model foundation. The Core API now exposes a strict,
read-only `GET /api/staff/ai/escalations` route in PostgreSQL runtime mode. It reuses the existing staff
session and `ai_operations.read` permission, uses PostgreSQL as the queue authority, and returns the
versioned `escalation-queue-v1` projection with bounded keyset pagination and filter-bound opaque cursors.
The default queue includes `pending`, `notified`, `answered`, `delivery_pending`, and `failed`; terminal
history requires an explicit status filter. The projection includes only opaque internal IDs, safe lifecycle
metadata, notification/reminder metadata, answer presence, delivery state, and coarse timing metadata.

No question or answer text, contact data, WhatsApp/Telegram identifiers, provider payloads, leases, tokens,
or model reasoning are returned. The route cannot mutate tickets, send reminders, expire/reopen/reassign,
deliver answers, or trigger human takeover. No migration was required, no queue/provider is consulted for
reads, JSON staff access remains fail-closed, and no React dashboard or Phase 8/9 behavior was added.

Focused contract/HTTP tests and isolated PostgreSQL tests cover strict filters, authorization, read-only
methods, projection redaction, stable pagination, cursor binding, default/terminal queues, reminder and
answer metadata, delivery state, and migration-chain compatibility. Phase 7 acceptance is complete from the
evidence recorded across P7-T01 through P7-T09; dashboard UI and later governance work remain open.

## P4-T03 WAHA deployment foundation

P4-T03 is **Implemented** for a local, disposable deployment boundary. The official ARM64
`devlikeapro/waha:arm-2026.7.2` image is pinned by digest, the WEBJS engine is selected, the API binds
only to localhost, API/HMAC secrets are injected, dashboard and Swagger are disabled, `/app/.sessions`
uses a named volume, and bounded health, restart, resource, log, capability, and privilege controls are
verified. The static checks pass and the local service smoke test uses only a stopped synthetic session;
no real WhatsApp account is paired and no real message is sent.

Still open: x86/other-architecture image strategy, production Docker/Compose or hosting topology, secret
platform and rotation, HTTPS/reverse proxy and public-network policy, session backup/restore, session and
connector monitoring, dedicated business-number procurement, consent/spam/legal review, exact WAHA version
upgrade policy, WEBJS versus other engines, production WAHA webhook registration, outbox/queue integration,
and production rollout/fallback ownership. P4-T04 implements the replaceable connector boundary and P4-T05
implements the private authenticated persistence path; do not infer a live WhatsApp account or production
message workflow from them or the local container.
