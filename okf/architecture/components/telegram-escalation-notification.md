---
type: Architecture Component
title: Telegram Escalation Notification
description: P7-T04 durable Telegram notification intent, P7-T08 bounded reminder occurrences, and P7-T05 exact admin reply correlation with bounded answer persistence.
resource: ../../../server/services/telegramEscalationNotificationService.js
tags: [architecture, component, escalation, telegram, queue, postgres, security, phase-7]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T13:39:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/telegram-escalation-notification.md
    title: P7-T04 notification boundary, template, retry, and exclusion rules
  - id: notification-service
    resource: ../../../server/services/telegramEscalationNotificationService.js
    title: PostgreSQL-authoritative Telegram notification orchestration
  - id: notification-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketNotificationRepository.js
    title: Transactional notification intent, lease, retry, and provider correlation repository
  - id: notification-migration
    resource: ../../../server/db/migrations/0019_escalation_ticket_notifications.sql
    title: Additive Telegram notification intent schema
  - id: time-policy-migration
    resource: ../../../server/db/migrations/0021_escalation_time_policy.sql
    title: Additive initial/reminder notification occurrence schema for P7-T08
  - id: notification-worker
    resource: ../../../server/workers/telegramEscalationNotificationWorker.js
    title: Bounded Telegram notification queue worker
  - id: notification-queue
    resource: ../../../server/queues/telegramNotificationJobs.js
    title: Opaque stable-ID telegram-notification queue job contract
  - id: telegram-adapter
    resource: ../../../server/integrations/telegram/adapter.js
    title: Fixed configured-destination Telegram escalation operation
  - id: telegram-config
    resource: ../../../server/config/telegram.js
    title: Disabled-by-default Telegram escalation notification configuration
  - id: notification-tests
    resource: ../../../server/tests/telegram-escalation-notification.test.js
    title: Focused unit and isolated PostgreSQL notification evidence
  - id: time-policy-tests
    resource: ../../../server/tests/escalation-time-policy-postgres.integration.test.js
    title: P7-T08 reminder persistence, restart, reply-correlation, and concurrency evidence
  - id: reply-doc
    resource: ../../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 exact reply correlation and answer persistence boundary
  - id: reply-service
    resource: ../../../server/services/telegramAdminReplyService.js
    title: P7-T05 authorized reply normalization service
  - id: reply-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: P7-T05 transactional answer acceptance and ticket transition
  - id: reply-migration
    resource: ../../../server/db/migrations/0020_escalation_ticket_answers.sql
    title: P7-T05 additive answer schema
  - id: reply-tests
    resource: ../../../server/tests/telegram-admin-reply-postgres.integration.test.js
    title: P7-T05 isolated correlation and concurrency evidence
  - id: ticket-foundation
    resource: ../../../server/services/escalationService.js
    title: P7-T01 authoritative ticket state-machine service
  - id: ticket-deduplication
    resource: ../../../server/services/ticketDeduplicationService.js
    title: P7-T03 best-effort notification intent scheduling boundary
  - id: queue-readme
    resource: ../../../server/queues/README.md
    title: Redis/BullMQ operational queue boundary
  - id: follow-up-doc
    resource: ../../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 read-only reused-ticket follow-up boundary
  - id: follow-up-service
    resource: ../../../server/services/escalationPendingFollowUpService.js
    title: Server-owned follow-up state projection without notification resend
  - id: follow-up-tests
    resource: ../../../server/tests/escalation-pending-follow-up.test.js
    title: P7-T07 lifecycle and no-mutation verification
---

## Current status

P7-T04 is complete as a disabled-by-default notification foundation. A pending ticket can create one
conversation-owned initial Telegram notification intent, and P7-T08 can create bounded ordinal reminder
occurrences for a notified ticket. The queue carries only the notification UUID, the worker claims through
PostgreSQL, the adapter sends only to the configured approved Chat, and a successful provider response is
correlated before the P7-T01 service transitions the ticket to notified. Phase 7 remains in progress because
P7-T09 is not started.

## Authority and security

PostgreSQL owns ticket and notification state, attempt count, leases, external message correlation, and the
bounded administrator answer. P7-T05 correlates only a reply to a sent notification in the configured
Telegram escalation Chat and applies `notified -> answered` in one transaction.
Redis/BullMQ is operational wake-up/retry infrastructure. The source normalized turn is loaded through
conversation ownership. Message content is bounded plain text treated as untrusted and redacted for
obvious contact/provider-key patterns. Raw Telegram updates and provider credentials are not persisted.

## Failure and idempotency

One initial Telegram notification and at most the configured bounded reminder occurrences exist per ticket.
Migration `0021` makes `(ticket, provider, kind, reminder ordinal)` unique. Stable queue IDs and database
leases prevent normal duplicate sends; a sent row is reconciled without another adapter call. Temporary
provider failures receive bounded retries and permanent initial failures leave the ticket pending, while
permanent reminder failures leave the ticket notified. Distributed exactly-once delivery is not claimed.

## Deferred boundary

P7-T06 customer answer delivery is now a separate disabled-by-default PostgreSQL Outbox boundary. P7-T07
reads reused-ticket state and emits fixed pending or delivery-in-progress directives without another
Telegram notification or Outbox action. P7-T08 now owns the disabled-by-default reminder/expiry/business-hours
policy and uses this notification boundary; P7-T09 dashboard, live Telegram operations, and global production
routing remain pending.
