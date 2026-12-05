---
type: Architecture Component
title: Telegram Admin Bot Skeleton
description: P4-T07 Telegram administration adapter, authenticated Webhook boundary, allow-list, health, and fixed test-message operation.
resource: ../../../server/integrations/telegram/adapter.js
tags: [architecture, component, telegram, security, messaging]
status: draft
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T12:45:00Z
sources:
  - id: telegram-adapter
    resource: ../../../server/integrations/telegram/adapter.js
    title: Telegram admin adapter boundary and normalized update contract
  - id: telegram-client
    resource: ../../../server/integrations/telegram/telegramClient.js
    title: Native Telegram Bot API client with bounded requests and provider mapping
  - id: telegram-config
    resource: ../../../server/config/telegram.js
    title: Validated Telegram token, Webhook, ID, allow-list, and rate configuration
  - id: telegram-service
    resource: ../../../server/services/telegramAdminService.js
    title: Webhook secret verification, allow-list, and bounded duplicate handling
  - id: telegram-route
    resource: ../../../server/app.js
    title: Raw Node HTTP Telegram admin Webhook route
  - id: telegram-runtime
    resource: ../../../server/createRuntime.js
    title: Runtime composition and safe health integration
  - id: telegram-tests
    resource: ../../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram configuration, client, adapter, service, and HTTP tests
  - id: telegram-operations
    resource: ../../../scripts/telegram/admin-channel.mjs
    title: Explicit health, Webhook registration, and fixed approved-Chat test command
  - id: telegram-doc
    resource: ../../../docs/architecture/telegram-admin-bot.md
    title: Telegram admin skeleton architecture and operational boundary
  - id: telegram-reply-doc
    resource: ../../../docs/architecture/telegram-admin-reply-correlation.md
    title: P7-T05 exact admin reply correlation boundary
  - id: telegram-reply-service
    resource: ../../../server/services/telegramAdminReplyService.js
    title: P7-T05 authorized answer normalization service
  - id: telegram-reply-tests
    resource: ../../../server/tests/telegram-admin-reply.test.js
    title: P7-T05 synthetic authorization and answer tests
  - id: adr-006
    resource: ../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted future Telegram escalation channel direction
  - id: http-security
    resource: ../../../server/security/HTTP_SECURITY.md
    title: HTTP body, header, rate-limit, and redaction boundary
  - id: secrets
    resource: ../../../server/security/SECRETS.md
    title: Secret injection and redaction boundary
---

## Current implementation

P4-T07 implements a disabled-by-default Telegram administration-channel skeleton. The runtime creates a
native-fetch `TelegramAdminAdapter` and `TelegramAdminService` without making a network request at import
or startup. The provider client owns the fixed official Telegram Bot API origin and maps `getMe`,
`getWebhookInfo`, `setWebhook`, and `sendMessage` to bounded internal projections.

The Webhook route is `POST /api/integrations/telegram/admin/webhook`. It requires JSON and the
`X-Telegram-Bot-Api-Secret-Token` header, compares the secret in a constant-time-safe path, applies a
bounded request body and rate limit, and normalizes only `message` text updates. Both the canonical User
ID and Chat ID must be in their exact configured allow-lists. Usernames and display names are not authority.

Telegram IDs are represented as canonical decimal strings after exact range validation. Unsafe JavaScript
numeric values and malformed decimal values are rejected. Unsupported update types, media, bot-authored
messages, and unauthorized User/Chat combinations produce no business side effects.

Approved duplicate `update_id` values are handled once per process by a bounded in-memory cache. This is
acceptable for the non-business skeleton only; it is not durable idempotency and must not be reused for
Phase 7 escalation tickets.

## Explicit operations and health

`node scripts/telegram/admin-channel.mjs health` performs read-only `getMe` and `getWebhookInfo` checks.
`register-webhook` explicitly calls `setWebhook` with only `message` updates and does not drop pending
updates unless `--drop-pending-updates` is supplied. `send-test-message` calls `sendMessage` only for the
configured `TELEGRAM_TEST_CHAT_ID` and fixed non-sensitive connectivity text. There is no public send
endpoint and no automatic startup registration.

Internal runtime health contains bounded Telegram bot and Webhook projections. Readiness exposes only a
safe enabled/status/configured summary, and Telegram health does not make Core API, WhatsApp ingress, or
Outbox readiness fail. The bot token, Webhook secret, full provider URL, full IDs, update payload, and
message text are excluded from diagnostics.

## Implementation status and boundaries

The synthetic test suite passes for configuration, client calls, provider errors, ID safety, Webhook
authentication, allow-list combinations, duplicate updates, health, fixed test-message targeting, HTTP
limits, and safe readiness projection. A live operator run on 2026-08-04 passed `getMe` and
`getWebhookInfo`; the latter reported no Webhook configured. The existing CLI sent exactly one fixed
non-PII test message, and the Adapter validated the returned Chat against the configured allow-listed test
Chat. No public Webhook was registered and no inbound Telegram Update was tested.

Phase 7 escalation ticket creation, durable notification state, customer answer delivery, Agent behavior,
Redis jobs, and Outbox records remain outside this P4-T07 component. P7-T05 uses this shared transport
boundary for exact authorized admin replies and persists answers through its separate PostgreSQL component;
it does not make the skeleton a customer-delivery or staff-dashboard feature. `ADR-006` remains the
accepted escalation direction; P4-T08 conversation ordering is separate and Phase 7 remains in progress.
