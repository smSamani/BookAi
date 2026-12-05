---
type: Component
title: Presence-Aware Multimodal Turn Assembly
description: PostgreSQL-authoritative bounded assembly of inbound message membership, media readiness, and optional WAHA presence hints into normalized turns.
resource: ../../../server/services/turnAssembly.js
tags: [architecture, messaging, multimodal, presence, postgres, redis, bullmq, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T00:00:00Z
sources:
  - id: turn-doc
    resource: ../../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware turn assembly boundary and verification
  - id: turn-config
    resource: ../../../server/config/turnAssembly.js
    title: Disabled-by-default turn assembly configuration
  - id: turn-migration
    resource: ../../../server/db/migrations/0013_presence_aware_turn_assembly.sql
    title: Additive normalized turn, membership, and part schema
  - id: turn-repository
    resource: ../../../server/repositories/postgres/postgresNormalizedTurnRepository.js
    title: PostgreSQL normalized turn repository and lifecycle authority
  - id: turn-service
    resource: ../../../server/services/turnAssembly.js
    title: Turn finalization, media projection, reconciliation, and lifecycle
  - id: turn-jobs
    resource: ../../../server/queues/turnAssemblyJobs.js
    title: Opaque turn-assembly BullMQ job contract
  - id: turn-worker
    resource: ../../../server/workers/turnAssemblyWorker.js
    title: Turn finalization Worker boundary
  - id: whatsapp-adapter
    resource: ../../../server/integrations/whatsapp/adapter.js
    title: Channel-neutral WAHA presence normalization boundary
  - id: whatsapp-ingress
    resource: ../../../server/services/whatsappIngressService.js
    title: Persist-first ingress and post-commit turn wake-up
  - id: turn-tests
    resource: ../../../server/tests/turn-assembly.test.js
    title: Turn assembly unit and queue contract tests
  - id: turn-postgres-tests
    resource: ../../../server/tests/turn-assembly-postgres.test.js
    title: Isolated PostgreSQL turn lifecycle and media timing tests
  - id: turn-redis-tests
    resource: ../../../server/tests/turn-assembly-redis.integration.test.js
    title: Isolated Redis/BullMQ turn worker and cleanup tests
  - id: ingress-tests
    resource: ../../../server/tests/whatsapp-ingress.test.js
    title: Authenticated ingress and presence forwarding tests
  - id: multimodal-contract
    resource: ../../../shared/contracts/multimodal.js
    title: Strict NormalizedTurn and TurnPart contract
  - id: media-foundation
    resource: ../../../docs/architecture/media-processing-foundation.md
    title: P5-T01C media-processing result boundary
  - id: prior-ordering
    resource: ../../../docs/architecture/conversation-ordering.md
    title: P4-T08 predecessor batching boundary
  - id: adr-001
    resource: ../../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md
    title: PostgreSQL durable persistence decision
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Redis/BullMQ operational queue decision
  - id: adr-005
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Replaceable WAHA WhatsApp adapter decision
---

## Current status

P5-T01D is implemented as a disabled-by-default successor to the P4-T08 conversation collector. It stores
turn membership and normalized parts in PostgreSQL, schedules only opaque IDs through Redis/BullMQ, and
supports optional normalized presence hints. Production Agent consumption and live WAHA presence delivery
remain pending.

## Authority and boundaries

PostgreSQL owns message membership, ordering, deadlines, media readiness, presence freshness, finalization,
and idempotency. `turn-assembly` is operational wake-up infrastructure. The runtime refuses to enable this
collector together with the P4 conversation-processing collector. No booking, pricing, catalog, repair-status,
Tool Gateway, intent, Agent, or customer-reply behavior is included.

## Verification

Migration, PostgreSQL lifecycle, media grace, presence, Redis/BullMQ worker, namespace cleanup, adapter, and
ingress tests pass with explicit disposable targets. No real WAHA presence event or customer message was used
for this task.
