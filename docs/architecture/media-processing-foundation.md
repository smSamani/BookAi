# P5-T01C — Secure Media Processing Foundation

## Status

P5-T01C adds the bounded media-processing foundation. Implementation is present for PostgreSQL-authoritative
asset/job/result state, streamed validation, protected local development/test storage, deterministic fake
providers, queue execution, retry/dead-letter handling, quarantine, retention, and deletion. A production
object-storage provider, malware scanner, and approved transcription/image provider remain pending.

## Boundary

The authenticated WhatsApp ingress remains persist-first. It stores the canonical inbound message and, when
media processing is explicitly enabled, creates one `media_assets` row and one idempotent
`media_processing_jobs` row in the same PostgreSQL transaction. The webhook then enqueues only the internal
processing-job UUID after commit. It does not download media, call an AI provider, create an Outbox row, or
wait for processing.

The original `messages` row remains authoritative. P5-T01B `NormalizedTurn` and `TurnPart` contracts are
unchanged; this task supplies processing results that the separate P5-T01D turn-assembly boundary may
consume. P5-T01D does not change this media-processing authority.

## Asset, job, and result state

`media_assets` stores only bounded metadata: message UUID, canonical content type, declared/detected MIME,
size, optional duration/dimensions/pixel count, SHA-256 content hash, internal storage reference, processing
state, quarantine code, retention class, policy version, and timestamps. Media bytes and provider payloads do
not enter PostgreSQL or logs.

`media_processing_jobs` stores one stable idempotency key per asset/job type, PostgreSQL-owned attempt count,
bounded availability time, processing version, provider provenance, a small result summary, and sanitized
error code. `media_processing_results` stores a strict bounded result projection with provider/model,
processing version, language/confidence where applicable, and policy codes. Results never replace the
customer-authored message or caption.

The asset state is `pending -> downloading -> validating -> stored -> processing -> completed`, with
`failed`, `quarantined`, and `deleted` operational states. Jobs are `pending -> processing -> completed`,
`retry_scheduled`, `failed`, `dead_letter`, or `cancelled`. Database row claims serialize work; BullMQ carries
only `{ mediaProcessingJobId }` and uses `attempts: 1`.

## Provider-media boundary

The media source accepts an internal `messageId`/`assetId` and resolves the provider reference from the
authoritative message row. It never accepts an arbitrary URL, filesystem path, provider payload, or client
media reference. The WhatsApp adapter exposes a narrow `openMediaStream` boundary. The current pinned WAHA
client has no verified media-download endpoint, so it returns a sanitized provider-pending error rather than
guessing a path or creating an SSRF-capable fetcher.

When a source is available, the processor streams bytes through bounded temporary storage. It computes a
SHA-256 hash while streaming, enforces both a provider-open/download deadline and a hard byte limit, retains
only a bounded signature prefix, and deletes temporary/stored bytes on validation or processing failure.
Storage keys are generated from internal UUIDs, not filenames or provider identifiers; local storage is
private, development/test-only, and not a production persistence choice. Filename metadata is never used as
a path and path separators, control characters, and null bytes are rejected.

## Validation policy

The policy validates declared MIME, configured allow-lists, extension compatibility, actual byte count, and
conservative signatures for OGG/WAV/MP3, JPEG/PNG/WebP, and PDF. Processable content without a known
matching signature is quarantined; executable and archive signatures are blocked. Voice duration is bounded
when trusted metadata is available. Image width, height, and pixel count are bounded when dimensions are
available, and PNG/WebP dimensions must be safely readable. Unknown or unsupported content is preserved as a
safe asset record and quarantined for inspection; it is never interpreted as executable or parsed as a
document.

No OCR, speech-to-text vendor, vision model, archive/PDF/Office parser, malware scanner, or business
interpretation is included. The transcription and image-description interfaces validate bounded results and
the deterministic fake providers are test fixtures only. Production-like configuration rejects fake
providers and local storage; `none` is an explicit provider-pending state. A completed result can be
projected by P5-T01D as a separately linked generated turn part while the original customer-authored media
part remains present.

## Retry, quarantine, retention, and deletion

PostgreSQL owns retry timing and attempt exhaustion. Transient failures schedule a future database retry;
BullMQ does not independently repeat provider work. Permanent validation/provider failures are sanitized and
dead-lettered or quarantined. A stored result is checked before provider invocation so a duplicate job cannot
call a provider twice. Provider calls have a separate bounded deadline from the media download. Retention
selects expired assets through the repository, deletes protected bytes first, then marks the asset deleted. It
never deletes the canonical message and defers deletion while processing is active. Quarantine retention is
assigned separately from normal customer-media retention. The runtime exposes explicit retention/deletion
services; no unauthenticated cleanup endpoint is added.

## Security and privacy

No media text, bytes, phone number, WhatsApp ID, token, key, QR data, local path, database URL, or provider
payload is placed in queue data, result summaries, logs, or normalized contracts. Errors use bounded stable
codes. Results are safe operational descriptions only and cannot contain diagnosis, repair, parts, price,
warranty, timing, identity, or safety claims. LangSmith and future Agent orchestration are outside this
boundary; raw media is not an observability payload.

## Verification

Focused unit tests cover configuration, strict signatures, MIME/extension/size/duration policy, storage
permissions and temporary cleanup, provider result safety, and the opaque queue contract. Isolated
PostgreSQL tests cover migration application, idempotent asset/job creation, concurrent claims, successful
voice processing, PostgreSQL-owned retry/dead-letter, quarantine, retention/deletion, and preservation of
the canonical message with no Outbox side effect. Isolated Redis/BullMQ tests cover the real media queue,
stable job IDs, `attempts: 1`, worker delivery, namespace-scoped cleanup, and a sentinel outside the
generated namespace. No real WAHA media download or AI provider call is claimed.

## Deferred implementation

The following remain outside this task: production object storage and key-management topology, a verified
WAHA media-download implementation, malware scanning, exact production MIME/codec policy, approved
transcription and image providers, provider retention/cost policy, OCR/vision/document parsing, semantic
multimodal grouping, Agent routing, Tool Gateway, and customer-facing responses. P5-T01D owns bounded turn
assembly and media-readiness handoff; it does not make media processing production-ready.
