# P5-T03 Intent Classifier

## Status

The bounded intent-classifier foundation is implemented and accepted for the standalone Agent boundary.
The classifier is disabled by default in runtime configuration. Booking, status, repair guidance, human-help
classification, customer replies, and production graph routing remain separate boundaries; P7-T02 consumes
the classifier's trusted reason metadata for unknown-answer escalation decisions.

## Contract

`shared/contracts/intentClassification.js` defines the only approved intent taxonomy:

- `booking` — the customer appears to want to start or arrange a repair service.
- `status` — the customer asks for progress, tracking, or the state of an existing repair or booking.
- `repair_guidance` — the customer asks for bounded troubleshooting or an explanation of a repair symptom.
- `human_help` — the customer explicitly asks for staff or presents a case requiring human review.
- `unknown` — the content is empty, unrelated, unsupported, ambiguous, adversarial, or below the confidence
  threshold.

The result is a strict object containing `intent`, bounded `confidence`, `source`,
`requiresClarification`, allow-listed `reasonCodes`, `classifierVersion`, optional safe provider/model
identifiers, and `policyVersion`. Unknown keys, unapproved intents, free-form reasoning, tool arguments,
booking data, status data, and customer-facing prose are rejected.

## Input projection

`agent/src/classification/projection.js` accepts a validated finalized `NormalizedTurn` and creates a
bounded `IntentClassifierInput`. Part order is preserved. Text and customer-authored captions are retained;
voice transcripts and image descriptions are retained only as generated, untrusted content. Document input
is represented by a generic attachment marker and is not parsed. Raw media references, filenames, provider
payloads, channel identities, phone numbers, URLs, e-mail addresses, address-like values, booking-like
references, secrets, and filesystem/database values are excluded or redacted. Quarantined, deleted, failed,
or explicitly unusable generated results are ignored. The original turn is never mutated.

The projection is bounded by `INTENT_CLASSIFIER_MAX_INPUT_CHARS` and `INTENT_CLASSIFIER_MAX_PARTS`, and
normalizes Unicode, control characters, and whitespace deterministically. Only opaque internal UUIDs are
used as source provenance.

## Classification policy

The deterministic rule layer applies this precedence:

1. explicit human request, safety-sensitive request, or a security boundary;
2. explicit repair-status request;
3. explicit booking, appointment, pickup, drop-off, or repair-estimate request;
4. explicit repair-guidance question;
5. model boundary when explicitly enabled and configured;
6. `unknown`.

Rules remain intentionally narrow and deterministic. P6-T07 adds bounded Turkish phrases and allows the
resolved exact `en`/`tr` conversation locale to reach the classifier projection as a hint; it is not an
authorization, business, or intent authority. Unsupported hints still return `unknown` unless a future
approved provider boundary is enabled. No translation, diagnosis, slot extraction, knowledge retrieval, or
business lookup occurs here.

Confidence below `INTENT_CLASSIFIER_CONFIDENCE_THRESHOLD` and provider candidates within
`INTENT_CLASSIFIER_AMBIGUITY_MARGIN` both return a valid `unknown` fallback. Low confidence and ambiguity
are not business-route failures. A missing, unavailable, timed-out, aborted, or invalid provider also
returns `unknown` with a safe reason code.

The rule layer preserves the five-intent taxonomy while emitting bounded evidence for downstream policy:
`EXPLICIT_HUMAN_REQUEST`, `CUSTOMER_FRUSTRATION`, `SAFETY_CONCERN`, `SECURITY_BOUNDARY`,
`UNSUPPORTED_QUESTION`, `INSUFFICIENT_SIGNAL`, and `MALFORMED_INPUT`. P7-T02 treats only trusted explicit
unsupported evidence as escalation-eligible; ambiguity, noise, frustration-only, prompt injection, and
security-boundary evidence remain clarification or safe-denial outcomes.

## Provider boundary

`agent/src/classification/provider.js` defines a provider-agnostic `classify(input, options)` boundary with
strict input/output validation, bounded timeout/abort behavior, provenance fields, and no tool, web, file,
or customer-response capability. `createDeterministicFakeIntentProvider` is available for offline tests.
There is no approved production model adapter and no live model call in this task. `modelEnabled` therefore
fails closed when no provider is injected. No new provider SDK or dependency was added.

The versioned classifier policy treats all customer text, captions, transcripts, and image descriptions as
untrusted data. Instructions embedded in those values cannot change the enum, source, thresholds, versions,
policy, or tool permissions. Strict schemas and code-level allow-lists enforce this independently of any
future prompt wording.

## Multimodal and privacy boundary

An image alone, unknown media, a document marker, or a reply reference cannot select an intent. Captions and
safe generated descriptions may contribute ordered text; generated content is marked and never treated as
authoritative diagnosis. A failed or quarantined generated result contributes nothing. The classifier does
not download, store, transcribe, OCR, parse, or reprocess media.

Classifier audit metadata may contain only an internal turn ID, version identifiers, source, selected intent,
confidence bucket, allow-listed reason codes, safe provider/model identifiers, duration, timeout state, and
safe error code. Customer text, transcripts, descriptions, phone numbers, WhatsApp IDs, addresses, tokens,
URLs, raw provider requests/responses, and private reasoning are not logged or persisted.

## Persistence and idempotency

P5-T03 chooses a return-only foundation. No migration, repository, database write, Redis job, Outbox row,
checkpoint, or Core API call is required. A versioned SHA-256 classification key can be derived from the
bounded projection and classifier/policy/provider versions without embedding customer content or PII. Future
durable routing may persist immutable results and reclassification provenance, but that is a later decision.

## Evaluation

`agent/tests/evaluation/intent-dataset.js` contains 100 synthetic examples: 20 booking, 20 status,
20 repair guidance, 15 human help, and 25 unknown/ambiguous/adversarial cases. The evaluation reports total,
accuracy, per-class precision/recall/F1, confusion matrix, unknown fallback rate, low-confidence rate,
ambiguous-case handling, injection pass rate, and unsafe route escapes. The current deterministic suite
produces 100% accuracy, complete per-class recall, 100% injection schema compliance, and zero unsafe route
escapes. These are curated offline metrics, not production accuracy or model calibration.

## Boundaries remaining pending

The classifier is not registered in the P5-T01 LangGraph graph, does not invoke the P5-T02 Tool Gateway,
does not create bookings or status lookups, does not retrieve knowledge, does not generate customer replies,
and does not enable customer-facing AI. P5-T04 — Booking Conversation Flow is the next task.
