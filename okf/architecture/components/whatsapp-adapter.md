---
type: Component
title: WhatsApp Adapter
description: Replaceable WAHA WEBJS adapter, authenticated persist-first ingress, narrow media-download boundary, post-commit conversation wake-up, and the P4-T06 Outbox delivery handoff.
resource: ../../../server/integrations/whatsapp/index.js
tags: [architecture, integration, messaging, whatsapp, adapter]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-05T16:18:46Z
sources:
  - id: adapter-doc
    resource: ../../../docs/architecture/whatsapp-adapter.md
    title: P4-T04 WhatsApp adapter boundary and workflow limits
  - id: adapter-entry
    resource: ../../../server/integrations/whatsapp/index.js
    title: Channel-neutral adapter exports
  - id: adapter
    resource: ../../../server/integrations/whatsapp/adapter.js
    title: WAHA WEBJS normalization, send, acknowledgement, and health adapter
  - id: client
    resource: ../../../server/integrations/whatsapp/wahaClient.js
    title: Bounded native-fetch WAHA client
  - id: contracts
    resource: ../../../server/integrations/whatsapp/contracts.js
    title: Zod-validated channel-neutral adapter contracts
  - id: errors
    resource: ../../../server/integrations/whatsapp/errors.js
    title: Sanitized stable adapter errors
  - id: config
    resource: ../../../server/config/whatsapp.js
    title: Fail-closed WAHA adapter configuration
  - id: adapter-tests
    resource: ../../../server/tests/whatsapp-adapter.test.js
    title: Synthetic WhatsApp adapter behavior tests
  - id: ingress-service
    resource: ../../../server/services/whatsappIngressService.js
    title: Authenticated raw-body HMAC and PostgreSQL ingress service
  - id: ingress-route
    resource: ../../../server/app.js
    title: Private WhatsApp webhook route and bounded request handling
  - id: ingress-tests
    resource: ../../../server/tests/whatsapp-ingress.test.js
    title: Synthetic HMAC and PostgreSQL ingress integration tests
  - id: recipient-protector
    resource: ../../../server/security/recipientTargetProtector.js
    title: Authenticated protected direct-recipient target service
  - id: recipient-target-config
    resource: ../../../server/config/recipientTarget.js
    title: Messaging identity encryption runtime configuration
  - id: delivery-safety-doc
    resource: ../../../docs/architecture/outbox-delivery-safety.md
    title: Protected recipient and Outbox delivery-safety boundary
  - id: dispatcher-doc
    resource: ../../../docs/architecture/outbox-dispatcher.md
    title: P4-T06 Outbox dispatcher architecture and verification boundary
  - id: dispatcher-service
    resource: ../../../server/services/outboundDeliveryService.js
    title: PostgreSQL-authoritative outbound delivery service
  - id: dispatcher-tests
    resource: ../../../server/tests/outbox-dispatcher-postgres.test.js
    title: Isolated PostgreSQL dispatcher verification
  - id: conversation-ordering-doc
    resource: ../../../docs/architecture/conversation-ordering.md
    title: P4-T08 post-commit conversation wake-up boundary
  - id: conversation-ordering-tests
    resource: ../../../server/tests/conversation-ordering.test.js
    title: Conversation-ordering integration verification
  - id: acceptance-doc
    resource: ../../../docs/architecture/phase4-messaging-acceptance.md
    title: Phase 4 corrective messaging-acceptance boundary and live-gate status
  - id: acceptance-config
    resource: ../../../server/config/phase4Acceptance.js
    title: Fail-closed Phase 4 acceptance configuration
  - id: acceptance-service
    resource: ../../../server/services/phase4Acceptance.js
    title: Deterministic acceptance response processor behind the Outbox boundary
  - id: acceptance-tests
    resource: ../../../server/tests/phase4-acceptance.test.js
    title: Synthetic PostgreSQL and Redis acceptance-boundary verification
  - id: media-source
    resource: ../../../server/media/source/inboundMediaSource.js
    title: Trusted internal provider-media source boundary
  - id: media-client-boundary
    resource: ../../../server/integrations/whatsapp/wahaClient.js
    title: WAHA media download provider-pending boundary
  - id: media-doc
    resource: ../../../docs/architecture/media-processing-foundation.md
    title: P5-T01C media download and validation boundary
  - id: inbound-contract
    resource: ../../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted normalized inbound message contract
  - id: outbound-contract
    resource: ../../../docs/architecture/contracts/CONTRACT-002-normalized-outbound-message.md
    title: Accepted normalized outbound message and outbox contract
  - id: adr-005
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted replaceable WAHA pilot direction
  - id: adr-012
    resource: ../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md
    title: Accepted WhatsApp unlinked-first identity policy
  - id: identity-threat-analysis
    resource: ../../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: waha-deployment
    resource: ../../../docs/delivery/waha-deployment.md
    title: P4-T03 pinned WAHA deployment boundary
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
---

## Current status

P4-T04 implements the narrow adapter boundary for the selected WAHA Core WEBJS connector. The adapter
supports text sends, exact `message` normalization, `session.status` normalization, WEBJS
`message.ack` normalization, and read-only `/health` and session-detail reads. Runtime configuration is
disabled by default and validates injected credentials and bounded transport settings.

This does not mean real WhatsApp messaging is operational in the application. P4-T05 now provides the
private webhook route, raw-body HMAC verification, supported-event deduplication, direct
identity/conversation resolution, and PostgreSQL message persistence. P4-T06A additionally protects each
valid direct chat target and P4-T06 adds the disabled-by-default Outbox dispatch path. A disabled-by-default
Phase 4 acceptance observer can create one deterministic Outbox response for one live eligible direct
identity while preserving the existing Adapter boundary. The acceptance run now uses a PostgreSQL-first
eligible-sender claim rather than a product sender allow-list; the claim stores only internal UUIDs. The
dedicated
Redis/BullMQ Dispatcher suite passes against a disposable local target, including real queue processing,
competing Workers, retry/exhaustion, stale recovery, cleanup isolation, and stop/start recovery; a hard
stop requires a fresh queue runtime and dispatcher restart. Live verification produced one fixed WAHA reply,
and WAHA container/session restart did not duplicate it. Agent integration, customer linking, production
operations, and general customer messaging remain pending.

## Ownership and boundary

The adapter is the only project module allowed to understand WAHA HTTP paths, payload fields, WEBJS engine
details, and provider ACK numbers. Its result uses the accepted channel-neutral naming `externalUserId`
for an untrusted external sender identity. It never creates a customer ID, conversation ID, internal
message/event ID, booking reference, or LangGraph thread ID. Later ingress assigns those fields after
authentication and persistence. [ADR-012](../../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
defines that a direct first contact may remain unlinked, while customer linkage requires a separate Core
API verification operation; this is an accepted direction, not an implementation claim. The normalized
`externalUserId` remains a deterministic lookup input; the direct `externalChatId` is separately protected
for future delivery, and group `@g.us` targets are never made sendable.

The client uses native `fetch` with header-only `X-Api-Key`, bounded response reads, explicit abort
timeouts, redirect rejection, and no automatic write retry. Stable adapter errors do not include provider
bodies, credentials, raw payloads, QR/passkey data, or unbounded IDs.

## Supported behavior

- Text is the only fully supported inbound content type and the only send operation.
- Direct/group and self-sent messages remain distinguishable.
- Reply references and provider timestamps are preserved as untrusted external metadata.
- Voice, image, document, location, video, audio, contact, sticker, and unknown content are recognized or
  represented as unsupported. P5-T01C may create PostgreSQL-authoritative media asset/job records after
  persistence, but the adapter exposes only a trusted internal `openMediaStream` boundary; the current
  WAHA client has no verified download endpoint and therefore remains provider-pending. No media download,
  transcription, or file processing occurs in webhook handling.
- `WORKING` is operational; QR/passkey states require action; unknown session states remain `unknown`.
- ACK values map to accepted, sent, failed, read, played, or unknown without inventing delivery.
- Service health and session readiness are separate projections.

P5-T01B now defines the strict channel-neutral NormalizedTurn/TurnPart contract used after this adapter and
the persistence boundary. P5-T01C owns bounded media validation/storage and provider-pending processing; it
does not assemble turns, OCR, parse documents, or generate replies. P5-T01D will later
assemble multiple ordered messages; presence hints, if later supported by a pinned WAHA WEBJS version, must
stop at this adapter boundary.

## Testing and follow-up

`server/tests/whatsapp-adapter.test.js` uses fictional transport responses and verifies configuration,
transport security, timeout/no-retry behavior, normalization, content policy, status/ACK mapping, health
errors, safe read retry, and absence of raw payload output. `server/tests/whatsapp-ingress.test.js` verifies
synthetic HMAC authentication, event/message deduplication, unlinked direct persistence, controlled group
and session-status handling, body limits, and concurrent first-contact behavior against isolated PostgreSQL.
The P4-T03 Compose service is permitted for read-only health/session integration and a separately controlled
Phase 4 acceptance run. The live run verified service health, `WORKING`/`CONNECTED` session recovery after
container restart and explicit stop/start, one real acceptance reply through the Outbox boundary, and no
automatic resend. The original provider envelope is not retained, so exact byte replay of that event remains
unverified; the focused ingress suite covers exact replay semantics with synthetic payloads.

P4-T05 implements HMAC-verified webhook ingress, deduplication, and persist-first storage. Its transaction
does not create outbox records; when P4-T08 is explicitly enabled, a best-effort opaque conversation wake-up
is requested only after the transaction commits. P4-T06A adds protected recipient persistence and
lease/send-phase repository primitives; P4-T06 adds durable Outbox dispatch and delivery-state execution.
The dispatcher sends only canonical text after `submission_started` is durable, and it quarantines uncertain
Provider outcomes rather than replaying them. Group messages remain outside the initial customer workflow.
Connector replacement must preserve this interface rather than leak WAHA fields into business or Agent code.
