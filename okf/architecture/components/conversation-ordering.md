---
type: Component
title: Conversation Ordering
description: PostgreSQL-authoritative per-conversation batching, Redis locking, BullMQ wake-ups, and bounded debounce infrastructure for future Agent processing.
resource: ../../../server/services/conversationProcessing.js
tags: [architecture, backend, messaging, conversation, ordering, redis, bullmq]
status: draft
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T00:00:00Z
sources:
  - id: conversation-doc
    resource: ../../../docs/architecture/conversation-ordering.md
    title: P4-T08 conversation ordering architecture and verification boundary
  - id: migration
    resource: ../../../server/db/migrations/0009_conversation_processing.sql
    title: Durable conversation-processing batch and membership schema
  - id: configuration
    resource: ../../../server/config/conversationProcessing.js
    title: Validated conversation-processing configuration
  - id: jobs
    resource: ../../../server/queues/conversationJobs.js
    title: Opaque conversation-processing job producer
  - id: lock
    resource: ../../../server/queues/conversationLock.js
    title: Token-owned Redis conversation lock
  - id: repository
    resource: ../../../server/repositories/postgres/postgresConversationProcessingRepository.js
    title: PostgreSQL conversation batch and membership repository
  - id: scanner
    resource: ../../../server/services/conversationProcessingScanner.js
    title: Bounded conversation candidate scanner
  - id: service
    resource: ../../../server/services/conversationProcessing.js
    title: Conversation lock, debounce, batch, and placeholder processing service
  - id: worker
    resource: ../../../server/workers/conversationProcessingWorker.js
    title: Conversation-processing Worker boundary
  - id: ingress
    resource: ../../../server/services/whatsappIngressService.js
    title: Post-commit WhatsApp conversation wake-up integration
  - id: tests
    resource: ../../../server/tests/conversation-ordering.test.js
    title: Focused PostgreSQL and Redis conversation-ordering verification
  - id: acceptance-doc
    resource: ../../../docs/architecture/phase4-messaging-acceptance.md
    title: Phase 4 corrective messaging-acceptance boundary and live-gate status
  - id: acceptance-config
    resource: ../../../server/config/phase4Acceptance.js
    title: Fail-closed Phase 4 acceptance configuration
  - id: acceptance-service
    resource: ../../../server/services/phase4Acceptance.js
    title: Deterministic acceptance response processor using the existing Outbox boundary
  - id: acceptance-tests
    resource: ../../../server/tests/phase4-acceptance.test.js
    title: PostgreSQL and Redis acceptance-boundary verification
  - id: queue-runbook
    resource: ../../../server/queues/README.md
    title: Redis/BullMQ queue and conversation-processing runbook
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted Redis/BullMQ asynchronous-processing direction
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted durable inbox/outbox and idempotency direction
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
  - id: agent-foundation
    resource: ../../../agent/src/integration/readyForAgentBatch.js
    title: P5-T01 read-only Agent foundation batch boundary
  - id: p5-turn-doc
    resource: ../../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware turn assembly boundary
  - id: p5-turn-config
    resource: ../../../server/config/turnAssembly.js
    title: Disabled-by-default turn-assembly configuration
  - id: p5-turn-service
    resource: ../../../server/services/turnAssembly.js
    title: PostgreSQL-authoritative normalized-turn assembly service
  - id: p5-turn-tests
    resource: ../../../server/tests/turn-assembly-postgres.test.js
    title: Isolated PostgreSQL turn-assembly verification
---

## Current status

P4-T08 implements the conversation-processing infrastructure with a PostgreSQL-authoritative batch and
membership model, an opaque `conversation-processing` BullMQ job, token-owned Redis locks, bounded debounce,
and a placeholder processor. The focused suite passes 9/9 with zero skips against disposable PostgreSQL and
Redis targets. A disabled-by-default Phase 4 acceptance observer lets the first eligible direct sender claim
one durable run using internal UUIDs, then create one idempotent Outbox action while preserving
`ready_for_agent`; it is not a product sender allow-list. The live gate verified one fixed WAHA response and
restart/reconnect without duplication. The P5-T01 foundation can read a ready batch through a separate
narrow adapter, but no production Agent consumer is wired to this Worker. Production Redis operation and
general customer responses remain pending.

## Boundaries

The queue payload contains only an internal conversation UUID. Message content and external identities remain
outside Redis. PostgreSQL owns eligibility, ordered membership, leases, status, attempts, and recovery. The
WhatsApp ingress wake-up occurs only after the persistence transaction commits and cannot create an Outbox row,
booking, Agent run, Telegram message, or WhatsApp send.

## Normalized turns and presence-aware assembly

P5-T01B implements the strict normalized-turn/part contract and P5-T01D adds a separate, disabled-by-default
assembly service. It uses PostgreSQL migration 0013 for turn membership, ordered parts, deadlines, and
presence metadata, with an opaque `turn-assembly` queue wake-up. Text/media quiet windows and optional
`typing`, `recording`, `paused`, `online`, or `offline` hints are advisory only; presence cannot extend
processing beyond the hard maximum wait. PostgreSQL remains authoritative for ordered turn membership and
turn state; Redis remains operational. P4-T08 remains the earlier `ready_for_agent` placeholder path and
the two collectors are mutually exclusive.

The normal placeholder result is `ready_for_agent`; it does not claim that Agent processing or
customer-facing behavior exists. P5-T01 preserves this result and reads it without mutation. The acceptance observer returns the same result after its narrowly scoped
PostgreSQL Outbox write. A Redis hard stop leaves PostgreSQL work eligible and requires a fresh queue
runtime/service restart before pending work resumes. Production hosting, monitoring, retention, live WAHA
presence verification, Agent consumption, and distributed load behavior remain open.
