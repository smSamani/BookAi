---
type: Component
title: BookAi customer Telegram transport
description: Separate customer Bot API configuration, authenticated private-text normalization and mock-only send boundary.
resource: ../../../server/integrations/telegram/customerAdapter.js
status: draft
tags: [architecture, telegram, messaging, customer, privacy]
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:35:00Z
sources:
  - id: customer-config
    resource: ../../../server/config/telegramCustomer.js
    title: Dedicated customer credentials and disabled defaults
  - id: customer-adapter
    resource: ../../../server/integrations/telegram/customerAdapter.js
    title: Customer update and send boundary
  - id: official-client
    resource: ../../../server/integrations/telegram/telegramClient.js
    title: Existing bounded official Telegram Bot API client
  - id: tests
    resource: ../../../server/tests/telegram-customer.test.js
    title: Synthetic customer transport tests
  - id: adr
    resource: ../../../docs/architecture/decisions/ADR-014-telegram-customer-transport.md
    title: Customer bot transport decision
---

The [Telegram Bot API](https://core.telegram.org/bots/api) becomes the target BookAi customer transport. Operator escalation remains separate; a customer token/secret must differ from the operator bot ID and secret.

The explicitly configured customer adapter verifies the single webhook token header before parsing an update; only private direct human text, with equal chat/user IDs, is normalized. Groups, bot messages, forward and unsupported media produce ignored results. Stable bot-scoped event, identity and chat-scoped message hashes are pseudonyms (not anonymization) and prevent chat-local message-ID collisions. The private chat target exists transiently at the adapter, and is persisted only in the protected recipient envelope in the [inbox service](telegram-customer-inbox-consent.md).

The adapter recognizes exact /start, /consent and /stop commands but does not grant consent or persist anything. Send uses the existing official client, explicitly injected mock fetch, bounded text, exact recipient response validation and no automatic retry. Provider errors discard raw description and credentials. Defaults are disabled; The subsequent inbox milestone provides a fixture-only HTTP route and durable consent, but still no production agent activation or live send.
