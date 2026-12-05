---
type: Architecture Component
title: Escalation Customer Answer Delivery
description: P7-T06 disabled-by-default background delivery of one accepted Telegram admin answer through the PostgreSQL-authoritative WhatsApp Outbox.
resource: ../../../server/services/escalationAnswerDeliveryService.js
tags: [architecture, component, escalation, whatsapp, outbox, postgres, security, phase-7]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:44:00Z
sources:
  - id: delivery-doc
    resource: ../../../docs/architecture/escalation-customer-answer-delivery.md
    title: P7-T06 customer answer delivery boundary and crash-consistency model
  - id: delivery-service
    resource: ../../../server/services/escalationAnswerDeliveryService.js
    title: Server-owned answer lookup, recipient resolution, Outbox scheduling, and completion reconciliation
  - id: delivery-contract
    resource: ../../../shared/contracts/escalationAnswerDelivery.js
    title: Strict delivery command, result, metadata, wrapper, and rendering contract
  - id: delivery-config
    resource: ../../../server/config/escalationAnswerDelivery.js
    title: Disabled-by-default delivery configuration and fail-closed requirements
  - id: escalation-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: Accepted answer lookup and recovery candidate persistence boundary
  - id: telegram-reply
    resource: ../../../server/services/telegramAdminReplyService.js
    title: P7-T05 answer acceptance callback boundary
  - id: outbox-dispatcher
    resource: ../../../server/services/outboxDispatcher.js
    title: Existing PostgreSQL Outbox and outbound-dispatch completion hook
  - id: delivery-tests
    resource: ../../../server/tests/escalation-answer-delivery.test.js
    title: P7-T06 strict contract and configuration tests
  - id: delivery-postgres-tests
    resource: ../../../server/tests/escalation-answer-delivery-postgres.integration.test.js
    title: P7-T06 isolated PostgreSQL scheduling, worker, restart, and failure tests
  - id: outbox-doc
    resource: ../../../docs/architecture/outbox-dispatcher.md
    title: Existing PostgreSQL-authoritative WhatsApp Outbox dispatcher
---

## Current status

P7-T06 is complete as a disabled-by-default background delivery boundary. An accepted immutable
`escalation-admin-answer-v1` row is resolved against its ticket and active conversation, rendered through
the fixed `escalation-customer-answer-v1` EN/TR wrappers, and scheduled as one existing PostgreSQL Outbox
intent. The ticket moves through `answered -> delivery_pending -> completed` only after an existing Outbox
provider-acceptance result. Phase 7 acceptance is complete after P7-T09.

## Authority and security

The scheduling caller supplies only opaque internal IDs and a server-generated operation ID. PostgreSQL
resolves the answer, ticket, conversation language, and current protected WhatsApp channel identity. The
recipient plaintext is unavailable until the existing Outbox send boundary. The Outbox job carries only its
UUID; Redis/BullMQ never carries answer text, customer data, or a recipient target. No cross-customer
fallback exists.

## Reliability

The answer UUID is the deterministic Outbox idempotency key. Scheduling, Outbox creation, and the initial
ticket transition are transactional. Startup recovery handles an accepted answer without an intent and a
sent Outbox whose ticket has not yet been completed. PostgreSQL leases and the existing send-phase protocol
provide duplicate resistance across workers and restarts. Provider-side distributed exactly-once delivery
is not claimed; ambiguous post-submission outcomes remain quarantined.

## Deferred boundaries

P7-T07 now reads reused-ticket state and reports pending or answer-delivery-in-progress status without
mutating the ticket or creating duplicate delivery work. P7-T08 owns reminder/expiry/business-hours policy,
and P7-T09 owns the read-only dashboard/AI Operations queue API foundation. Global Agent routing, live customer activation, and live
provider delivery remain separate operational decisions.

## BookAi customer channel adaptation

BookAi accepted operator answers keep the existing exact operator correlation and ticket state machine. The background scheduler determines customer delivery channel from trusted identity; Telegram requires the original ticket source turn to match the current consent grant. A stale or cross-customer grant cannot enqueue; durable Outbox authorization rechecks at submission. The mock scenario delivered once to the correct customer bot, not the operator chat.
