# P8-T02 LangSmith Tracing

## Purpose and boundary

P8-T02 adds optional, metadata-only LangSmith observability correlated with the PostgreSQL-authoritative
`local-run-record-v1` created by P8-T01. It is disabled by default and is not a source of truth for
customer responses, Outbox state, booking state, escalation state, or local-run lifecycle.

The current production-owned response boundary is:

```text
approved response directive
  -> PostgreSQL message + Outbox + local run transaction
  -> commit
  -> bounded background trace export
```

Tracing is invoked only after the transaction commits. A trace failure, timeout, sampling decision, or
buffer drop cannot roll back the message, Outbox row, or local run and cannot create a second customer
response. The JSON runtime remains fail-closed for durable customer responses and does not create a
provider client or send traces.

## Architecture decision

The application uses an explicit provider-neutral tracing adapter. It does not enable LangChain/LangGraph
ambient callbacks, `traceable`, or `RunTree` globally. The server rejects truthy ambient enablement
variables before starting its application-owned boundary, and every compiled Agent graph is wrapped so
execution methods fail closed before the installed LangChain runtime can inspect or export graph state.
Project-only variables such as `LANGSMITH_PROJECT` and `LANGCHAIN_PROJECT` cannot enable this boundary or
select its project.

The adapter accepts only the strict `langsmith-trace-envelope-v2` contract and sends one stable root run
through the pinned LangSmith SDK (`langsmith@0.8.9`). The SDK is configured with empty inputs and outputs,
the application-owned `trace-redaction-policy-v1` metadata transform, fixed tags, omitted runtime metadata,
explicit endpoint/project, bounded timeout, and zero internal batch retries. No provider reachability check
is performed at startup.

## Trace contract and correlation

`shared/contracts/langsmithTrace.js` rejects unknown keys and bounds identifiers, names, codes, policy
codes, spans, nesting, and timing. The root has fixed name `ifixnow.customer_response`, run type `chain`,
route `customer_response`, channel `whatsapp`, and a server-owned environment. Its `traceId` is exactly
the local run UUID, so one traced customer response has one stable external root identity without adding a
trace column or migration. PostgreSQL `local_agent_runs` remains authoritative.

The root projection includes only opaque local-run correlation, fixed workflow/directive enums, status,
safe outcome/error codes, bounded policy codes, timestamps, duration, environment, and the persisted
P8-T04 behavior-version snapshot. The projection exposes only usage flags, bounded artifact identifiers,
the immutable release identity, and contract versions. Inputs and outputs are always `{}`. The provider
payload has fixed tags only; customer content cannot select a project, name, tag, span, or metadata key.

The contract supports bounded child spans with fixed kinds (`graph`, `node`, `tool`, `model`, and
`response`) and parent/timing validation. The current production customer-response path has no globally
registered Agent route or live graph/tool/model provider call, so P8-T02 exports no fabricated child spans.
P5-T01 graph, Tool Gateway, and model-provider tracing remain future explicit integrations.

## Configuration

Configuration is resolved by `server/config/langsmith.js`:

| Variable | Default / rule |
| --- | --- |
| `AGENT_LANGSMITH_TRACING_ENABLED` | `false`; the only enable switch |
| `LANGSMITH_API_KEY` | required only when enabled; non-enumerable and never logged |
| `LANGSMITH_ENDPOINT` | `https://api.smith.langchain.com`; HTTPS only |
| `LANGSMITH_PROJECT` | required when enabled; `default` is rejected |
| `LANGSMITH_WORKSPACE_ID` | optional bounded opaque value |
| `AGENT_LANGSMITH_TIMEOUT_MS` | `250..10000`, default `2000` |
| `AGENT_LANGSMITH_MAX_RETRIES` | `0..2`, default `1` |
| `AGENT_LANGSMITH_SAMPLE_RATE` | `0..1`, default `1`; deterministic by local run UUID |
| `AGENT_LANGSMITH_MAX_QUEUE_SIZE` | `1..256`, default `64` |
| `AGENT_LANGSMITH_SHUTDOWN_TIMEOUT_MS` | `250..10000`, default `2000` |

Production and staging project names must identify their environment. Environment resolution considers
`NODE_ENV`, `APP_ENV`, `ENVIRONMENT`, and `DEPLOYMENT_ENV`; production wins over staging/preview, which
wins over test. Test configuration may be enabled only with an injected fake client; without one it is
disabled and cannot contact LangSmith. Truthy `LANGSMITH_TRACING`, `LANGCHAIN_TRACING_V2`,
`LANGSMITH_TRACING_V2`, or `LANGCHAIN_TRACING` is a fixed safe configuration error. `LANGCHAIN_PROJECT`,
`LANGCHAIN_ENDPOINT`, and `LANGCHAIN_API_KEY` are not application tracing inputs.

## Export, retries, and shutdown

`server/services/langsmithTracing.js` provides the same `traceRun`, `flush`, `health`, and `close`
interface for disabled and LangSmith-backed adapters. It keeps only a bounded in-memory safe-envelope
queue with one exporter in flight. A full queue drops telemetry. The customer path does not await provider
delivery. The application loop owns retry classification and the pinned SDK's general and batch callers
are both configured with zero internal retries. `maxRetries=0/1/2` therefore means at most `1/2/3`
total provider attempts. Network/timeout failures are converted to bounded safe outcomes; 401/403 and
malformed results do not retry, while timeout, 429, and 5xx/network failures may retry at most the
configured count. The SDK timeout and application timeout are both bounded by the configured timeout;
the application result remains bounded even when a fake/provider promise never resolves.

The adapter lifecycle is `open -> closing -> closed`. In `closing`, new traces are rejected, already
queued entries continue through the single pump, and `close()` waits only for the configured deadline.
Entries remaining after the deadline are counted as dropped; an in-flight provider promise is never
allowed to block shutdown indefinitely. Repeated close calls are idempotent. Export is always asynchronous;
there is no background-mode switch because customer-path isolation is mandatory.

Shutdown returns without changing business state.
There is no Redis trace payload, trace Outbox, durable trace retry store, or claim of exactly-once remote
ingestion. Stable IDs make duplicate-resistant upsert behavior possible, but remote exactly-once delivery
is not guaranteed.

## P8-T03 privacy boundary

P8-T02 sends no customer messages, prompts, model outputs, tool arguments/results, booking details,
tracking references, names, phone numbers, email addresses, addresses, postcodes, channel IDs, provider
payloads, tokens, exception text, causes, stack traces, or private reasoning. Errors are fixed safe codes.
P8-T03 now adds the mandatory application-owned recursive redaction and final leak guard at the provider
handoff. It masks configured PII categories with trace-local placeholders, rejects unrestricted content,
fails closed on bounds/cycles/unsupported values, skips provider submission on policy failure, and never
changes the committed customer transaction. The implementation is documented in
[`pii-redaction.md`](pii-redaction.md).

P8-T04 now governs release, prompt, model, graph, response-template, response-flow, and language-policy
metadata. PostgreSQL local-run persistence is authoritative for the snapshot; replay returns the
original metadata even after deployment changes. Prompt text, template text, model output, and graph
state remain excluded. P8-T08 may observe existing safe tracing counters or supplied trace timing, but
LangSmith remains non-authoritative and currently supplies no normalized provider token usage or pricing.
Datasets, evaluators, CI gates, dashboards, and customer-facing behavior remain separate boundaries.

## Verification

`server/tests/langsmith-tracing.test.js` covers disabled/test isolation, strict contract rejection,
stable correlation, empty input/output payloads, allow-listed metadata and tags, deterministic sampling,
SDK/application retry ownership, exact total-attempt bounds, bounded shutdown drain/drop behavior,
idempotent close, and provider-free tests. `server/tests/trace-pii-redaction.test.js` captures complete
fake provider payloads, checks category masking and recursive bounds, and proves deterministic privacy
rejection does not call or retry the provider. `agent/tests/tracing-safety.test.js` invokes the real compiled
Studio graph in a child process with ambient tracing enabled and a network trap; the invocation is rejected
before any export call. The customer-response PostgreSQL integration test verifies exactly one trace
projection for the one newly committed response/local-run boundary; replays do not create another trace
request. No live LangSmith smoke test is required or run.

Official SDK behavior was reconciled against the [LangSmith custom instrumentation documentation](https://docs.langchain.com/langsmith/annotate-code),
the [LangGraph tracing documentation](https://docs.langchain.com/langsmith/trace-with-langgraph), and the
[LangSmith masking guidance](https://docs.langchain.com/langsmith/mask-inputs-outputs). The installed SDK's
low-level `RunTree` path is intentionally not used because it can send independently of normal tracing
controls.
