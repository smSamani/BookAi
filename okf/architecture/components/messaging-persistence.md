---
type: Component
title: Messaging Persistence Foundation
description: PostgreSQL tables, repositories, authenticated persist-first WhatsApp ingress, conversation-ordering batches, media processing, and the Outbox authority used by durable channel messaging.
resource: ../../../server/db/migrations/0006_messaging_persistence.sql
tags: [architecture, backend, persistence, messaging]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-05T16:18:46Z
sources:
  - id: messaging-doc
    resource: ../../../docs/architecture/messaging-persistence.md
    title: P4-T02 messaging persistence foundation and boundaries
  - id: messaging-migration
    resource: ../../../server/db/migrations/0006_messaging_persistence.sql
    title: Additive channel and messaging schema migration
  - id: unlinked-messaging-migration
    resource: ../../../server/db/migrations/0007_unlinked_messaging_identity.sql
    title: Nullable unlinked identity and conversation ownership migration
  - id: delivery-safety-migration
    resource: ../../../server/db/migrations/0008_outbound_delivery_prerequisites.sql
    title: Protected recipient and Outbox delivery-safety migration
  - id: conversation-processing-migration
    resource: ../../../server/db/migrations/0009_conversation_processing.sql
    title: Durable conversation-processing batch and membership migration
  - id: phase4-acceptance-migration
    resource: ../../../server/db/migrations/0010_phase4_acceptance_claim.sql
    title: Durable Phase 4 acceptance first-sender claim migration
  - id: message-repository
    resource: ../../../server/repositories/postgres/postgresMessageRepository.js
    title: PostgreSQL message repository and idempotent inbound operations
  - id: identity-repository
    resource: ../../../server/repositories/postgres/postgresChannelIdentityRepository.js
    title: Customer-scoped channel identity repository
  - id: conversation-repository
    resource: ../../../server/repositories/postgres/postgresConversationRepository.js
    title: Conversation lifecycle and active-conversation repository
  - id: inbound-repository
    resource: ../../../server/repositories/postgres/postgresInboundEventRepository.js
    title: Inbound event deduplication and processing repository
  - id: ingress-service
    resource: ../../../server/services/whatsappIngressService.js
    title: Authenticated WhatsApp persist-first ingress service
  - id: outbox-repository
    resource: ../../../server/repositories/postgres/postgresOutboxRepository.js
    title: Outbox idempotency, lease, send-phase, recovery, and delivery repository
  - id: conversation-processing-repository
    resource: ../../../server/repositories/postgres/postgresConversationProcessingRepository.js
    title: PostgreSQL conversation-processing batch and membership repository
  - id: recipient-protector
    resource: ../../../server/security/recipientTargetProtector.js
    title: AES-256-GCM protected WhatsApp recipient-target service
  - id: recipient-target-config
    resource: ../../../server/config/recipientTarget.js
    title: Protected recipient-target runtime configuration
  - id: repository-interfaces
    resource: ../../../server/repositories/interfaces.js
    title: Messaging repository method contracts
  - id: json-compatibility
    resource: ../../../server/repositories/json/jsonMessagingRepositories.js
    title: Fail-closed JSON messaging compatibility stubs
  - id: messaging-tests
    resource: ../../../server/tests/db-messaging.test.js
    title: Focused PostgreSQL messaging persistence integration tests
  - id: ingress-tests
    resource: ../../../server/tests/whatsapp-ingress.test.js
    title: Synthetic authenticated WhatsApp ingress integration tests
  - id: delivery-safety-tests
    resource: ../../../server/tests/outbox-delivery-safety.test.js
    title: Isolated Outbox delivery-safety prerequisite tests
  - id: recipient-protector-tests
    resource: ../../../server/tests/recipient-target-protector.test.js
    title: Protected recipient-target unit tests
  - id: delivery-safety-doc
    resource: ../../../docs/architecture/outbox-delivery-safety.md
    title: Outbox delivery-safety prerequisites consumed by the dispatcher
  - id: dispatcher-doc
    resource: ../../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: dispatcher-service
    resource: ../../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: dispatcher-scanner
    resource: ../../../server/services/outboxScanner.js
    title: Bounded Outbox scanner and opaque queue producer
  - id: dispatcher-worker
    resource: ../../../server/workers/outboxDeliveryWorker.js
    title: Outbox Worker delegation boundary
  - id: dispatcher-tests
    resource: ../../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL Outbox dispatcher verification
  - id: dispatcher-redis-tests
    resource: ../../../server/tests/outbox-dispatcher-redis.integration.test.js
    title: Live Redis/BullMQ Outbox dispatcher verification
  - id: conversation-ordering-doc
    resource: ../../../docs/architecture/conversation-ordering.md
    title: P4-T08 conversation-ordering architecture and verification boundary
  - id: conversation-ordering-tests
    resource: ../../../server/tests/conversation-ordering.test.js
    title: PostgreSQL and Redis conversation-ordering verification
  - id: acceptance-doc
    resource: ../../../docs/architecture/phase4-messaging-acceptance.md
    title: Phase 4 corrective messaging-acceptance boundary and live-gate status
  - id: acceptance-config
    resource: ../../../server/config/phase4Acceptance.js
    title: Fail-closed Phase 4 acceptance configuration
  - id: acceptance-service
    resource: ../../../server/services/phase4Acceptance.js
    title: Deterministic acceptance response processor using PostgreSQL Outbox idempotency
  - id: acceptance-tests
    resource: ../../../server/tests/phase4-acceptance.test.js
    title: PostgreSQL and Redis acceptance-boundary verification
  - id: media-migration
    resource: ../../../server/db/migrations/0012_media_processing_foundation.sql
    title: Additive media asset, job, and generated-result schema
  - id: media-service
    resource: ../../../server/services/mediaProcessingService.js
    title: PostgreSQL-authoritative media processing lifecycle
  - id: media-ingress
    resource: ../../../server/services/whatsappIngressService.js
    title: Persist-first media asset/job preparation and post-commit enqueue
  - id: media-doc
    resource: ../../../docs/architecture/media-processing-foundation.md
    title: P5-T01C secure media processing foundation
  - id: adr-001
    resource: ../../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md
    title: Accepted PostgreSQL durable persistence direction
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted operational queue direction
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted durable inbox/outbox idempotency direction
  - id: adr-011
    resource: ../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md
    title: Accepted direct pg and migration direction
  - id: adr-012
    resource: ../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md
    title: Accepted WhatsApp unlinked-first identity policy
  - id: inbound-contract
    resource: ../../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted normalized inbound identity context contract
  - id: identity-threat-analysis
    resource: ../../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: waha-deployment
    resource: ../../../docs/delivery/waha-deployment.md
    title: P4-T03 WAHA deployment boundary and pending connector workflow
  - id: waha-compose
    resource: ../../../infra/compose/compose.waha.yml
    title: Local WAHA Compose foundation kept outside persistence
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
---

## Current status

P4-T02 implements the PostgreSQL messaging persistence foundation, P4-T05 implements authenticated
persist-first WAHA ingress, P4-T06A implements protected direct-recipient storage plus Outbox
delivery-safety prerequisites, P4-T06 implements the Outbox scanner/Worker path, and P4-T08 implements
conversation-processing batches and wake-ups. The tables and repository methods are available in the
PostgreSQL bundle; the JSON compatibility bundle fails closed for channel-neutral operations. P4-T03
provides only the local WAHA deployment foundation and P4-T04 provides adapter normalization. A
disabled-by-default Phase 4 acceptance observer now uses the existing conversation and Outbox boundaries to
let the first eligible direct sender claim one durable run using only internal UUIDs, then create one
deterministic response. The live run verified one acceptance Outbox action and one fixed WAHA reply; production
customer responses remain pending.
The dedicated Redis/BullMQ Dispatcher suite passes against a disposable local target, and the focused P4-T08
suite passes 9/9 with zero skips against disposable PostgreSQL and Redis targets. A hard Redis stop requires
a fresh queue runtime/service restart. Agent processing, customer linking, production registration, and
production Redis remain pending.

## Ownership and flow

PostgreSQL is authoritative for durable messaging records. Migration `0007_unlinked_messaging_identity.sql`
permits `channel_identities.customer_id` and `conversations.customer_id` to be null for an unlinked direct
contact. Existing linked rows remain protected by the customer foreign key and retained composite ownership
constraint; a direct identity foreign key proves conversation identity existence, and partial indexes support
unlinked lookup. The existing `messages` table remains the compatibility path for website Repair Chat while
supporting unlinked channel-neutral records.

Inbound events are deduplicated before processing. The ingress service persists the inbox event, resolves the
identity and active conversation, stores the message, and marks the event processed in one PostgreSQL
transaction. It creates no customer, Outbox record, booking, or automatic response. When P4-T08 is enabled,
ingress requests an opaque conversation wake-up only after the transaction commits; a Redis failure does not
roll back the accepted PostgreSQL work. Outbound content is persisted in `outbox_messages` before the P4-T06
dispatcher attempts delivery. The Outbox scanner enqueues only `{ outboxId }`; the conversation scanner
enqueues only `{ conversationId }`; Workers load authoritative data through repositories and do not run SQL
directly.

External channel IDs are normalized with Unicode NFKC and trimming, then hashed as a channel-prefixed
lowercase SHA-256 value. Raw IDs are neither indexed nor returned by general mappers. A valid direct
WhatsApp `externalChatId` is separately protected with a versioned AES-256-GCM envelope and bound to the
identity UUID as authenticated context. Group targets are never made sendable. The encryption key is
injected through runtime configuration and is not persisted; production rotation and erasure operations
remain pending.

The controlled Phase 4 acceptance observer has no product sender allow-list. While armed, the first eligible
direct WhatsApp identity claims `phase4_acceptance_runs` atomically; the claim stores only internal channel
identity and conversation UUIDs. It creates one canonical outbound message and one PostgreSQL-idempotent
Outbox row, then preserves the `ready_for_agent` batch result. It does not call WAHA directly, create a
customer, invoke an Agent, or introduce a second persistence path. The focused acceptance suite passed 19/19
with zero skips. The live run created one acceptance Outbox action and one fixed WAHA response. A safe
reconstructed duplicate replay created no additional message, batch, Outbox row, or reply; exact byte replay of
the original provider event remains unverified because raw webhook payloads are not retained.

## Safety and transactions

Mappers omit protected connector IDs, recipient ciphertext, payloads, and message text. Sanitized text and
bounded redacted failure codes are the only projected text values for the new channel-neutral repository
methods. The public identity projection exposes only a protected-target presence flag; ciphertext is
available only through an explicit delivery-scoped projection. New metadata rejects secret-shaped keys.
Explicit caller-owned transactions can compose identity, conversation, message, inbound-event, and outbox
writes; focused integration suites verify rollback and delivery-safety behavior.

Every new Outbox row requires one canonical outbound message with matching conversation, channel, and
recipient identity. Claims carry lease token/owner/expiry fields and explicit send phases. Expired claims
before provider submission return to eligibility; expired claims after submission become
`failed/outcome_unknown` and are excluded from automatic retry. Retention, archival, deletion, manual
reconciliation, Redis provisioning, production rollout, and alert thresholds remain open decisions.

## Multimodal persistence boundary

P5-T01B adds the strict in-memory `NormalizedTurn`/`TurnPart` contract and repository-safe normalizer
without changing this PostgreSQL schema. PostgreSQL remains authoritative for durable message and turn
membership; Redis is operational only. Original inbound content must remain distinct from transcripts, image
descriptions, and other generated outputs. P5-T01C adds migration 0012 for media assets, processing jobs, and
strict generated results. The ingress creates those records in the same transaction as a new canonical media
message, then enqueues only the internal job UUID after commit. Media failures preserve the original message
and do not create an Outbox row. P5-T01D turn assembly remains pending.

## Related boundaries

[ADR-001](../../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md) selects
PostgreSQL as the future durable production source of truth. [ADR-004](../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
keeps Redis operational and non-authoritative. [ADR-005](../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
and [ADR-006](../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md)
define future connector and escalation boundaries, but neither is implemented here.
[ADR-012](../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
defines the accepted unlinked-first WhatsApp identity policy. The additive migrations, protected target,
ingress persistence, P4-T06 dispatcher, and P4-T08 conversation-ordering boundary are implemented; explicit
website/staff linking, customer-sensitive authorization, retention, erasure, production Redis operations,
the future Agent consumer, and outbound ACK handling remain pending. See the focused
[delivery-safety design](../../../docs/architecture/outbox-delivery-safety.md),
[dispatcher design](../../../docs/architecture/outbox-dispatcher.md), and
[conversation-ordering design](../../../docs/architecture/conversation-ordering.md). The corrective
[acceptance design](../../../docs/architecture/phase4-messaging-acceptance.md) records its fail-closed
configuration and unverified live-provider boundary.
