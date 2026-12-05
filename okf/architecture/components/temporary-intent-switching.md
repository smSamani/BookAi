---
type: Component
title: P6-T06 Temporary Intent Switching
description: PostgreSQL-authoritative bounded conversation context that preserves one booking draft while a temporary status workflow runs.
resource: ../../../server/services/conversationWorkflowContextService.js
tags: [architecture, agent, phase-6, booking, status, postgres]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T08:17:36Z
sources:
  - id: temporary-switching-doc
    resource: ../../../docs/architecture/temporary-intent-switching.md
    title: P6-T06 bounded temporary intent switching architecture and boundaries
  - id: temporary-switching-contract
    resource: ../../../shared/contracts/conversationWorkflowContext.js
    title: Strict conversation workflow context and command/result contracts
  - id: temporary-switching-fingerprint
    resource: ../../../server/services/conversationWorkflowContextFingerprint.js
    title: Server-only context command fingerprints
  - id: temporary-switching-service
    resource: ../../../server/services/conversationWorkflowContextService.js
    title: Context ownership, P6-T01 projection, and safe return orchestration
  - id: temporary-switching-repository
    resource: ../../../server/repositories/postgres/postgresConversationWorkflowContextRepository.js
    title: Transactional context switching, ownership, versioning, and replay handling
  - id: temporary-switching-migration
    resource: ../../../server/db/migrations/0016_conversation_workflow_context.sql
    title: Additive PostgreSQL conversation workflow context and event persistence
  - id: temporary-switching-policy
    resource: ../../../agent/src/context/temporaryIntentSwitching.js
    title: Bounded classifier-context policy and isolated status-flow handoff
  - id: temporary-switching-contract-tests
    resource: ../../../agent/tests/temporary-intent-switching.test.js
    title: Context policy, strictness, ambiguity, and status handoff tests
  - id: temporary-switching-postgres-tests
    resource: ../../../agent/tests/temporary-intent-switching-postgres.integration.test.js
    title: Isolated PostgreSQL switching, preservation, concurrency, restart, and ownership tests
  - id: booking-draft-lifecycle
    resource: ../../../server/services/bookingDraftLifecycleService.js
    title: P6-T05 explicit booking pause/resume/cancel/restart boundary
  - id: status-flow
    resource: ../../../agent/src/status/workflow.js
    title: P5-T05 separate status checkpoint and exact-reference flow
  - id: required-field-engine
    resource: ../../../agent/src/required-fields/engine.js
    title: P6-T01 return-time required-field evaluation
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 6 temporary intent switching scope
---

# P6-T06 Temporary Intent Switching

P6-T06 is implemented as a bounded, disabled-by-default orchestration foundation. One PostgreSQL-owned
primary booking draft can coexist with one temporary status workflow. It does not add global routing,
customer responses, multiple editable booking drafts, or a second locale store. P6-T07 resolves language at
conversation scope, so temporary status inherits the conversation locale and does not alter this context.

The context service preserves the P6-T03 draft exactly during a switch, uses P6-T05 lifecycle state
without converting a temporary switch into an explicit pause, and re-evaluates P6-T01 on return. Context
commands are strict, conversation-scoped, expected-version operations with durable event fingerprints.

P5-T05 remains isolated in its own checkpoint namespace and continues to require an exact public booking
reference and `get_public_status`. The status workflow receives a generated internal workflow ID; raw
provider/status state is not stored in the conversation context.

Migration `0016_conversation_workflow_context.sql` is additive. The isolated PostgreSQL integration suite
verifies preservation, multiple serial status lookups, pause and expiry boundaries, replay, concurrency,
restart recovery, cross-customer isolation, and migration application. Runtime Agent activation and
customer-facing delivery remain pending.
