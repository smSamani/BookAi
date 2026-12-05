# P8-T03 Trace PII Redaction

## Responsibility

P8-T03 provides the application-owned privacy boundary for telemetry that is about to leave the
service. The policy is `trace-redaction-policy-v1`, implemented by
`server/security/tracePiiRedaction.js`, and is mandatory for every enabled LangSmith adapter.
It does not authorize tracing customer content, prompts, model output, tool data, graph state, or
private reasoning.

The current safe path is:

```text
strict local trace envelope
  -> allow-listed provider projection
  -> bounded application redaction
  -> recursive outbound leak guard
  -> LangSmith client
```

## Supported categories

Structural fields are safer than free-text inference. The policy masks phone numbers, email addresses,
tracking/booking references, addresses, postcodes, customer-name fields, payment data, and credentials.
It recognizes common formatted UK and Turkish phone values, ordinary email syntax, the authoritative
`ATA-YYYYMMDD-XXXXXX` reference contract, UK postcodes, Luhn-valid card numbers, bearer/API-key text,
database credentials, and private-key material.

Address and customer-name detection is intentionally strongest for known field names. Arbitrary
international addresses and names in unrestricted prose cannot be classified perfectly; unrestricted
message, prompt, question, answer, graph, model, tool, and raw-content fields are rejected instead of
being exported after masking.

## Placeholders and limits

Repeated normalized values receive the same trace-local placeholder, such as `[PHONE_1]` or
`[EMAIL_1]`. Different values receive different ordinals within that trace. The map is in-memory,
per-call, never logged, never persisted, and never sent to LangSmith. Payment data uses
`[PAYMENT_DATA]` and secrets use `[SECRET]`; source fragments and hashes are not exposed.

The static policy bounds traversal to depth 8, 512 visited nodes, 128 entries per container, 8,192
characters per string, and a 64 KiB sanitized JSON payload. Cycles, prototype-pollution keys,
unsupported values, invalid numbers, oversized input, and oversized output fail closed. Sanitization
always returns a new value and never mutates the source object.

## Final leak guard

`server/services/langsmithTracing.js` applies the policy immediately before `batchIngestRuns` or
`createRun`. It recursively checks the complete outbound payload after sanitization. A failed policy
returns the safe `TRACE_REDACTION_FAILED` outcome, emits only a bounded reason code, skips the provider
call, does not retry, and leaves the committed customer response, local run, and Outbox state intact.
The queue continues processing later telemetry. The LangSmith SDK metadata transform applies the same
policy as defense in depth.

Inputs and outputs remain `{}`. The default provider projection contains only opaque local-run
correlation, fixed enums/codes, timestamps, bounded policy codes, fixed tags, and the P8-T04
allow-listed behavior-version metadata. That metadata contains safe identifiers and explicit usage
semantics, never prompt/template text or model output. PostgreSQL remains the authority; LangSmith is
telemetry only.

## Failure isolation and extension rules

Redaction failure is a telemetry failure, not a customer-transaction failure. No redaction state or
PII map needs persistence. The existing asynchronous retry, bounded timeout, queue, shutdown, ambient
tracing guard, and local-run correlation behavior remain unchanged. No live LangSmith call is required
for tests.

Future telemetry fields must first be added to an allow-listed projection, classified as safe or
structurally sensitive, and covered by recursive leak tests. Environment-controlled regular
expressions, global cross-trace hashes, raw customer content, and provider-side-only masking are not
allowed. P8-T04 version metadata is the approved safe provenance extension. P8-T06 evaluators, P8-T07
monitoring, and P8-T08 budget observations use separate safe boundaries; P8-T09 release gates and
dashboards remain later Phase 8 work.

## Verification

`server/tests/trace-pii-redaction.test.js` covers category masking, false positives, nested values,
error-like values, repeated-value determinism, concurrent-context isolation, cycles, bounds, malformed
inputs, prototype-pollution keys, card validation, adversarial strings, fake-provider payload capture,
privacy rejection, no-provider/no-retry behavior, and queue continuation. Existing LangSmith ambient
graph, retry, shutdown, PostgreSQL local-run, Agent, and aggregate regressions remain required.
