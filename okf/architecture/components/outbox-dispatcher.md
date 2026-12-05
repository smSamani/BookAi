---
type: Component
title: WhatsApp Outbox Dispatcher
description: PostgreSQL-authoritative scanner, BullMQ producer, delivery Worker, and WhatsApp Adapter orchestration for outbound text delivery.
resource: ../../../server/services/outboxDispatcher.js
tags: [architecture, backend, messaging, outbox, redis, bullmq, whatsapp]
status: draft
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:35:00Z
sources:
  - id: dispatcher-doc
    resource: ../../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: dispatcher-config
    resource: ../../../server/config/outboxDispatcher.js
    title: Validated Outbox dispatcher configuration
  - id: dispatcher-service
    resource: ../../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: scanner
    resource: ../../../server/services/outboxScanner.js
    title: Bounded Outbox scanner and BullMQ producer
  - id: worker
    resource: ../../../server/workers/outboxDeliveryWorker.js
    title: Opaque Outbox delivery Worker delegation boundary
  - id: dispatcher-runtime
    resource: ../../../server/services/outboxDispatcher.js
    title: Dispatcher lifecycle and internal health aggregation
  - id: outbox-repository
    resource: ../../../server/repositories/postgres/postgresOutboxRepository.js
    title: PostgreSQL delivery context, metrics, lease, and outcome operations
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: Runtime composition and graceful dispatcher lifecycle
  - id: queue-runtime
    resource: ../../../server/queues/runtime.js
    title: Redis/BullMQ lifecycle and health foundation
  - id: queue-names
    resource: ../../../server/queues/names.js
    title: Approved outbound-dispatch queue name
  - id: recipient-protector
    resource: ../../../server/security/recipientTargetProtector.js
    title: Protected recoverable WhatsApp recipient target
  - id: adapter
    resource: ../../../server/integrations/whatsapp/adapter.js
    title: Replaceable WhatsApp Adapter send boundary
  - id: dispatcher-unit-tests
    resource: ../../../server/tests/outbox-dispatcher.test.js
    title: Outbox dispatcher unit and contract tests
  - id: dispatcher-postgres-tests
    resource: ../../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL dispatcher integration tests
  - id: dispatcher-redis-tests
    resource: ../../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher integration tests
  - id: messaging-persistence
    resource: ../../../docs/architecture/messaging-persistence.md
    title: Messaging persistence and Outbox authority
  - id: delivery-safety
    resource: ../../../docs/architecture/outbox-delivery-safety.md
    title: Protected recipient and lease safety prerequisites
  - id: queue-runbook
    resource: ../../../server/queues/README.md
    title: Redis/BullMQ operations and dispatcher boundary
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted Redis/BullMQ asynchronous-processing direction
  - id: adr-005
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted replaceable WAHA pilot adapter direction
  - id: conversation-ordering
    resource: ../../../docs/architecture/conversation-ordering.md
    title: Separate P4-T08 inbound conversation-ordering boundary
---

## Current status

P4-T06 implements a disabled-by-default dispatcher for the approved `outbound-dispatch` queue. The
scanner enqueues bounded jobs containing only `{ outboxId }`; the Worker delegates to the delivery service;
the delivery service claims the PostgreSQL row, validates the canonical outbound message, decrypts the
protected direct WhatsApp target, commits `submission_started`, calls the Adapter, and persists accepted,
retryable, dead-letter, or ambiguous outcomes. Redis is operational infrastructure, not the business
record.

Unit coverage and an explicit isolated PostgreSQL suite pass with a synthetic Adapter. The dedicated
Redis/BullMQ suite passed 11/11 with zero skips against a disposable localhost-only `redis:7.4.2-alpine`
instance on database 15, using a tmpfs-backed `/data` path with no persistent volume and a unique namespace.
It verified real enqueueing, two competing Workers,
PostgreSQL-owned retry/exhaustion, stale recovery, namespace cleanup, and Redis stop/start recovery. A
hard Redis stop required a fresh queue runtime and dispatcher restart; seamless reconnect is not claimed.
No real WhatsApp account was paired and no real message was sent. `status: draft` reflects unverified
production operations and real connector delivery, not uncertainty about the code boundaries.

## Authority and recovery

PostgreSQL owns Outbox state, canonical message state, leases, attempt counts, retry timing, failure
categories, and idempotency. BullMQ jobs are opaque wake-up signals. Stable `outbox-<UUID>` job IDs and
one BullMQ attempt prevent generic queue retries from owning Provider delivery retry. Redis enqueue failure
does not mutate PostgreSQL, so a later scan can recover pending work.

Claims use the existing transaction and lease-token protocol. An expired pre-submission claim returns to
`pending/not_started`; an expired post-submission claim becomes `failed/outcome_unknown`. Known safe
pre-acceptance unavailability may be rescheduled with a bounded delay. Permanent and ambiguous outcomes
are not blindly replayed. Duplicate jobs after a durable `sent` or quarantined result no-op.

## Privacy and boundaries

Delivery context is loaded through the repository. Recipient ciphertext is decrypted only in the delivery
service immediately before the Adapter call. Message content, recipient plaintext/ciphertext, customer PII,
keys, and Provider responses do not enter Redis or logs. The public health projection exposes only safe
dispatcher enabled/status fields; internal health contains bounded counters and sanitized categories.

This component does not implement ACK handling, media/voice delivery, Agent-generated content, automatic
customer replies, Telegram escalation, or a replay endpoint. P4-T08 now provides a separate inbound
conversation-ordering boundary; it does not change this Outbox state machine. P4-T07 remains outside this
component.

BookAi adds exact Telegram customer adapter scope and channel-specific mock dispatch. The PostgreSQL submission boundary checks current grant epoch and active conversation, or the exact pending consent notice. Unconfigured transports are deferred; no WhatsApp fallback occurs. See [Telegram inbox and consent](telegram-customer-inbox-consent.md).
