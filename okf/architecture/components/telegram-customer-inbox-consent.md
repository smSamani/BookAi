---
type: Component
title: Durable Telegram customer inbox, consent and Outbox
description: Transactional private-message ingress, protected recipient, consent history, exact notice ordering, and mock dispatch authorization.
resource: ../../../server/services/telegramCustomerIngressService.js
status: draft
tags: [architecture, backend, messaging, telegram, consent, privacy]
generated:
  by: openai/gpt-6.2
  at: 2026-12-07T13:22:00Z
sources:
  - id: migration
    resource: ../../../server/db/migrations/0024_telegram_customer_consent.sql
    title: Additive consent persistence and Telegram recipient envelope support
  - id: service
    resource: ../../../server/services/telegramCustomerIngressService.js
    title: Persist-first inbound and consent command boundary
  - id: consent-repo
    resource: ../../../server/repositories/postgres/postgresTelegramConsentRepository.js
    title: Monotonic state, audit and trusted eligibility projection
  - id: outbox-repo
    resource: ../../../server/repositories/postgres/postgresOutboxRepository.js
    title: Atomic delivery authorization at submission boundary
  - id: provider
    resource: ../../../server/integrations/telegram/customerAdapter.js
    title: Bot-scoped direct message adapter and exact provider receipt
  - id: dispatch
    resource: ../../../server/services/outboundDeliveryService.js
    title: Channel-specific protected Outbox dispatch
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: Isolated fixture-only customer runtime composition
  - id: http
    resource: ../../../server/app.js
    title: Separate bounded authenticated customer webhook
  - id: tests
    resource: ../../../server/tests/telegram-customer-ingress.test.js
    title: Actual disposable PostgreSQL and mock API scenarios
---

The BookAi customer route POST /api/integrations/telegram/customer/webhook is disabled by default. It requires a separately configured customer bot, an explicitly injected fixture fetch, a positively validated TEST_DATABASE_URL and a supplied pool whose current schema is generated for testing. It cannot run in JSON, development/production-like or legacy WhatsApp customer mode. If the operator bot is enabled in that fixture, a separate injected operator transport is mandatory. External LangSmith tracing cannot be enabled in this fixture.

Authenticated raw JSON bytes are bounded before processing; webhook events are durably deduplicated by opaque event ID and payload hash. Only a direct private human sender resolves a Telegram identity and conversation. The recoverable recipient uses the existing AES-GCM identity/channel-associated envelope. The stable bot scope must match the adapter before dispatch; unconfigured channels are deferred rather than routed through a different transport.

The consent repository stores pending/granted/withdrawn state and immutable command audit. First contact produces one fixed, versioned synthetic-data consent notice (v4 covers optional synthetic voice/photo processing, PDF metadata/temporary protected byte storage, and local service-topic conversation memory for up to 30 days) via the PostgreSQL Outbox. It does not store pre-consent authored text. Grant requires an exact /consent command later in the private-chat sequence than an accepted notice; the repository also verifies exact v4 notice text, metadata/version, expected variant, recipient, conversation, and Outbox content/delivery. Any mismatched pending notice is reissued and cannot grant. Stale command sequences cannot reverse newer decisions. Prior notice-version grants are ineligible; a fresh delivered v4 notice and later opt-in are required, and notice supersession clears old fetchable media handles atomically. /stop withdraws even when the conversation is blocked and requires new notice plus new opt-in for resumed consent.

Post-consent inbound messages carry the current consent epoch. Customer Outbox messages must carry the same epoch in canonical metadata, verified with active conversation and consent in the PostgreSQL submission-start transaction; the pending, exact notice is the only exception. An already-submitted send may complete after withdrawal or pause; it cannot be unsent and ambiguous results are not automatically retried. Old response epochs cannot send after a later opt-in. Future agent consumption MUST compare every persisted source message's epoch with the current trusted grant before routing or side effects.

This milestone implements a real isolated database/HTTP/mocked delivery path; no live customer bot, no production consumer, no automatic booking or status routing. The subsequent response adaptation derives original consent from all persisted source-turn memberships for both fixed responses and independently accepted operator answers; cross-customer or stale consent does not enqueue.


M6 optional media handles are created only inside the same current-consent transaction as the inbound message, and never before opt-in. Withdrawal and takeover revoke fetchable media references; terminal jobs clear them as part of the same database transaction. See [Telegram customer transport](telegram-customer-transport.md). No customer media is sent to a live processing service.

M13: explicit fresh private /start can replace a terminal failed notice; the previous exact notice becomes ineligible and a later accepted notice plus later opt-in is still required. A bounded deep-link start payload is discarded, not stored or treated as ordinary customer text. Username suffixes are not interpreted without a verified username. The ingress transaction has a bounded 12s lock wait; timeout rolls back and returns failure rather than acknowledging an unpersisted withdrawal.

M20: notice v4 also discloses the bounded local conversation recall engine. The separate Gemini test notice is versioned v2; historical memory is never sent to Gemini. Withdrawal, renewal and automation-generation changes purge derived vectors within the transaction. Source/audit retention remains distinct. See [memory architecture](../../../docs/architecture/memory-context-comparison.md).
