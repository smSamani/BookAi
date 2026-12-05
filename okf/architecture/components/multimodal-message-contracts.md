---
type: Component
title: Multimodal Message Contracts
description: Strict channel-neutral NormalizedTurn and TurnPart contracts plus repository-safe inbound message normalization for P5-T01B.
resource: ../../../shared/contracts/multimodal.js
tags: [architecture, agent, messaging, contracts, multimodal, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T10:19:40Z
sources:
  - id: contract
    resource: ../../../docs/architecture/contracts/CONTRACT-008-normalized-multimodal-turn.md
    title: Accepted normalized multimodal turn contract
  - id: architecture-doc
    resource: ../../../docs/architecture/multimodal-message-contracts.md
    title: P5-T01B implementation boundary and validation evidence
  - id: runtime-contract
    resource: ../../../shared/contracts/multimodal.js
    title: Strict Zod turn, part, metadata, and normalization contracts
  - id: normalizer
    resource: ../../../server/services/multimodalMessageNormalizer.js
    title: Repository-safe persisted-message normalizer
  - id: tests
    resource: ../../../server/tests/multimodal-message-contracts.test.js
    title: P5-T01B contract and security tests
  - id: ordering
    resource: ../../../server/services/conversationProcessing.js
    title: PostgreSQL-authoritative Phase 4 conversation ordering boundary
  - id: agent-boundary
    resource: ../../../agent/src/integration/readyForAgentBatch.js
    title: Read-only ready_for_agent Agent boundary
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: P5-T01B multimodal message contract requirements
  - id: adr-agent
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted separate Agent runtime boundary
  - id: adr-waha
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted replaceable WhatsApp adapter boundary
  - id: adr-langgraph
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted explicit LangGraph boundary
  - id: turn-assembly
    resource: ../../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D presence-aware normalized-turn assembly
  - id: intent-classifier
    resource: intent-classifier.md
    title: P5-T03 bounded classifier projection consuming finalized turns
---

## Status

P5-T01B is implemented. The shared contract is strict, model-free, and channel-neutral. It creates no
database table and does not wire the production-disabled Agent graph to customer messages. P5-T01C media
processing is implemented as a separate disabled-by-default foundation. P5-T01D adds a separate
disabled-by-default assembler that consumes persisted messages and completed media results; it does not add
semantic Agent routing or customer replies.

## Ownership and boundary

`shared/contracts/multimodal.js` owns the canonical `NormalizedTurn`, `TurnPart`, reply-reference, MIME,
metadata, and normalization-input schemas. `server/services/multimodalMessageNormalizer.js` is the narrow
repository-safe bridge for persisted inbound messages. PostgreSQL message, conversation, and processing
batch records remain authoritative; this layer produces a validated in-memory projection only.

Raw WAHA payloads, connector IDs, phone numbers, provider metadata, secrets, and database values are not
accepted as normalized fields. The future Agent boundary receives `NormalizedTurn`, not raw provider data.

## Supported parts and ordering

The discriminated union supports `text`, `voice`, `image`, `document`, `audio`, `video`, `location`,
`contact`, `sticker`, `reaction`, `system`, and `unknown`. Media parts contain only bounded metadata and an
opaque internal media reference. Voice has no transcript, image has no OCR/vision field, and document has no
parsed content. Unknown provider/media types survive as a safe `unknown` part.

Every part carries an internal ID, sequence, arrival order, UTC arrival timestamp, metadata, and an optional
internal reply reference. Strict validation rejects duplicate IDs, backward order/timestamps, malformed IDs,
invalid MIME, empty text, oversized or secret/provider-shaped metadata, path-like filenames, prototype
pollution, and unknown properties. Normalization canonicalizes timestamps/MIME and sorts metadata keys; it
never sorts customer content.

## Message boundaries

One internal message maps to one normalized turn. A list of messages is mapped independently in caller order;
consecutive text, voice, image, or caption messages are not merged by this contract. P5-T01D assembles
ordered multi-part turns without losing original part IDs or arrival provenance.

## Validation evidence

`server/tests/multimodal-message-contracts.test.js` covers all supported types, reply references, ordering,
strict keys, metadata limits, prototype-pollution rejection, provider/secret exclusion, raw-provider input
rejection, and safe persisted-message mapping. No media provider, model, OCR, transcription, Tool Gateway,
Agent route, customer reply, or semantic business meaning is part of this component. P5-T01D adds only
validated generated-result part types for completed local/test media results.
