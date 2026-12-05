# CONTRACT-008: Normalized Multimodal Turn

- Status: Accepted contract
- Implementation: Implemented — shared Zod validation and pure normalization; media processing and turn assembly remain pending
- Date: 2026-08-05
- Version: 1
- Owners: Shared contracts / messaging normalization boundary
- Consumers: Future Agent runtime, Tool Gateway boundary, media pipeline, AI Operations
- Related ADRs:
  - [ADR-002: Core API source of truth](../decisions/ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent runtime boundary](../decisions/ADR-003-agent-runtime-boundary.md)
  - [ADR-005: WAHA WhatsApp adapter pilot](../decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-03, R-04, R-08, R-09, R-11, R-12, R-15, R-18, R-19, R-23, R-24, R-26
- Runtime implementation task: P5-T01B — Multimodal message contracts

## Purpose

Define the post-ingress, channel-neutral representation that a future Agent or processing service may
consume. One accepted internal message becomes one `NormalizedTurn` with one or more ordered `TurnPart`
records. P5-T01B does not assemble consecutive messages into a semantic turn; P5-T01D owns that later
workflow.

The existing [CONTRACT-001](CONTRACT-001-normalized-inbound-message.md) remains the authenticated ingress
contract that can carry connector provenance before persistence. This contract begins after provider data
has crossed the adapter and persistence boundary.

## Canonical shape

```ts
interface NormalizedTurn {
  id: string;                 // opaque internal UUID
  conversationId: string;     // opaque internal UUID
  processingBatchId: string;  // opaque internal UUID
  parts: TurnPart[];
  createdAt: string;          // UTC ISO timestamp
  replyReference: ReplyReference | null;
  languageHint: string | null;
  channel: "whatsapp" | "telegram" | "web";
  metadata: Record<string, string | number | boolean | null>;
}

interface TurnPartBase {
  id: string;                 // opaque internal UUID
  type: PartType;
  sequence: number;
  arrivalOrder: number;
  arrivedAt: string;          // UTC ISO timestamp
  replyReference: ReplyReference | null;
  metadata: Record<string, string | number | boolean | null>;
}

interface ReplyReference {
  messageId: string;          // trusted internal UUID
  turnId?: string;            // trusted internal UUID
  partId?: string;             // trusted internal UUID
}
```

Every object is strict. IDs are UUID-shaped internal references, timestamps use timezone-aware ISO input
and are emitted in UTC, and metadata is scalar-only, key-allow-listed, bounded, and JSON-safe.

## Supported part types

| Type | Canonical fields | Deliberately absent |
| --- | --- | --- |
| `text` | `text` | Media and generated meaning |
| `voice` | `mediaReference`, `mimeType`, `size`, `duration` | Transcript |
| `image` | `mediaReference`, `mimeType`, `size`, optional dimensions and `caption` | OCR or vision output |
| `document` | `mediaReference`, `mimeType`, `size`, `filename`, optional `caption` | Parsed document content |
| `audio` | `mediaReference`, `mimeType`, `size`, `duration` | Transcript |
| `video` | `mediaReference`, `mimeType`, `size`, `duration`, optional `caption` | Vision output |
| `location` | bounded latitude and longitude | Address, provider place IDs |
| `contact` | bounded display name | Phone number and channel identity |
| `sticker` | `mediaReference`, `mimeType`, `size`, optional emoji | Provider sticker payload |
| `reaction` | bounded emoji | Provider message IDs |
| `system` | bounded machine `code` | Provider payload |
| `unknown` | optional opaque media reference, MIME, and size | Raw unknown payload |

Media references are opaque internal UUIDs only. A missing or non-internal media reference is represented
as `unknown` by the persisted-message adapter rather than copied into the Agent contract.

## Ordering and message boundaries

The array order is authoritative. `sequence`, `arrivalOrder`, and `arrivedAt` must move forward; duplicate
part IDs, duplicate orders, backward timestamps, and reordered input are rejected. The normalizer never
sorts customer content. `normalizeInboundMessages` maps each input independently and returns the same
caller order, without merging text, voice, image, or caption messages. A later assembler may create a
multi-part turn while retaining every original part and its provenance.

## Reply references

Reply relationships contain only trusted internal message, turn, and part UUIDs. External WhatsApp IDs,
provider update IDs, JIDs, and arbitrary client references are not accepted by this contract. Correlation to
an internal record must happen before normalization.

## Security boundary

The contract has no fields for phone numbers, WhatsApp identifiers, tokens, secrets, QR data, filesystem
paths, local filenames, provider payloads, or database URLs. Document `filename` is a bounded display name,
not a path. Customer-authored text and captions remain bounded content; they are never interpreted as
identity, provider metadata, or business authority. Secret-like and provider-shaped metadata is rejected.

Raw WAHA payloads are not valid normalizer input. Connector-specific data stops at [CONTRACT-001](CONTRACT-001-normalized-inbound-message.md)
and the adapter boundary. The future Agent receives only `NormalizedTurn` and never raw connector data.

## Validation and compatibility

`shared/contracts/multimodal.js` provides strict Zod schemas for the turn, parts, reply references, MIME
types, metadata, and normalization input. The schema rejects malformed UUIDs, empty text, invalid MIME
values, oversized metadata, unknown properties, prototype-pollution keys, duplicate parts, invalid order,
secret-like metadata, provider identifiers, and unsafe paths. Schema version 1 is additive-compatible only;
changing field meaning, relaxing strictness, or changing ordering semantics requires a new contract version.

## Persistence and implementation boundary

P5-T01B does not add a database table or migration. Existing PostgreSQL message, conversation, and
`ready_for_agent` batch records remain authoritative; the normalizer produces a repository-safe in-memory
projection. Media storage/processing, transcription, OCR, vision, retry/quarantine/retention, and durable
turn assembly are P5-T01C/P5-T01D work and must not be inferred from this contract.

## Evidence

- [Shared runtime contract](../../../shared/contracts/multimodal.js)
- [Persisted-message normalizer](../../../server/services/multimodalMessageNormalizer.js)
- [Focused contract tests](../../../server/tests/multimodal-message-contracts.test.js)
- [P4-T08 conversation ordering](../conversation-ordering.md)
- [P5-T01 LangGraph foundation](../langgraph-foundation.md)
