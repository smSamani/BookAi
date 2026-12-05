---
type: Workflow
title: Testing
description: What automated test coverage exists and how to run it safely without touching live booking data.
resource: ../../server/tests/
tags: [workflow, testing]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:35:00Z
sources:
  - id: api-test
    resource: ../../server/tests/api.test.js
    title: Backend integration test suite
  - id: catalog-test
    resource: ../../server/tests/catalog.test.js
    title: Safe non-destructive catalog contract suite
  - id: pricing-test
    resource: ../../server/tests/pricing.test.js
    title: Safe authoritative pricing contract suite
  - id: repair-issue-test
    resource: ../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract suite
  - id: booking-submission-test
    resource: ../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary suite
  - id: idempotency-test
    resource: ../../server/tests/idempotency.test.js
    title: Safe isolated booking idempotency integration suite
  - id: booking-idempotency-store
    resource: ../../server/services/bookingIdempotencyStore.js
    title: Injectable idempotency storage used by isolated tests
  - id: contracts-test
    resource: ../../server/tests/contracts.test.js
    title: Safe shared Zod contract and projection suite
  - id: telegram-escalation-notification-test
    resource: ../../server/tests/telegram-escalation-notification.test.js
    title: P7-T04 unit and isolated PostgreSQL notification suite
  - id: telegram-admin-reply-test
    resource: ../../server/tests/telegram-admin-reply.test.js
    title: P7-T05 Telegram reply authorization and normalization suite
  - id: telegram-admin-reply-postgres-test
    resource: ../../server/tests/telegram-admin-reply-postgres.integration.test.js
    title: P7-T05 isolated PostgreSQL correlation, replay, and concurrency suite
  - id: local-run-test
    resource: ../../server/tests/local-run.test.js
    title: P8-T01 local run contract, privacy, and injected-clock suite
  - id: local-run-postgres-test
    resource: ../../server/tests/local-run-postgres.integration.test.js
    title: P8-T01 isolated PostgreSQL local run lifecycle and response-boundary suite
  - id: langsmith-test
    resource: ../../server/tests/langsmith-tracing.test.js
    title: P8-T02 fake-only LangSmith contract, retry, shutdown, and outage-isolation suite
  - id: agent-tracing-safety-test
    resource: ../../agent/tests/tracing-safety.test.js
    title: P8-T02 real compiled graph ambient-tracing isolation suite
  - id: langsmith-doc
    resource: ../../docs/architecture/langsmith-tracing.md
    title: P8-T02 tracing test and no-live-provider boundary
  - id: trace-redaction-test
    resource: ../../server/tests/trace-pii-redaction.test.js
    title: P8-T03 bounded trace PII redaction and provider-payload suite
  - id: trace-redaction-doc
    resource: ../../docs/architecture/pii-redaction.md
    title: P8-T03 redaction test boundary and privacy runbook
  - id: version-metadata-test
    resource: ../../server/tests/agent-version-metadata.test.js
    title: P8-T04 strict behavior-version, configuration, and trace projection suite
  - id: version-metadata-doc
    resource: ../../docs/architecture/agent-version-metadata.md
    title: P8-T04 version metadata test and persistence boundary
  - id: version-metadata-postgres-test
    resource: ../../server/tests/local-run-postgres.integration.test.js
    title: P8-T04 isolated PostgreSQL snapshot, replay, restart, and historical-row tests
  - id: version-metadata-migration-test
    resource: ../../server/tests/db-migrations.test.js
    title: P8-T04 full migration-chain and additive migration tests
  - id: golden-dataset-test
    resource: ../../agent/tests/agent-golden-dataset.test.js
    title: P8-T05 dataset integrity, coverage, privacy, and determinism suite
  - id: golden-dataset-fixture
    resource: ../../agent/tests/evaluation/agent-golden-dataset.js
    title: P8-T05 version-controlled synthetic golden cases
  - id: golden-dataset-contract
    resource: ../../shared/contracts/agentGoldenDataset.js
    title: P8-T05 strict dataset and coverage contract
  - id: deterministic-evaluator-test
    resource: ../../agent/tests/deterministic-evaluators.test.js
    title: P8-T06 deterministic evaluator contract and rule suite
  - id: deterministic-evaluator-doc
    resource: ../../docs/architecture/deterministic-evaluators.md
    title: P8-T06 evaluator evidence and purity boundary
  - id: deterministic-evaluator-contract
    resource: ../../shared/contracts/agentEvaluation.js
    title: P8-T06 strict observation and aggregate-report contract
  - id: online-monitoring-test
    resource: ../../server/tests/online-monitoring.test.js
    title: P8-T07 contract, metric, alert, privacy, lifecycle, and side-effect suite
  - id: online-monitoring-doc
    resource: ../../docs/architecture/online-monitoring-and-alerts.md
    title: P8-T07 monitoring test and no-external-provider boundary
  - id: cost-latency-budgets-test
    resource: ../../server/tests/cost-latency-budgets.test.js
    title: P8-T08 contract, aggregation, privacy, monitoring, and side-effect suite
  - id: cost-latency-budgets-doc
    resource: ../../docs/architecture/cost-latency-budgets.md
    title: P8-T08 budget test and evidence boundary
  - id: release-gate-test
    resource: ../../server/tests/release-gate.test.js
    title: P8-T09 release-gate contract, safety, and workflow suite
  - id: release-gate-contract
    resource: ../../shared/contracts/releaseGate.js
    title: P8-T09 strict release policy and manifest contract
  - id: release-gate-runner
    resource: ../../scripts/release/releaseGate.mjs
    title: P8-T09 fixed-command local release verifier
  - id: release-gate-workflow
    resource: ../../.github/workflows/release-gate.yml
    title: P8-T09 least-privilege CI workflow
  - id: release-gate-doc
    resource: ../../docs/architecture/release-gate-in-ci.md
    title: P8-T09 release-gate operating boundary
  - id: telegram-admin-reply-service
    resource: ../../server/services/telegramAdminReplyService.js
    title: P7-T05 inbound Telegram answer boundary
  - id: telegram-admin-reply-doc
    resource: ../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 reply correlation and persistence runbook
  - id: telegram-admin-reply-migration
    resource: ../../server/db/migrations/0020_escalation_ticket_answers.sql
    title: P7-T05 answer persistence migration
  - id: escalation-answer-delivery-test
    resource: ../../server/tests/escalation-answer-delivery.test.js
    title: P7-T06 answer-delivery contract, rendering, and configuration tests
  - id: escalation-answer-delivery-postgres-test
    resource: ../../server/tests/escalation-answer-delivery-postgres.integration.test.js
    title: P7-T06 isolated PostgreSQL scheduling, idempotency, restart, and failure tests
  - id: escalation-answer-delivery-service
    resource: ../../server/services/escalationAnswerDeliveryService.js
    title: P7-T06 server-owned answer and recipient resolution boundary
  - id: escalation-answer-delivery-contract
    resource: ../../shared/contracts/escalationAnswerDelivery.js
    title: P7-T06 strict delivery and fixed-template contract
  - id: escalation-answer-delivery-doc
    resource: ../../docs/architecture/escalation-customer-answer-delivery.md
    title: P7-T06 background customer answer delivery runbook
  - id: shared-contract-runtime
    resource: ../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: package-json-zod
    resource: ../../package.json
    title: Test scripts and Zod runtime dependency
  - id: package-json
    resource: ../../package.json
    title: test:server script
  - id: queue-config-test
    resource: ../../server/tests/queue-config.test.js
    title: Queue configuration and fail-closed safety tests
  - id: queue-foundation-test
    resource: ../../server/tests/queue-foundation.test.js
    title: Queue registry, retry, lifecycle, and sanitization tests
  - id: queue-integration-test
    resource: ../../server/tests/queue-redis.integration.test.js
    title: Explicit-target isolated Redis integration tests
  - id: queue-test-safety
    resource: ../../server/queues/testSafety.js
    title: Namespace-scoped Redis integration cleanup guard
  - id: queue-docs
    resource: ../../server/queues/README.md
    title: Redis/BullMQ test runbook
  - id: waha-config-test
    resource: ../../infra/tests/waha-config.test.mjs
    title: Safe static WAHA Compose configuration tests
  - id: waha-config-validator
    resource: ../../infra/scripts/validate-waha-config.mjs
    title: WAHA Compose structural validator
  - id: waha-health-probe
    resource: ../../infra/scripts/check-waha-health.mjs
    title: Authenticated bounded WAHA health probe
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: WAHA local Docker verification procedure
  - id: database-readme
    resource: ../../server/db/README.md
    title: PostgreSQL migration test safety and commands
  - id: database-config
    resource: ../../server/db/config.js
    title: Fail-closed database test configuration
  - id: database-test
    resource: ../../server/tests/db-migrations.test.js
    title: Migration static and optional PostgreSQL integration tests
  - id: test-safety
    resource: ../../server/db/testSafety.js
    title: Fail-closed PostgreSQL test-target and destructive-operation guards
  - id: test-database
    resource: ../../server/db/testDatabase.js
    title: Generated-schema PostgreSQL test lifecycle and cleanup
  - id: test-storage
    resource: ../../server/db/testStorage.js
    title: Protected runtime JSON and temporary fixture storage helpers
  - id: test-database-runbook
    resource: ../../server/db/TEST_DATABASE.md
    title: PostgreSQL test isolation and migration recovery runbook
  - id: repository-test
    resource: ../../server/tests/db-repositories.test.js
    title: Repository interface, SQL safety, transaction, and optional PostgreSQL integration tests
  - id: messaging-test
    resource: ../../server/tests/db-messaging.test.js
    title: Messaging persistence integration, safety, and rollback tests
  - id: delivery-safety-test
    resource: ../../server/tests/outbox-delivery-safety.test.js
    title: Isolated protected-recipient and Outbox lease/phase integration tests
  - id: recipient-protector-test
    resource: ../../server/tests/recipient-target-protector.test.js
    title: Protected recipient-target encryption unit tests
  - id: messaging-doc
    resource: ../../docs/architecture/messaging-persistence.md
    title: Messaging persistence test boundary and implementation status
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic WAHA adapter behavior tests
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: Adapter testing and read-only integration boundary
  - id: whatsapp-ingress-test
    resource: ../../server/tests/whatsapp-ingress.test.js
    title: Isolated authenticated WhatsApp ingress integration tests
  - id: whatsapp-ingress-service
    resource: ../../server/services/whatsappIngressService.js
    title: Raw-body HMAC and persist-first ingress service
  - id: telegram-test
    resource: ../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram admin configuration, provider, adapter, service, and HTTP tests
  - id: telegram-config
    resource: ../../server/config/telegram.js
    title: Telegram configuration and exact ID safety boundary
  - id: telegram-doc
    resource: ../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin skeleton verification and live-gate boundary
  - id: agent-foundation-tests
    resource: ../../agent/tests/graph.test.js
    title: P5-T01 deterministic graph tests
  - id: agent-security-tests
    resource: ../../agent/tests/security.test.js
    title: P5-T01 identifier-security tests
  - id: agent-checkpoint-tests
    resource: ../../agent/tests/checkpoint-postgres.integration.test.js
    title: P5-T01 real isolated PostgreSQL checkpoint tests
  - id: agent-studio-tests
    resource: ../../agent/tests/studio.test.js
    title: P5-T01 local Studio export and synthetic invocation tests
  - id: agent-tool-unit-tests
    resource: ../../agent/tests/tool-gateway.test.js
    title: P5-T02 Tool Gateway registry, policy, client, and redaction tests
  - id: agent-tool-integration-tests
    resource: ../../agent/tests/tool-gateway-core-api.integration.test.js
    title: P5-T02 isolated PostgreSQL Core API tool integration tests
  - id: agent-tool-doc
    resource: ../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 Tool Gateway test and implementation boundary
  - id: intent-classifier-tests
    resource: ../../agent/tests/intent-classifier.test.js
    title: P5-T03 classifier contract, projection, rule, provider, injection, and redaction tests
  - id: intent-classifier-evaluation-tests
    resource: ../../agent/tests/intent-classifier-evaluation.test.js
    title: P5-T03 synthetic evaluation and metric tests
  - id: intent-classifier-dataset
    resource: ../../agent/tests/evaluation/intent-dataset.js
    title: P5-T03 repository-safe 100-example classifier dataset
  - id: intent-classifier-doc
    resource: ../../docs/architecture/intent-classifier.md
    title: P5-T03 classifier testing and boundary documentation
  - id: booking-flow-tests
    resource: ../../agent/tests/booking-flow.test.js
    title: P5-T04 booking state, lifecycle, confirmation, restart, and security tests
  - id: booking-flow-postgres-tests
    resource: ../../agent/tests/booking-flow-postgres.integration.test.js
    title: P5-T04 isolated PostgreSQL checkpoint and replay integration test
  - id: booking-flow-doc
    resource: ../../docs/architecture/booking-conversation-flow.md
    title: P5-T04 booking-flow testing and boundary documentation
  - id: status-flow-tests
    resource: ../../agent/tests/status-flow.test.js
    title: P5-T05 status contract, lifecycle, retry, restart, expiry, and redaction tests
  - id: status-flow-postgres-tests
    resource: ../../agent/tests/status-flow-postgres.integration.test.js
    title: P5-T05 isolated PostgreSQL status checkpoint integration test
  - id: status-flow-doc
    resource: ../../docs/architecture/status-conversation-flow.md
    title: P5-T05 status-flow testing and boundary documentation
  - id: guidance-flow-tests
    resource: ../../agent/tests/guidance-flow.test.js
    title: P5-T06 repair-guidance contract, lifecycle, multimodal, safety, and security tests
  - id: guidance-flow-postgres-tests
    resource: ../../agent/tests/guidance-flow-postgres.integration.test.js
    title: P5-T06 isolated PostgreSQL Knowledge Gateway and checkpoint integration tests
  - id: guidance-flow-doc
    resource: ../../docs/architecture/repair-guidance-flow.md
    title: P5-T06 repair-guidance test and verification boundary
  - id: required-field-tests
    resource: ../../agent/tests/required-fields.test.js
    title: P6-T01 required-field registry, contract, state, and parity tests
  - id: required-field-doc
    resource: ../../docs/architecture/required-field-engine.md
    title: P6-T01 testing and boundary documentation
  - id: structured-extraction-tests
    resource: ../../agent/tests/structured-extraction.test.js
    title: P6-T02 structured extraction contract, domain, multimodal, and security tests
  - id: structured-extraction-dataset
    resource: ../../agent/tests/evaluation/structured-extraction-dataset.js
    title: P6-T02 90-case synthetic golden dataset
  - id: structured-extraction-evaluation
    resource: ../../agent/src/structured-extraction/evaluation.js
    title: P6-T02 synthetic extraction metrics
  - id: structured-extraction-doc
    resource: ../../docs/architecture/structured-booking-extraction.md
    title: P6-T02 extraction testing and boundary documentation
  - id: booking-draft-contract-tests
    resource: ../../server/tests/booking-draft-contract.test.js
    title: P6-T03 draft contract, bounded state, security, and configuration tests
  - id: booking-draft-tests
    resource: ../../server/tests/booking-draft-postgres.test.js
    title: P6-T03 isolated PostgreSQL draft lifecycle, restart, expiry, and concurrency tests
  - id: booking-draft-doc
    resource: ../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 persistence and resume verification boundary
  - id: booking-draft-migration
    resource: ../../server/db/migrations/0014_booking_draft_persistence.sql
    title: P6-T03 additive migration under test
  - id: booking-lifecycle-contract-tests
    resource: ../../server/tests/booking-draft-lifecycle-contract.test.js
    title: P6-T05 lifecycle contract and transition tests
  - id: booking-lifecycle-tests
    resource: ../../server/tests/booking-draft-lifecycle.test.js
    title: P6-T05 isolated PostgreSQL lifecycle, expiry, restart, and concurrency tests
  - id: booking-lifecycle-doc
    resource: ../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 lifecycle verification boundary
  - id: booking-lifecycle-migration
    resource: ../../server/db/migrations/0015_booking_draft_lifecycle.sql
    title: P6-T05 additive lifecycle migration under test
  - id: temporary-switching-contract-tests
    resource: ../../agent/tests/temporary-intent-switching.test.js
    title: P6-T06 context contract, policy, ambiguity, and status handoff tests
  - id: temporary-switching-tests
    resource: ../../agent/tests/temporary-intent-switching-postgres.integration.test.js
    title: P6-T06 isolated PostgreSQL switching, preservation, concurrency, and restart tests
  - id: temporary-switching-migration
    resource: ../../server/db/migrations/0016_conversation_workflow_context.sql
    title: P6-T06 additive context migration under test
  - id: unlinked-messaging-migration
    resource: ../../server/db/migrations/0007_unlinked_messaging_identity.sql
    title: Additive nullable ownership migration under test
  - id: delivery-safety-migration
    resource: ../../server/db/migrations/0008_outbound_delivery_prerequisites.sql
    title: Additive Outbox delivery-safety migration under test
  - id: delivery-safety-doc
    resource: ../../docs/architecture/outbox-delivery-safety.md
    title: Outbox delivery-safety verification boundary
  - id: dispatcher-unit-test
    resource: ../../server/tests/outbox-dispatcher.test.js
    title: Outbox dispatcher unit and queue contract tests
  - id: dispatcher-postgres-test
    resource: ../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher integration tests
  - id: dispatcher-redis-test
    resource: ../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher integration tests
  - id: dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: Outbox dispatcher test and operational verification boundary
  - id: conversation-ordering-test
    resource: ../../server/tests/conversation-ordering.test.js
    title: PostgreSQL and Redis conversation-ordering integration tests
  - id: conversation-ordering-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: Conversation-ordering test and recovery boundary
  - id: conversation-ordering-config
    resource: ../../server/config/conversationProcessing.js
    title: Conversation-processing test configuration and bounds
  - id: phase4-acceptance-test
    resource: ../../server/tests/phase4-acceptance.test.js
    title: Phase 4 acceptance configuration, PostgreSQL, and Redis boundary tests
  - id: phase4-acceptance-config
    resource: ../../server/config/phase4Acceptance.js
    title: Fail-closed Phase 4 live-acceptance configuration
  - id: phase4-acceptance-service
    resource: ../../server/services/phase4Acceptance.js
    title: Deterministic acceptance response processor and Outbox idempotency boundary
  - id: phase4-acceptance-doc
    resource: ../../docs/architecture/phase4-messaging-acceptance.md
    title: Phase 4 corrective live-acceptance runbook and evidence boundary
  - id: approved-knowledge-migration-test
    resource: ../../server/tests/db-migrations.test.js
    title: Additive approved-knowledge migration integration coverage
  - id: approved-knowledge-test
    resource: ../../server/tests/knowledge-gateway.test.js
    title: Knowledge lifecycle, publication, visibility, audit, and concurrency tests
  - id: approved-knowledge-api-test
    resource: ../../server/tests/knowledge-api.test.js
    title: Knowledge staff API authentication, RBAC, and actor-attribution tests
  - id: approved-knowledge-service
    resource: ../../server/services/knowledgeService.js
    title: Knowledge service validation and transaction boundary
  - id: approved-knowledge-doc
    resource: ../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A knowledge gateway testing and implementation boundary
  - id: media-unit-test
    resource: ../../server/tests/media-processing.test.js
    title: Media validation, storage, provider, source, and queue contract tests
  - id: media-postgres-test
    resource: ../../server/tests/media-processing-postgres.test.js
    title: Isolated PostgreSQL media lifecycle tests
  - id: media-redis-test
    resource: ../../server/tests/media-processing-redis.integration.test.js
    title: Isolated Redis/BullMQ media queue tests
  - id: media-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: P5-T01C media-processing verification boundary
  - id: turn-assembly-unit-test
    resource: ../../server/tests/turn-assembly.test.js
    title: P5-T01D turn-assembly unit and lifecycle checks
  - id: turn-assembly-postgres-test
    resource: ../../server/tests/turn-assembly-postgres.test.js
    title: P5-T01D isolated PostgreSQL turn-assembly checks
  - id: turn-assembly-redis-test
    resource: ../../server/tests/turn-assembly-redis.integration.test.js
    title: P5-T01D isolated Redis/BullMQ turn-assembly checks
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D testing and lifecycle boundary
  - id: turn-assembly-migration-test
    resource: ../../server/tests/db-migrations.test.js
    title: Migration 0013 discovery and schema safety verification
  - id: json-import-test
    resource: ../../server/tests/db-json-import.test.js
    title: Safe JSON import transformation, backup, report, and apply-guard tests
  - id: json-import-docs
    resource: ../../server/db/JSON_IMPORT.md
    title: JSON import safety and test boundary
  - id: postgres-safety-test
    resource: ../../server/tests/db-postgres-safety.test.js
    title: PostgreSQL concurrency and restart persistence tests
  - id: backup-restore-test
    resource: ../../server/tests/db-backup-restore.test.js
    title: PostgreSQL backup and restore reconciliation test
  - id: api-postgres-test
    resource: ../../server/tests/api-postgres.test.js
    title: Explicit JSON runtime and PostgreSQL API-boundary test
  - id: runtime-config-test
    resource: ../../server/tests/runtime-config.test.js
    title: Explicit persistence-driver configuration tests
  - id: runtime-api-test
    resource: ../../server/tests/api-postgres-runtime.test.js
    title: Isolated PostgreSQL runtime API, concurrency, and restart tests
  - id: runtime-cutover-test
    resource: ../../server/tests/db-runtime-cutover.test.js
    title: Import-to-runtime and backup/restore rehearsal
  - id: runtime-runbook
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover verification and rollback runbook
  - id: staff-auth-test
    resource: ../../server/tests/staff-auth.test.js
    title: Focused PostgreSQL staff authentication and RBAC suite
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Staff authentication and RBAC test boundary
  - id: service-identity-test
    resource: ../../server/tests/service-identities.test.js
    title: Focused scoped service identity lifecycle and security suite
  - id: secret-test
    resource: ../../server/tests/secrets.test.js
    title: Fictional-secret configuration, settings, redaction, and audit suite
  - id: http-security-test
    resource: ../../server/tests/http-security.test.js
    title: Focused CORS, proxy, headers, method, body, rate-limit, and HSTS suite
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: Validated HTTP security configuration exercised by the suite
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: HTTP transport and abuse-control test contract
  - id: secret-audit
    resource: ../../scripts/security/audit-secrets.js
    title: Read-only redacted repository secret audit
  - id: secret-migration-plan
    resource: ../../scripts/security/plan-secret-migration.js
    title: Read-only redacted manual secret migration plan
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
  - id: contracts-index
    resource: ../../docs/architecture/contracts/README.md
    title: Accepted conceptual contract index
  - id: threat-model
    resource: ../../docs/security/threat-model/README.md
    title: Accepted baseline system threat model
  - id: delivery-env
    resource: ../../docs/delivery/environment-strategy.md
    title: Accepted delivery baseline for test environment isolation
  - id: delivery-cicd
    resource: ../../docs/delivery/ci-cd-and-release-process.md
    title: Accepted delivery baseline for CI/CD and release gates
  - id: master-plan
    resource: ../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
---

## What's covered

The repository has Node built-in `node:test` suites covering API contracts, persistence, import, and
database safety. `server/tests/catalog.test.js` spins up a real
`createServer()` instance on an ephemeral port and drives catalog requests with `fetch` without creating
bookings or deleting storage. It covers website catalog completeness, category/brand relationships,
known/unknown IDs, bounded custom devices, safe deterministic responses, Core API consumer checks, and
unchanged TRY estimate behavior. `server/tests/repair-issues.test.js` uses the same non-destructive
harness for the customer-safe taxonomy response, device-category filtering, inactive selection handling,
stable-ID compatibility, and deterministic response checks. `server/tests/pricing.test.js` uses the same
non-destructive harness for
the authoritative TRY estimate response, pricing version/validity, invalid issue handling, custom-device
manual assessment, admin override calculation, and source-level checks that booking and frontend paths do
not trust client prices. `server/tests/api.test.js` uses the same harness for device search,
service-area validation (postcode, province name, GPS-to-district), booking creation + status update +
status lookup, and voice-transcript summarization (local deterministic fallback path, not live
Gemini/OpenAI calls). It redirects booking, idempotency, and admin-settings writes to fictional temporary
files, restores the default paths, and verifies protected runtime storage is unchanged. It must not use real
customer fixtures. `server/tests/booking-submission.test.js` performs source-level checks around the
frontend booking boundary: no browser-generated reference or local booking store, Core API response
validation, controlled failure mapping, pending-submit protection, and confirmation gating. It does not
claim automated component or browser coverage. `server/tests/contracts.test.js` covers the shared Zod
contract and projection boundary. `server/tests/idempotency.test.js` uses temporary booking and
idempotency paths and covers key validation, first-write/replay, server-side pricing, canonical
fingerprinting, changed-request conflicts, and concurrent same-key behavior without reading or modifying
runtime storage. `server/tests/db-repositories.test.js` checks repository interface conformance, explicit
column/parameterized SQL safety, domain mapping, JSON compatibility, stable error mapping, and transaction
commit/rollback/release behavior. Its PostgreSQL integration path is optional, uses only an explicit safe
`TEST_DATABASE_URL`, creates a unique schema, and cleans up that schema; it does not fall back to
`DATABASE_URL`.

`server/tests/staff-auth.test.js` is the focused P3-T01 suite. It uses only an explicitly supplied isolated
PostgreSQL test target and covers scrypt password verification, generic invalid-credential responses,
temporary lockout, opaque cookie sessions, role-based permissions, staff-user administration, final-admin
protection, authenticated actor attribution, logout, and JSON-runtime fail-closed behavior. It creates
fictional users and does not contact production or modify runtime JSON storage.

`server/tests/http-security.test.js` is the focused P3-T04 suite. It uses fictional origins, addresses,
headers, and payloads against ephemeral servers and verifies production-like configuration rejection, exact
CORS/preflight behavior, trusted-proxy and host/protocol validation, security headers/CSP, `TRACE` and
unsupported-method handling, bounded headers/bodies, rate-limit expiry and key bounds, `429`/`Retry-After`,
health availability, and HSTS only for validated HTTPS behind a trusted proxy. It does not call external
services or use real credentials or customer data.

There is no frontend unit, component, or e2e test framework for `src/`. The booking boundary suite is a
safe source-level guard; verify visual and interaction details manually in a browser when browser tooling
is available.

Accepted architectural direction for future Agent/security/messaging testing is implementation pending:
[ADR-007](../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md) requires graph path
and confirmation-gate tests, [ADR-008](../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md)
requires automated redaction and LangSmith-outage tests, [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
requires role/service-scope auth tests. P3-T01 and P3-T02 implement the staff-user/RBAC and service-identity
portions of that direction. [ADR-010](../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
requires duplicate webhook, restart recovery, and dead-letter tests; the current booking idempotency suite
does not claim those future channel/Agent controls.

[Shared contracts](../../docs/architecture/contracts/README.md) add accepted conceptual contract shapes
for future runtime validation. P1-T05 adds `server/tests/contracts.test.js`, which covers the current
shared Zod schemas, error envelope, catalog/taxonomy, estimate bounds, booking input compatibility,
public/staff projection separation, and tracking/chat shapes. Future Agent tool, health-readiness, and
messaging adapter contract tests remain implementation pending; the focused suites do not create bookings.

[P0-T04 threat model](../../docs/security/threat-model/README.md) records the destructive storage-test
risk and maps isolated test persistence/destructive-test guards as required future controls. Runtime
controls for the current test harness are implemented by P2-T05, and P3-T04 adds isolated HTTP security
coverage. Production edge/TLS provisioning, distributed rate limiting, and broader messaging security
coverage remain pending.

[P0-T05 environment strategy](../../docs/delivery/environment-strategy.md) and
[CI/CD plan](../../docs/delivery/ci-cd-and-release-process.md) now define accepted delivery direction for
test isolation: automated tests must use temporary isolated PostgreSQL/Redis once implemented, real
messaging and production model/LangSmith credentials are prohibited in test, destructive tests must never
target production data, and release gates must include OKF validation, documentation-link validation,
secret scanning, dependency/security scanning, contract tests, migration tests, worker restart tests, and
Agent evaluation gates when the relevant runtime exists. PostgreSQL and runtime-JSON isolation are
implemented for the current test harness. P4-T01 adds unit coverage and a Redis integration harness with
explicit `TEST_REDIS_URL` and per-run namespaces; integration cases are skipped when that safe prerequisite
is unavailable. The corrective P4-T01 run executed all 23 queue cases against a disposable localhost-only
`redis:7.4.2-alpine` instance on test database 15; all passed, including sentinel-safe namespace cleanup.
This verifies a single local Redis instance only; production/staging provisioning, multi-instance behavior,
and messaging workflows remain pending. P8-T09 now supplies the repository release-verification boundary,
while release-profile staging and production evidence remain operational prerequisites. The dependency review
updated transitive Vite/PostCSS to 8.5.25, so `npm audit` reports zero vulnerabilities; BullMQ 5.81.3 still
brings deprecated `cron-parser@4.9.0`, and its major-upgrade review remains deferred.

## WAHA deployment checks

P4-T03 adds a no-account static deployment suite and an operator health probe. The static checks are safe
without Docker or credentials:

```bash
node infra/scripts/validate-waha-config.mjs
node --test infra/tests/waha-config.test.mjs
```

The local Docker procedure uses a disposable Compose project, an explicit ignored env file, a digest-pinned
official image, a localhost-only port, and a named session volume. It verifies API-key rejection without a
credential, authenticated service health, an intentionally stopped disposable session, restart persistence,
log redaction, and scoped cleanup. It must never pair a real WhatsApp account, send a real message, use
customer data, or point at a production volume. The health probe distinguishes service health from session
readiness. P4-T04 adds 22 focused synthetic adapter cases for transport, text sends, inbound/session/ACK
normalization, bounded health reads, error mapping, and redaction. They use fictional responses only and
perform no database writes, Redis work, account pairing, or real message send. P4-T05 adds
`server/tests/whatsapp-ingress.test.js`, which uses an explicit safe `TEST_DATABASE_URL`, synthetic raw
WAHA-shaped events, a fixture HMAC secret, and a non-network adapter. It verifies byte-exact authentication,
body limits, event/message deduplication, unlinked direct persistence, concurrent first contact, and
controlled group/session-status behavior, and encrypted direct-recipient persistence; it creates no bookings,
Redis jobs, outbox records, or real traffic. P4-T06A adds the unit
`server/tests/recipient-target-protector.test.js` and the isolated PostgreSQL
`server/tests/outbox-delivery-safety.test.js`. Together they verify authenticated encryption, public-safe
mappings, canonical outbound-message enforcement, lease ownership, durable send phases, and safe stale
recovery. P4-T06 adds the queue/outbox message-flow tests described below; the dedicated Redis/BullMQ
Dispatcher suite passes against an explicit disposable target, while production Redis operation remains
pending.

The P2-T06 runtime suites use the same generated-schema guard. `runtime-config.test.js` verifies explicit
driver selection and production-like fail-closed behavior. `api-postgres-runtime.test.js` verifies the
PostgreSQL composition root, health/readiness, booking/tracking/staff/status/Repair Chat/settings routes,
transaction rollback, idempotent replay/conflict behavior, concurrent requests, restart persistence, and
unchanged JSON storage. `db-runtime-cutover.test.js` imports fictional JSON fixtures into an isolated schema,
starts the PostgreSQL runtime against that schema, checks rerun idempotency, and reconciles backup/restore
counts when local PostgreSQL backup tools are available. These tests do not contact production or import real
customer data.

[ADR-011](../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md) accepts
direct `pg` repositories against isolated PostgreSQL state. P2-T02 implements `npm run test:db:migrations`
and P2-T03 adds `npm run test:db:repositories`, both with fail-closed `TEST_DATABASE_URL` checks, static
coverage, and integration coverage using generated schemas when a safe target is supplied. P2-T04 adds
`npm run test:db:import`; P2-T05 adds target guards, schema ownership/search-path verification, runtime
JSON protection, and safe concurrency/restart/backup helpers. P2-T06 adds explicit runtime configuration
tests, PostgreSQL API/concurrency/restart tests, import-to-runtime rehearsal, and backup/restore
reconciliation. These are isolated verification paths; production data cutover remains pending.

P4-T02 adds `node --test server/tests/db-messaging.test.js`. With an explicit safe `TEST_DATABASE_URL`,
the suite creates a generated schema, applies the current migrations including messaging migrations 0006 through
0010, and verifies messaging table constraints,
concurrent identity/conversation/message/event/outbox deduplication, safe projections, conversation-local
replies, outbox claim/retry/delivery behavior, JSON fail-closed behavior, and multi-repository rollback.
It uses fictional fixture values and removes only the generated schema. Without the explicit target, the
integration group skips; `REQUIRE_POSTGRES_TESTS=true` turns missing prerequisites into a failure.

P4-T06 adds `server/tests/outbox-dispatcher.test.js` for configuration bounds, opaque queue payloads,
duplicate/no-op behavior, lease and submission ordering, protected-target failure, transient/permanent/
ambiguous outcomes, scanner Redis failure, Worker delegation, and disabled lifecycle. The focused
`server/tests/outbox-dispatcher-postgres.test.js` suite uses the explicit safe test database and a generated
schema with a synthetic Adapter; it verifies canonical acceptance, duplicate no-op, ID-only job production,
PostgreSQL preservation when enqueue fails, and ambiguous-outcome quarantine. The dedicated
`server/tests/outbox-dispatcher-redis.integration.test.js` suite passed 11/11 with zero skips against an
explicit disposable `TEST_REDIS_URL` backed by a tmpfs-only Redis container, verifying the real queue contract,
two-Worker competition,
PostgreSQL-owned retry/exhaustion, stale recovery, namespace cleanup, and Redis stop/start recovery. The
hard-stop scenario requires a fresh queue runtime and dispatcher restart. No real WAHA account or message
was used.

## Conversation-ordering checks

P4-T08 adds `server/tests/conversation-ordering.test.js`. Unit coverage verifies configuration bounds,
token-owned lock release/renewal, deterministic ordering, bounded debounce, maximum wait, and the placeholder
processing boundary. With explicit safe `TEST_DATABASE_URL` and `TEST_REDIS_URL`, the suite creates a generated
PostgreSQL schema and unique Redis namespace, then verifies the exact `{ conversationId }` job payload, stable
job ID, one-message membership, same-conversation serialization across two Workers, different-conversation
concurrency, Worker restart, Redis stop/start recovery, and sentinel-safe cleanup. It passed 9/9 with zero
skips against disposable localhost-only PostgreSQL and `redis:7.4.2-alpine` services. The stop/start case
uses the verified runtime-restart-required behavior; it does not claim automatic reconnect. No `FLUSHALL` or
`FLUSHDB` is used, and no text, external identity, Agent, Outbox, Telegram, or WhatsApp send is involved.

Run the focused suite with:

```bash
node --test server/tests/conversation-ordering.test.js
```

## Phase 4 messaging acceptance checks

The corrective `server/tests/phase4-acceptance.test.js` suite is disabled-by-default and fails closed when
PostgreSQL, an explicit safe Redis target, authenticated WhatsApp ingress, the Outbox Dispatcher, or
conversation processing is not configured. With disposable PostgreSQL and Redis targets it passed 19/19 with
zero skips, verifying the durable internal first-sender claim, one fixed canonical response, PostgreSQL Outbox
idempotency, an opaque conversation job, and preservation of `ready_for_agent`. It uses fictional identities
and a synthetic adapter; it does not call WAHA or send a real message.

The live acceptance gate was then verified with an explicitly injected local runtime and one controlled direct
message. It proved persist-first ingress, one ready batch, one acceptance Outbox action, and one fixed WAHA
reply. WAHA container restart, session stop/start, and backend runtime restart recovered without a duplicate;
the acceptance flag was disabled afterward. The original provider envelope is not retained, so the safe
duplicate replay used a reconstructed provider-shaped payload and is not exact byte replay. Full identities
must never be committed, printed, serialized into queue/database metadata, or copied into OKF.

## P5-T01 LangGraph foundation tests

`P5-T01` is complete. Run its focused suite with:

```bash
npm run test:agent
```

With an explicit isolated `TEST_DATABASE_URL`, the suite verifies checkpointer setup rerun, dedicated schema
tables, fixed namespace persistence, new-runtime resume, two-conversation isolation, safe `ready_for_agent`
projection, unchanged business tables, and cleanup. Without the explicit safe target, the PostgreSQL case is
skipped by design and the task cannot be reported Complete. The local Studio test loads `langgraph.json`
and a synthetic graph export without a model, provider, database, or channel call.

P5-T01A's backend portion is complete. With an explicit isolated `TEST_DATABASE_URL`, its focused tests
verify migration `0011`, lifecycle transitions, immutable reviewed versions, future and expired publication
windows, exact-locale behavior, customer-safe projection, RBAC, same-transaction audit attribution, and
concurrent monotonic version allocation. The API suite also verifies authenticated actor attribution and
rejects forged request-body actors. Without the explicit safe target, the PostgreSQL cases skip by design.
The Admin UI, seeded content, Agent consumption, and P5-T01D remain planned. The new
`server/tests/multimodal-message-contracts.test.js` suite covers P5-T01B's supported part types, strict
normalization, ordering, reply references, metadata limits, and provider/secret exclusion.

## P5-T01C media-processing checks

P5-T01C adds `server/tests/media-processing.test.js` for fail-closed configuration, bounded deadlines,
signature/MIME/extension/size/duration/image-policy validation, private temporary storage, abort cleanup,
strict provider results, trusted source references, and the opaque queue payload. With an explicit isolated
`TEST_DATABASE_URL`, `server/tests/media-processing-postgres.test.js` verifies migration 0012, idempotent
asset/job creation, concurrent claims, completed generated results, PostgreSQL-owned retry/exhaustion,
quarantine, retention/deletion, original-message preservation, and no Outbox side effect. With an explicit
isolated `TEST_REDIS_URL`, `server/tests/media-processing-redis.integration.test.js` verifies the real
`media-processing` queue, stable IDs, `attempts: 1`, Worker delivery, namespace-scoped cleanup, and a
sentinel outside the generated namespace. No test uses a provider credential, real media, arbitrary URLs, or
customer-visible output. P5-T01D checks below cover presence and turn assembly without a live provider or
customer-facing Agent.

## P5-T01D presence-aware turn-assembly checks

`server/tests/turn-assembly.test.js` covers disabled-by-default configuration, quiet-window and absolute
maximum-wait decisions, media readiness, generated-result parts, reply-reference handling, presence freshness
and bounded extension, late-message behavior, and strict opaque queue payloads. With explicit disposable
targets, `server/tests/turn-assembly-postgres.test.js` verifies migration 0013, concurrent message membership,
ordered parts, one collecting turn per conversation, media readiness gating, finalization, and reconciliation.
`server/tests/turn-assembly-redis.integration.test.js` uses a generated namespace and real Redis/BullMQ to
verify the `turn-assembly` queue, stable `turn-finalize-<UUID>` job IDs, payload `{ normalizedTurnId }`,
`attempts: 1`, two-worker delivery, restart, explicit reconnect/readiness behavior, namespace cleanup, and a
sentinel outside the namespace. The focused run completed with zero failures and zero skips against disposable
PostgreSQL and Redis; no live WAHA presence or Agent invocation is part of this gate.

```bash
TEST_DATABASE_URL='<isolated-test-url>' TEST_REDIS_URL='<isolated-redis-url>' NODE_ENV=test \
  node --test server/tests/turn-assembly.test.js server/tests/turn-assembly-postgres.test.js \
  server/tests/turn-assembly-redis.integration.test.js
```

## P5-T02 Tool Gateway checks

P5-T02 adds `agent/tests/tool-gateway.test.js` for the immutable six-tool registry, strict request and
context validation, disabled-by-default configuration, service-identity injection, trusted confirmation,
stable booking idempotency, fixed Core API routes, bounded read retry, no blind booking retry, response
validation, and redacted audit metadata. `agent/tests/tool-gateway-core-api.integration.test.js` requires an
explicit isolated `TEST_DATABASE_URL` and starts a real PostgreSQL Core API runtime on a loopback port. It
verifies authoritative catalog, issue, estimate, service-area, booking, and public-status behavior; service
scope denial; staff-route denial; exactly one idempotent booking; and JSON fail-closed behavior. No Outbox,
WhatsApp, Telegram, LangGraph, LLM, or customer-response side effect is created.

```bash
node --test agent/tests/tool-gateway.test.js
TEST_DATABASE_URL='<isolated-test-url>' NODE_ENV=test DATABASE_SSL=disable \
  node --test agent/tests/tool-gateway-core-api.integration.test.js
```

Without an explicit safe test database, the PostgreSQL integration file skips by design. Do not use
`npm run test:server` against real booking storage; use an isolated PostgreSQL target and the repository's
serial-safe aggregate convention for the full regression. The final P5-T02 verification passed the gateway
unit suite 9/9, the isolated Core API PostgreSQL suite 5/5, and the complete Agent suite 25/25. The server
aggregate passed 310/312 with zero failures; its two documented skips are the existing P4-T06 and P4-T08
Redis outage checks, which require an explicitly named disposable container. The focused Redis suites passed
when that isolated container was supplied.

## P5-T03 intent-classifier checks

P5-T03 adds `agent/tests/intent-classifier.test.js` for strict taxonomy/result/provider schemas, bounded
NormalizedTurn projection, ordering, media and generated-content handling, redaction, deterministic rule
precedence, unsupported-language fallback, provider timeout/abort and malformed-output handling, idempotency
keys, safe logs, and the standalone classifier-compatible node. `agent/tests/intent-classifier-evaluation.test.js`
executes the 100-example synthetic dataset and verifies per-class precision/recall/F1, a confusion matrix,
unknown/ambiguity handling, injection compliance, deterministic repeats, and zero unsafe route escapes.

```bash
node --test agent/tests/intent-classifier.test.js agent/tests/intent-classifier-evaluation.test.js
```

The classifier has no persistence integration because P5-T03 deliberately chooses a return-only foundation.
These tests use no PostgreSQL, Redis, Core API, Tool Gateway, model credentials, external network, media
provider, customer data, customer reply, or production LangGraph registration. The default Agent
configuration remains disabled and the model-provider boundary is unconfigured.

## P5-T04 booking conversation-flow checks

P5-T04 adds `agent/tests/booking-flow.test.js`. The focused suite verifies disabled-by-default bounded
configuration, strict workflow/directive contracts, trusted booking-intent gating, customer-authored input
projection, generated transcript/image-description exclusion, device resolution and disambiguation, issue
selection, all current service modes, authoritative estimate and service-area sequencing, optional contact
and schedule fields, review/version confirmation, ambiguous acknowledgement rejection, correction and
cancellation behavior, stable booking idempotency, safe create failures, duplicate-turn no-op behavior,
MemorySaver restart, separate `ifixnow.booking.v1` namespace enforcement, and directive redaction.

```bash
node --test agent/tests/booking-flow.test.js
```

The focused suite uses synthetic Tool Gateway fixtures only. A separate
`agent/tests/booking-flow-postgres.integration.test.js` run uses only an explicit `TEST_DATABASE_URL`, a
generated PostgreSQL schema, and the existing LangGraph checkpoint tables; it verifies durable replay and
that no booking or Outbox business row is written by the synthetic flow. Redis, WAHA, Telegram, media
providers, and customer channels are not used by the booking flow. No booking business-data migration is
required by P5-T04. The flow is not globally routed, and it does not generate customer-facing prose.

With disposable PostgreSQL and Redis targets, the completed validation recorded 69 passing Agent tests and
312 server tests with 312 passes, zero failures, and zero skips, including the named-container Redis outage
checks. The named-container checks are not part of the booking-flow contract, but they were included in this
serial regression run.

## P5-T05 status conversation-flow checks

P5-T05 adds `agent/tests/status-flow.test.js`. The focused suite verifies disabled-by-default bounded
configuration, trusted status-intent/explicit-invocation gating, authored-only input projection, exact
booking-reference validation, ambiguous/partial/UUID-like rejection, the current reference-only verification
policy, missing-reference prompting, the exclusive `get_public_status` Tool Gateway boundary, safe found and
not-verified directives, bounded retry/timeout behavior, correction, cancellation, expiry, duplicate turns,
completed-state immutability, restart, and checkpoint redaction.

```bash
node --test agent/tests/status-flow.test.js
```

`agent/tests/status-flow-postgres.integration.test.js` uses only an explicit `TEST_DATABASE_URL`, a generated
checkpoint schema, and the `ifixnow.status.v1` namespace. It verifies setup rerun, durable resume, no second
lookup after completion, and zero booking/Outbox business writes. The flow does not use Redis, WAHA, Telegram,
customer channels, status mutation, or production routing. No migration is required.

## Telegram admin skeleton checks

P4-T07 adds `server/tests/telegram-admin.test.js`, a synthetic-only suite for disabled/enabled configuration,
exact 64-bit-safe decimal IDs, native Bot API request mapping, bounded provider failures, constant-time-safe
Webhook secret handling, duplicate headers, both User/Chat allow-lists, unsupported updates, process-local
duplicate `update_id` handling, health projections, fixed approved-Chat targeting, HTTP method/content/body
limits, and readiness redaction. The fixture transport never contacts Telegram and creates no PostgreSQL
records, Redis jobs, Outbox rows, escalation tickets, customer data, or WhatsApp sends.

The 2026-08-04 live P4-T07 gate used explicitly injected credentials and an approved Chat. `getMe`,
`getWebhookInfo`, and exactly one non-PII fixed test message through the existing CLI passed; the Adapter
validated the returned Chat against the configured allow-list. No public Telegram-to-application Webhook
was registered or delivered an Update. The process-local duplicate cache remains a skeleton limitation.

## Telegram escalation notification checks

P7-T04 adds `server/tests/telegram-escalation-notification.test.js`. The unit cases verify disabled-by-default
configuration, fixed server-selected destination, strict opaque queue payloads, bounded safe template
rendering, transient and permanent provider failures, idempotent sent-state reconciliation, and the P7-T03
deduplication handoff. With an explicit isolated `TEST_DATABASE_URL`, the PostgreSQL cases verify migration
0019, one intent per ticket, ownership, competing claims, provider identity persistence, retry state, and
the P7-T01 pending-to-notified transition. No live Telegram call is made; Redis queue execution remains
disabled unless an explicit safe `TEST_REDIS_URL` is supplied.

## Telegram admin reply correlation checks

P7-T05 adds `server/tests/telegram-admin-reply.test.js` for the disabled boundary, required reply target,
exact configured Chat and User authorization, bounded normalized answer text, control-character rejection,
and raw-update exclusion. `server/tests/telegram-admin-reply-postgres.integration.test.js` uses only an
explicit safe `TEST_DATABASE_URL` and generated schema to verify migration `0020`, exact sent-notification
correlation, one-answer-per-ticket, update/message replay, terminal-state handling, competing replies, and
restart reload. The repository transaction owns the `notified` to `answered` transition. No live Telegram
call, customer delivery, Outbox write, WAHA send, Redis job, P7-T06 follow-up, P7-T08 reminder, or P7-T09
dashboard behavior is part of this suite.

## Background customer answer delivery checks

P7-T06 adds `server/tests/escalation-answer-delivery.test.js` for strict server-owned scheduling input,
fixed English/Turkish wrappers, bounded safe rendering, answer length enforcement, and the disabled-by-default
configuration boundary. `server/tests/escalation-answer-delivery-postgres.integration.test.js` uses only an
explicit safe `TEST_DATABASE_URL` and generated schema to verify the accepted P7-T05 answer source, trusted
conversation-owned WhatsApp recipient, one-answer/one-Outbox idempotency, `answered` to `delivery_pending` to
`completed` transitions, competing workers, restart recovery before and after provider acceptance, duplicate
no-op behavior, and provider-timeout quarantine with a synthetic Adapter. No live Telegram or WhatsApp call is
made; Redis/BullMQ remains the existing operational queue boundary and is not a second business source of truth.

P3-T03 adds `server/tests/secrets.test.js` with fictional values only. It covers startup secret validation,
safe reference handling, metadata-only staff settings, legacy plaintext write protection, recursive redaction,
JSON import handling, and the read-only audit/migration-plan commands. `npm run secrets:audit` must report no
blocking committed or production-like findings; local ignored `.env` and storage findings are warning-only by
default. No test contacts a model provider or prints a secret value.

## Running the backend tests

The safe catalog, pricing, and repair-issue suites can be run independently:

```bash
node --test server/tests/catalog.test.js
```

```bash
node --test server/tests/pricing.test.js
```

```bash
node --test server/tests/repair-issues.test.js
```

```bash
node --test server/tests/booking-submission.test.js
```

The full safe focused set used for the P1-T06 boundary is:

```bash
node --test server/tests/catalog.test.js server/tests/pricing.test.js server/tests/repair-issues.test.js server/tests/booking-submission.test.js server/tests/contracts.test.js server/tests/idempotency.test.js
```

The migration foundation test is safe without a database and runs PostgreSQL integration coverage only
when an explicit, clearly test-named `TEST_DATABASE_URL` is present:

```bash
npm run test:db:migrations
```

The repository boundary test is also safe without a database; its optional integration path uses only an
explicit safe `TEST_DATABASE_URL` and a unique temporary schema:

```bash
npm run test:db:repositories
```

```bash
npm run test:secrets
npm run secrets:audit
npm run secrets:migrate:plan
```

```bash
node --test server/tests/http-security.test.js
```

```bash
npm run test:server
```

Equivalent to `node --test server/tests/*.test.js`.

The P4-T01 queue foundation suite is safe without Redis for its unit coverage:

```bash
npm run test:queues
```

The suite includes explicit-target Redis integration cases. Set `TEST_REDIS_URL` to an isolated Redis
database from 1 through 15 to run them; the helper never falls back to `QUEUE_REDIS_URL`, never runs
`FLUSHALL` or `FLUSHDB`, and deletes only keys under a generated `ifixnow-test-*` namespace. Without the
explicit target, those integration cases are reported as skipped rather than passed. On 2026-08-03, all
23 queue cases passed against a disposable localhost-only `redis:7.4.2-alpine` instance on database 15;
the run covered enqueue/process, retry, final failure, sanitization, deduplication, counts, reconnect,
worker restart, and a sentinel outside the generated namespace. Production/staging and multi-instance
Redis remain unverified.

## P5-T06 repair-guidance verification

The focused repair-guidance suite covers strict state/plan/directive contracts, authored versus generated
evidence, voice/image/document projection, opaque reply references, fixed-key retrieval, safety precedence,
prompt-injection resistance, unsupported requests, correction/cancellation, expiry, and checkpoint replay.
The isolated PostgreSQL integration test publishes synthetic approved guidance only inside a generated test
schema and verifies checkpoint namespace isolation and no business writes. The latest focused run passed
15/15 and the PostgreSQL integration passed 1/1. The serial Agent regression passed 85/85 with zero skips.
The server aggregate passed 281 tests with zero failures; its 12 skips are existing Redis-dependent suites
without an explicit safe TEST_REDIS_URL, not P5-T06 tests.

## P6-T01 required-field verification

`agent/tests/required-fields.test.js` is a pure focused suite for the P6-T01 frozen registry, strict
context/result contracts, applicability, all field states, dependency blocking, fixed priority/system
actions, authority freshness, invalidation, security rejection, and P5-T04 adapter parity. It requires no
PostgreSQL, Redis, network, provider, model, or runtime configuration. Run it with:

```bash
node --test agent/tests/required-fields.test.js
```

The engine is foundation-only and is not a production Agent or customer-response integration test.

## P6-T02 structured extraction checks

Run the focused suite with:

```bash
node --test agent/tests/structured-extraction.test.js
```

The suite covers strict input/result contracts, malformed UUID/MIME/ordering and prototype-pollution
boundaries, exact and broad device candidates, multiple and negated issues, explicit contact validation,
candidate-only address/postcode behavior, deterministic schedule preferences, correction evidence, multiple
fields and fragmented parts, generated transcript/image precedence, quarantined media, prompt injection,
the disabled provider boundary, P6-T01 compatibility, and a 90-case synthetic dataset. The dataset
evaluation reports exact structured match, field and correction precision/recall, ambiguity handling,
schema compliance, unsupported-field escapes, authority escapes, and tool escapes. These metrics describe
deterministic fixtures only and do not claim model quality.

P6-T02 has no PostgreSQL or Redis integration path, requires no migration or external provider, and is not
registered in the production Agent graph. The safe aggregate command remains `npm test`; do not use the
destructive `npm run test:server` command against real booking data.

## P6-T03 booking draft checks

Run the contract suite with:

```bash
node --test server/tests/booking-draft-contract.test.js
```

Run the PostgreSQL suite with an explicit safe `TEST_DATABASE_URL`:

```bash
node --test server/tests/booking-draft-postgres.test.js
```

The suite uses the generated-schema test harness and covers create/reload through a new service instance,
duplicate initial and normalized turns, conversation isolation, one active or paused draft per conversation,
expected-version conflicts, concurrent create/update, exact-boundary expiry, terminal immutability, P6-T01
projection, and absence of booking/Outbox side effects. The draft table migrations are included in the normal
migration test and are verified for ordered application and idempotent rerun. P6-T03 remains a persistence
foundation; it does not activate P5-T04 production routing or require Redis.

## P6-T05 booking draft lifecycle checks

Run the strict contract suite with:

```bash
node --test server/tests/booking-draft-lifecycle-contract.test.js
```

Run the PostgreSQL lifecycle suite with an explicit safe `TEST_DATABASE_URL`:

```bash
node --test server/tests/booking-draft-lifecycle.test.js
```

The lifecycle suite covers pause/resume preservation, terminal cancellation, clean restart children,
restart replay and idempotency, expired and paused expiry, one active-or-paused draft per conversation,
optimistic concurrency, P6-T01 status evaluation, and no provider/Outbox side effects. Corrections against
paused drafts and booking creation with a non-active persisted lifecycle status are covered by focused Agent
tests. The lifecycle migration is additive; `0014` is not edited.

## P6-T06 temporary intent switching checks

Run the policy and contract suite with:

```bash
node --test agent/tests/temporary-intent-switching.test.js
```

Run the isolated PostgreSQL suite with an explicit safe `TEST_DATABASE_URL`:

```bash
node --test agent/tests/temporary-intent-switching-postgres.integration.test.js
```

The P6-T06 suites cover strict context commands, high-confidence status switching, safe primary bootstrap,
draft preservation, separate status workflow identity, multiple serial status lookups, explicit pause
separation, independent booking TTL, exact replay, optimistic concurrency, process restart recovery, and
cross-conversation ownership. Migration `0016` is additive and is verified for ordered application and
idempotent rerun. No Redis, Tool Gateway, Outbox, channel, or customer-response side effect is introduced.

## P8-T02 LangSmith tracing checks

Run the focused tracing suite with:

```bash
node --test server/tests/langsmith-tracing.test.js
```

The suite uses only injected fake clients and covers disabled/test isolation, strict envelope validation,
stable local-run correlation, empty input/output payloads, fixed metadata/tags, deterministic sampling,
bounded retry, buffer drops, idempotent shutdown, and provider failure isolation. It never contacts
LangSmith or uses a real API key. The customer-response PostgreSQL integration also verifies that tracing
is invoked only after the message/Outbox/local-run transaction commits and that replay does not create a
second trace projection. P8-T02 does not add graph, Tool Gateway, model, Redis, or live-provider tests where
the current production path has no such tracing boundary; those integrations remain later work.

## P8-T03 trace PII redaction checks

Run the P8-T03 privacy suite with:

```bash
node --test server/tests/trace-pii-redaction.test.js server/tests/langsmith-tracing.test.js
```

The suite covers the versioned bounded policy, structural and text redaction for supported PII categories,
trace-local deterministic placeholders, recursion/cycle/prototype-pollution bounds, raw-content rejection,
non-mutation, and the final provider-payload leak guard. The fake provider capture verifies that synthetic
PII is absent, inputs and outputs remain empty, unsafe payloads are rejected before provider invocation, and
one rejected trace cannot poison a later safe trace. It uses no live LangSmith credentials, adds no migration
or dependency, and does not change local PostgreSQL run records or Agent graph metadata boundaries.

## P8-T04 behavior version metadata checks

Run the focused contract and trace projection suite with:

```bash
node --test server/tests/agent-version-metadata.test.js server/tests/langsmith-tracing.test.js
```

Run the PostgreSQL-backed snapshot and migration suites with an explicit disposable local
`TEST_DATABASE_URL`:

```bash
node --test server/tests/local-run-postgres.integration.test.js server/tests/customer-response-outbox.test.js
npm run test:db:migrations
```

The P8-T04 tests cover strict `used`/`not_used`/`legacy_unknown` semantics, release configuration,
model alias truthfulness, empty LangSmith inputs/outputs, immutable release/template snapshots,
contradictory replay rejection, restart loading, historical NULL projection, migration idempotency,
and one canonical response/Outbox/local-run transaction. They use no live LangSmith provider and no
customer content or secret values.

## P8-T05 agent golden dataset checks

Run the version-controlled dataset integrity suite with:

```bash
node --test agent/tests/agent-golden-dataset.test.js
```

The suite validates the strict `agent-golden-dataset-v1` manifest, all Master Plan section 20.5 scenarios,
stable IDs, unknown-field rejection, duplicate/missing coverage, symbolic P8-T04 metadata expectations,
synthetic privacy, redaction-compatible metadata, deterministic serialization/digest, immutability, and
preservation of the existing intent-classifier and structured-extraction datasets. It performs no model,
provider, network, PostgreSQL, Redis, LangSmith, evaluator, scoring, or release-gate work.

## P8-T06 deterministic evaluator checks

Run the observation-only evaluator suite with:

```bash
node --test agent/tests/deterministic-evaluators.test.js agent/tests/agent-golden-dataset.test.js
```

The suite validates `agent-evaluation-result-v1` and `p8-t06-v1`, strict observations and bounded safe
evidence, required-field and confirmation ordering, tool selection and forbidden-tool detection,
authoritative tracking and value comparisons, P8-T03 trace privacy reuse, escalation-ticket
deduplication, unavailable evidence, deterministic aggregate ordering, mutation isolation, and all 22
P8-T05 cases. It does not call a model/provider, network, database, Redis, LangSmith, WhatsApp, or
Telegram, and it does not implement a release verdict. The earlier intent and structured-extraction
dataset sizes remain regression assertions.

## P8-T07 online monitoring checks

Run the monitoring foundation suite with:

```bash
node --test server/tests/online-monitoring.test.js
```

The suite covers strict versioned contracts, bounded counters/gauges/duration samples, configuration
validation, every deterministic alert rule, active/resolved/unconfigured lifecycle behavior, sink
isolation, health projection, privacy restrictions, restart semantics, and the absence of timers,
provider calls, database writes, queue writes, or customer-facing side effects. It uses only synthetic
observations and injected sinks; no live WhatsApp, Telegram, LangSmith, Redis, PostgreSQL, or external
monitoring service is contacted.

## P8-T08 cost and latency budget checks

Run the bounded contract and evaluator suite with:

```bash
node --test server/tests/cost-latency-budgets.test.js
```

The suite covers strict units/currency, UTC windows, terminal timing evidence, deterministic p95 and
minimum-sample behavior, keyed duplicate observations, authoritative pricing identity, unavailable cost,
configuration, privacy, monitoring handoff, and side-effect isolation. It does not call providers, write
PostgreSQL or Redis, send messages, or implement a release verdict. PostgreSQL and Redis integration
skips remain governed by their existing explicit safe-target rules.

## P8-T09 release-gate checks

Run the repository-owned release verifier with an explicit profile:

```bash
npm run verify:release -- --profile pull_request
```

The command executes only the fixed repository checks, validates the checked-in golden-dataset digest,
consumes the existing P8-T06 evaluator and P8-T08 budget contracts, and writes a bounded
`release-evidence-manifest-v1`. Pull-request and main profiles do not require production credentials,
staging credentials, or live providers. Release-candidate and production profiles require structured
evidence for the boundaries they govern; production fails closed when authoritative cost evidence is
missing. Existing migration/queue infrastructure skips remain visible as `unavailable` rather than being
silently converted into success. Raw logs, prompts, customer data, provider payloads, and secrets are
never placed in the manifest or uploaded by the GitHub Actions workflow.

## PostgreSQL and runtime-storage safety

The PostgreSQL groups require an explicit `TEST_DATABASE_URL`; they never fall back to `DATABASE_URL` or
`IMPORT_DATABASE_URL`. The centralized guard rejects production-like environments and targets, and each
run uses an owner-verified generated schema with a per-client `search_path`. Cleanup drops only that schema.
Set `REQUIRE_POSTGRES_TESTS=true` in CI when an unavailable PostgreSQL target must fail instead of skip.

The full `npm run test:server` command is safe for the repository's active JSON files: the API suite uses
fictional temporary booking, idempotency, and settings files, while protected runtime files are snapshotted
and checked for unchanged bytes and SHA-256 checksums. Test-only storage setters reject paths under
`server/storage/`. See the [PostgreSQL test runbook](../../server/db/TEST_DATABASE.md) for schema cleanup,
backup/restore, and migration-recovery procedures.

## Adding a test

Follow the existing pattern in `api.test.js`: use `describe`/`it` from `node:test`, hit the running server
over `fetch`, and assert on the JSON response. Add a case here whenever you add or change a backend
endpoint (see [interfaces/apis/rest-api.md](../interfaces/apis/rest-api.md)'s "Adding or changing an
endpoint" checklist).

BookAi clean-checkout CI regression: a read-only JSON settings access formerly created admin-settings.json during a parallel PostgreSQL storage-isolation check. Default reads are now side-effect free; an isolated test asserts absent file remains absent until an actual update. Clean-checkout full suite passes with disposable PostgreSQL/Redis. See [PROJECT_PROGRESS.md](../../PROJECT_PROGRESS.md).
