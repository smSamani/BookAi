# P5-T01B — Multimodal Message Contracts

## Status

P5-T01B is implemented as a shared, strict, model-free contract and normalization boundary. It does not
download, inspect, transcribe, OCR, describe, classify, route, or reply to media. P5-T01C owns media
processing and P5-T01D owns presence-aware assembly of multiple messages. P5-T01D consumes this contract
only after PostgreSQL membership and deadline checks.

## Boundary

Authenticated connector data first crosses the existing adapter and inbox persistence boundary. The new
normalizer accepts only internal UUIDs, canonical timestamps, allow-listed channel values, and a strict
`TurnPart`; raw WAHA or other provider payloads are rejected as invalid input. Provider-shaped media
references on persisted records are safely represented as `unknown`. The future Agent consumes the
resulting `NormalizedTurn`, never the provider payload or a repository row with connector fields.

The persisted PostgreSQL message, conversation, and conversation-processing batch remain authoritative.
This task adds no route, worker, repository, table, or migration and does not alter Phase 4 ordering or the
P5-T01 foundation graph.

## Runtime contract

`shared/contracts/multimodal.js` exports:

- `normalizedTurnSchema` for the canonical turn.
- `normalizedTurnPartSchema` as a strict discriminated union for text, voice, image, document, audio,
  video, location, contact, sticker, reaction, system, and unknown parts, plus generated-result-only
  `voice_transcript` and `image_description` parts.
- `normalizedReplyReferenceSchema`, `normalizedMimeTypeSchema`, and bounded metadata validation.
- `normalizeInboundMessage` for one internal message to one turn.
- `normalizeInboundMessages` for independently normalized messages in caller-provided order.

`server/services/multimodalMessageNormalizer.js` provides the repository-safe bridge. It uses persisted
internal UUIDs only, maps unsupported or provider-shaped media references to `unknown`, and never copies
external message IDs, channel IDs, phone numbers, raw payloads, or provider metadata.

## Ordering and grouping

Each part carries a stable internal ID, `sequence`, `arrivalOrder`, `arrivedAt`, metadata, and an optional
internal reply reference. The schema rejects duplicates, backward order, and backward timestamps. The
normalizer does not sort or merge. Text, text, voice, image, and caption messages remain independent
turns; P5-T01D assembles them in PostgreSQL while preserving source message provenance and without adding
semantic grouping or business meaning.

## Media boundary

Voice contains only media metadata and no transcript. Images contain optional caption/dimensions and no OCR
or vision result. Documents contain a bounded display filename and no parsed contents. Unknown media is
represented safely without retaining a raw provider payload. Download, content processing, storage,
transcription, OCR, vision, retry, quarantine, deletion, and retention are implemented only by the separate
P5-T01C media-processing boundary; this contract remains independent of processing completion. See
[media-processing-foundation.md](media-processing-foundation.md).

## Security rules

Only opaque internal UUIDs may identify turns, conversations, batches, parts, media references, or replies.
No normalized field accepts phone numbers, WhatsApp identifiers, tokens, secrets, QR data, filesystem paths,
local paths, provider payloads, or database URLs. Metadata is scalar-only, key-allow-listed, size-bounded,
rejects prototype-pollution keys, and rejects secret/provider-shaped values. Strict object schemas reject
unknown properties. Customer-authored text is bounded content and is not an identity or authority field.

## Validation evidence

`server/tests/multimodal-message-contracts.test.js` covers all supported part types, independent consecutive
messages, reply references, UTC/MIME normalization, missing transcript/OCR fields, malformed IDs, invalid
MIME, empty text, duplicate IDs, invalid ordering, oversized metadata, prototype pollution, raw provider
objects, secret/provider metadata, and persisted-message sanitization. The existing Phase 4, LangGraph, and
Knowledge Gateway suites remain the regression boundary.

See the canonical contract [CONTRACT-008](contracts/CONTRACT-008-normalized-multimodal-turn.md).
