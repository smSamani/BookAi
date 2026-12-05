---
type: Component
title: BookAi customer Telegram transport
description: Separate customer Bot API configuration, authenticated private text and optional fixture media normalization and mock-only send boundary.
resource: ../../../server/integrations/telegram/customerAdapter.js
status: draft
tags: [architecture, telegram, messaging, customer, privacy]
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T11:13:00Z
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
  - id: media-protector
    resource: ../../../server/security/telegramMediaHandleProtector.js
    title: Separate message-scoped encrypted provider reference
  - id: media-source
    resource: ../../../server/media/source/telegramCustomerMediaSource.js
    title: Authenticated current-grant file source
  - id: media-migration
    resource: ../../../server/db/migrations/0029_telegram_customer_media_handles.sql
    title: Protected media handles and atomic revocation
  - id: media-scenario
    resource: ../../../server/tests/telegram-customer-media.test.js
    title: Real fixture media and withdrawal scenarios
  - id: adr
    resource: ../../../docs/architecture/decisions/ADR-014-telegram-customer-transport.md
    title: Customer bot transport decision
---

The [Telegram Bot API](https://core.telegram.org/bots/api) becomes the target BookAi customer transport. Operator escalation remains separate; a customer token/secret must differ from the operator bot ID and secret.

The explicitly configured customer adapter verifies the single webhook token header before parsing an update; only private direct human messages, with equal chat/user IDs, are normalized. Text is the default. Optional bounded voice/photo/PDF metadata processing is described below. Groups, bots, forwarded messages and unsupported attachments produce ignored results. Stable bot-scoped event, identity and chat-scoped message hashes are pseudonyms (not anonymization) and prevent chat-local message-ID collisions. The private chat target exists transiently at the adapter, and is persisted only in the protected recipient envelope in the [inbox service](telegram-customer-inbox-consent.md).

The adapter recognizes exact /start, /consent and /stop commands but does not grant consent or persist anything. Send uses the existing official client, explicitly injected mock fetch, bounded text, exact recipient response validation and no automatic retry. Provider errors discard raw description and credentials. Defaults are disabled; The subsequent inbox milestone provides a fixture-only HTTP route and durable consent, but still no production agent activation or live send.


## M6/M11 optional media fixture transport

The verified media-enabled fixture accepts standalone voice notes, bounded photos and explicitly declared PDF documents with protected local storage and both explicitly fake processing providers. The narrow PDF path uses the official [Document](https://core.telegram.org/bots/api#document) and [getFile](https://core.telegram.org/bots/api#getfile) fields; sender filenames and unique IDs are discarded. File path extension, MIME, size and signature are checked; protected PDF bytes are retained temporarily under existing fixture retention, but never parsed, rendered, OCR'd, executed, passed to a model/provider, or exposed in the dashboard. The metadata filename is always document.pdf. Photo/PDF captions remain customer-authored text, not attachment-derived evidence. Voice captions are rejected because the normalized voice contract cannot represent them without losing provenance. Non-PDF documents, video, group content and unsupported formats remain disabled. Consent notice v3 explicitly describes PDF handling and local byte storage; v1/v2 grants must be renewed. Superseded notice reissue clears outstanding handles in the same transaction. No media content or downloadable file reference is retained before consent.

Migration 0029 stores the provider file reference only in an AES-GCM envelope with a purpose-derived key and AAD binding bot scope, message, conversation, consent epoch and takeover generation. Raw reference and provider path never enter the normalized turn, queue, model input or operational projection. Digest preserves duplicate-message consistency. The source checks current consent and scope before official [getFile](https://core.telegram.org/bots/api#getfile) and fixed-origin file retrieval; no getFile internal retry, no redirects or caller URL, bounded path/type/size and signature/dimensions. Stream is periodically checked; an already-started mock transfer may have delivered in-flight bytes, but stale authorization cannot persist a generated result. Finalization locks and rechecks the grant in the same transaction as result persistence. Terminal job/status triggers and withdrawal clear fetchable ciphertext atomically; protected fixture bytes follow existing media retention/deletion until cleanup.

Real isolated PostgreSQL, Redis, local HTTP, fake image/transcription providers and explicit mock Telegram transport validate voice, photo and PDF metadata normalization, generated-only trust boundary, encrypted scope isolation, pre-consent absence, withdrawal during delayed getFile (no file download), final grant failure after fake provider output, and terminal handle revocation. No real multimedia provider or customer account is invoked.

See the [fixture format matrix](../../../docs/delivery/bookai-fixture-runbook.md#optional-synthetic-voice-image-and-pdf-coverage) for allowed media, defaults, rejected formats and production limitations.
