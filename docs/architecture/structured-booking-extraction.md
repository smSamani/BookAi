# P6-T02 Structured Booking Extraction

## Status

P6-T02 is implemented as a deterministic, disabled-by-default extraction boundary. It converts one
finalized `NormalizedTurn`, or its bounded projection, into strict candidate field values. It does not
apply candidates to a booking draft and it does not call a model, tool, Core API, database, queue, or
channel.

## Current implementation audit

The existing P5-T04 booking flow accepts a free-text device query, selected issue IDs, supported contact
fields (`customer_name`, `phone`, and optional `email`), a service mode, an optional postcode, and optional
requested date/window values. P6-T04 applies validated correction evidence to the persisted draft without
changing the P5-T04 parser or authority contracts.

P5-T01B and P5-T01C/P5-T01D provide the source boundary. A finalized turn can contain customer text,
captions, generated voice transcripts, generated image descriptions, and other media parts. This task
projects only bounded content from those contracts. It does not download or parse media.

## Pipeline boundary

```text
NormalizedTurn
    -> bounded extraction projection
    -> P6-T02 candidate result
    -> future validation/resolution and safe application
    -> P6-T01 required-field evaluation
```

The result is not authoritative state. It contains no booking completion, next-field, system-action,
device ID, issue ID, price, estimate, service-area decision, status, or tool argument.

## Contracts

`shared/contracts/structuredExtraction.js` defines strict Zod schemas for:

- `StructuredBookingExtractionInput`: opaque turn/conversation IDs, ordered bounded source parts,
  optional expected-field metadata, safe current-field presence metadata, language hint, and an explicit
  evaluation date.
- `StructuredBookingExtractionResult`: versioned candidates, bounded corrections, ambiguity/reason codes,
  an extraction fingerprint, and one provenance record per source part.

Unknown keys, malformed UUIDs, duplicate source IDs, invalid dates, oversized content, cycles, and
prototype-pollution keys are rejected. A normalized turn is validated before projection and is never
mutated.

## Evidence and trust

Evidence precedence is deterministic:

1. customer-authored text;
2. customer-authored caption;
3. usable generated voice transcript;
4. generated image observation.

Explicit evidence wins generated conflicts and the result records `GENERATED_CONFLICT_IGNORED`. Generated
transcripts remain `generated_transcript_candidate`; image descriptions remain
`generated_image_observation`. Extraction never creates `authoritative`, `verified`, or `tool_result`
values. Quarantined, failed, deleted, invalid, and unusable generated content is excluded.

## Field behavior

### Device

The deterministic parser recognizes bounded exact model forms such as `iPhone 15 Pro`, `Samsung S24`,
`Galaxy S23 Ultra`, and `Pixel 8`. Brand-only text such as `Samsung` or `my iPhone` is broad/ambiguous.
No catalog lookup, fuzzy resolution, internal ID, storage, colour, serial number, or image-only model
inference is performed.

### Issues

The parser preserves a small set of safe customer symptom labels and supports multiple independent
symptoms. It marks alternatives as ambiguous and treats image-derived damage as an observation only.
It does not diagnose, select issue IDs, infer price/warranty, or infer a repair action.

### Contact

Only explicit name, phone, and email candidates are extracted. Phone normalization removes formatting
without guessing a country code and rejects unrelated/reference-looking numbers. Existing shared email and
phone validators are used. Image descriptions cannot create contact candidates; generated transcripts are
tagged as generated evidence.

### Address

The result can contain a bounded candidate with `line1`, `line2`, `city`, `postcode`, and `country` fields
when supplied. It does not geocode, infer coordinates, validate coverage, or infer an address from channel
metadata. Full address remains candidate-only because the current P5-T04/Core API booking contract has no
authoritative full-address field. A postcode remains compatible with the existing P5 field.

### Schedule

The parser returns `requestedDate` and/or `requestedWindow` preferences using the explicit evaluation date
from the input. Relative dates and obvious weekday/month forms are deterministic; alternatives and vague
phrases remain ambiguous. No availability, reservation, business-hours promise, or appointment mutation is
performed. Existing schedule fields remain optional under P5-T04.

### Corrections

Explicit correction phrases produce bounded `replace`, `clear`, `add`, or `remove` evidence with a target
workflow field and a new candidate where supplied. Correction evidence is never applied, invalidated, or
recalculated here; P6-T04 validates this envelope and owns that behavior. Generated evidence cannot create
a correction.

## Multiple and fragmented turns

Each normalized source part remains ordered and provenance-linked. Multiple fields in one finalized turn can
produce independent candidates. Separate turns can be extracted independently and later composed by the
draft/persistence work in P6-T03; P6-T02 does not merge or persist turns.

## Provider boundary

No production model provider is approved in the repository. The implementation therefore uses deterministic
parsers and provides a strict `StructuredExtractionProvider`-shaped boundary with a deterministic fake and
an explicit disabled provider. No OpenAI, Anthropic, Gemini, vision, OCR, speech-to-text SDK, web access,
or live model call was added. Provider output must pass the shared result schema and cannot invoke tools or
mark authority.

## Prompt injection and security

Customer content is untrusted data. Injection-like content is quarantined from parsing and produces a safe
reason code. Strict result schemas prevent arbitrary fields, workflow directives, tool calls, internal IDs,
secrets, provider payloads, database URLs, WhatsApp identifiers, filesystem paths, and chain-of-thought.
Application logging is not part of this boundary; callers may record only safe metadata such as turn ID,
version, field names, counts, ambiguity, and duration, never extracted PII or raw content.

## Evaluation

`agent/tests/evaluation/structured-extraction-dataset.js` contains 90 synthetic cases covering device,
issues, contact, address/postcode, schedule, corrections, multi-field turns, ambiguous cases, adversarial
content, and generated multimodal evidence. `evaluateStructuredExtractionDataset` reports total cases,
exact structured match, field precision/recall, correction precision/recall, ambiguity handling, schema
compliance, unsupported-field escapes, authority escapes, and tool-invocation escapes. These are synthetic
deterministic fixture metrics, not claims about model quality.

## Deferred work

P6-T03 owns draft persistence/resume, and P6-T04 owns correction application and recalculation. Later
tasks own lifecycle, intent switching, language routing, provider selection, production graph registration,
customer responses, and channel delivery. No migration or dependency was required for P6-T02.
