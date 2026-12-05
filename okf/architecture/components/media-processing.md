---
type: Component
title: Secure Media Processing Foundation
description: PostgreSQL-authoritative media assets and jobs, bounded provider-media validation, protected development storage, and pending transcription/image provider boundaries.
resource: ../../../server/services/mediaProcessingService.js
tags: [architecture, media, multimodal, security, queue, postgres]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T11:13:00Z
sources:
  - id: media-foundation-doc
    resource: ../../../docs/architecture/media-processing-foundation.md
    title: P5-T01C media processing boundary and deferred decisions
  - id: media-config
    resource: ../../../server/config/mediaProcessing.js
    title: Fail-closed media processing configuration
  - id: media-migration
    resource: ../../../server/db/migrations/0012_media_processing_foundation.sql
    title: Additive media asset, job, and result schema
  - id: media-service
    resource: ../../../server/services/mediaProcessingService.js
    title: PostgreSQL-authoritative media processing lifecycle
  - id: media-source
    resource: ../../../server/media/source/inboundMediaSource.js
    title: Trusted internal provider-media source boundary
  - id: media-policy
    resource: ../../../server/media/validation/mediaPolicy.js
    title: Bounded MIME, signature, size, duration, and image policy
  - id: media-storage
    resource: ../../../server/media/storage/protectedFileStorage.js
    title: Protected local development/test storage abstraction
  - id: media-transcription
    resource: ../../../server/media/providers/transcriptionProvider.js
    title: Bounded transcription provider interface and deterministic fake
  - id: media-description
    resource: ../../../server/media/providers/imageDescriptionProvider.js
    title: Bounded image-description provider interface and deterministic fake
  - id: media-queue
    resource: ../../../server/queues/mediaProcessingJobs.js
    title: Opaque media BullMQ payload and stable job ID
  - id: media-worker
    resource: ../../../server/workers/mediaProcessingWorker.js
    title: Media processing worker boundary
  - id: media-runtime
    resource: ../../../server/services/mediaProcessingRuntime.js
    title: Queue worker and PostgreSQL reconciliation lifecycle
  - id: media-deletion
    resource: ../../../server/services/mediaDeletionService.js
    title: Protected media deletion service
  - id: media-retention
    resource: ../../../server/services/mediaRetentionService.js
    title: Expiry selection and retention service
  - id: media-migration-test
    resource: ../../../server/tests/db-migrations.test.js
    title: Migration discovery and schema safety verification
  - id: media-tests
    resource: ../../../server/tests/media-processing.test.js
    title: Media policy, storage, provider, and queue contract tests
  - id: media-postgres-tests
    resource: ../../../server/tests/media-processing-postgres.test.js
    title: Isolated PostgreSQL media lifecycle tests
  - id: media-redis-tests
    resource: ../../../server/tests/media-processing-redis.integration.test.js
    title: Isolated Redis/BullMQ media queue tests
  - id: turn-assembly-doc
    resource: ../../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D normalized-turn assembly boundary
  - id: turn-assembly-service
    resource: ../../../server/services/turnAssembly.js
    title: P5-T01D PostgreSQL-authoritative turn assembly
---

# Secure Media Processing Foundation

P5-T01C is implemented as a disabled-by-default, PostgreSQL-authoritative processing foundation. Inbound
messages remain the source record; one asset and one idempotent job can be prepared after media ingress. The
queue contains only an internal job UUID. Provider media retrieval is restricted to the adapter boundary,
and the current WAHA connector remains provider-pending because no verified download endpoint is present.

Local protected-file storage and fake transcription/image-description providers are permitted only for
development/test fixtures. Production-like configuration rejects them. Download and provider deadlines,
signature-required processable media, safe filename handling, and separate quarantine retention are enforced
by the foundation. No OCR, speech-to-text vendor, vision, document parsing, Agent routing, Outbox, customer
reply, or semantic conversation grouping exists here. P5-T01D separately consumes completed media results
as generated normalized parts; it preserves the original media part and does not add a provider or model.

## BookAi Telegram fixture (M11)

Private post-consent PDFs with matching bounded MIME/extension/header are supported via the existing internal safe-metadata branch. Sender names and raw provider references are excluded, fixed filename document.pdf, no parse/render/OCR/model access to PDF bytes. Protected temporary fixture files follow current retention. See [transport](telegram-customer-transport.md) and [retention policy](bookai-retention.md). Production malware scanning and legal retention approval are not implemented.
