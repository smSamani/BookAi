---
type: Architecture Component
title: Telegram Admin Reply Correlation
description: P7-T05 exact Telegram notification reply correlation, authorized answer persistence, and atomic notified-to-answered transition.
resource: ../../../server/services/telegramAdminReplyService.js
tags: [architecture, component, escalation, telegram, postgres, security, phase-7]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: correlation-doc
    resource: ../../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 inbound Telegram admin reply boundary and deferred customer delivery
  - id: reply-service
    resource: ../../../server/services/telegramAdminReplyService.js
    title: Authorized admin answer normalization and correlation handoff
  - id: escalation-repository
    resource: ../../../server/repositories/postgres/postgresEscalationTicketRepository.js
    title: Atomic answer persistence and ticket state transition repository
  - id: answer-contract
    resource: ../../../shared/contracts/telegramEscalationNotification.js
    title: Versioned Telegram admin answer and notification contracts
  - id: answer-migration
    resource: ../../../server/db/migrations/0020_escalation_ticket_answers.sql
    title: Additive one-answer-per-ticket PostgreSQL schema
  - id: time-policy-migration
    resource: ../../../server/db/migrations/0021_escalation_time_policy.sql
    title: Additive notification kind and reminder ordinal schema used by P7-T08
  - id: telegram-admin-service
    resource: ../../../server/services/telegramAdminService.js
    title: Shared Telegram webhook authentication and admin update boundary
  - id: reply-tests
    resource: ../../../server/tests/telegram-admin-reply.test.js
    title: P7-T05 unit boundary tests
  - id: reply-postgres-tests
    resource: ../../../server/tests/telegram-admin-reply-postgres.integration.test.js
    title: P7-T05 isolated PostgreSQL correlation and concurrency tests
---

## Current status

P7-T05 is complete as a disabled-by-default inbound correlation boundary. Authorized text replies must
come from an allow-listed stable numeric Telegram user in the exact configured escalation Chat and must
reply to a PostgreSQL-persisted `sent` P7-T04 initial or P7-T08 reminder notification. PostgreSQL persists one bounded
`escalation-admin-answer-v1` answer and atomically transitions the ticket from `notified` to `answered`.
Phase 7 acceptance is complete after P7-T09; dashboard UI and management actions remain outside this component.

## Authority and security

The existing Telegram secret-header route and adapter remain the transport boundary. Usernames and display
names are not authority. The raw Telegram update is not persisted; only canonical IDs, bounded normalized
answer text, and safe answer metadata are stored. Database uniqueness handles update/message replay and
ticket-level one-answer ownership. No customer data is loaded merely to correlate an answer.

## Deferred boundaries

P7-T06 now owns the separate background customer answer delivery and Outbox integration boundary. P7-T07
owns pending follow-up behavior, P7-T08 owns the deterministic reminder/expiry/business-hours policy, and
P7-T09 owns the read-only dashboard/AI Operations queue API foundation. P7-T05 itself still does not send to WhatsApp or Telegram, create
customer Outbox records, or implement global routing.
