# P8-T01 Structured Local Run Logging

## Purpose

P8-T01 adds a small, PostgreSQL-authoritative record for the logical execution that produces a
customer response. It is local operational evidence for lifecycle, correlation, idempotency, and
bounded timing. It is not a trace store, LangGraph checkpoint, prompt store, model-output store, or
customer-content archive.

The current implementation records runs at the existing customer-response Outbox boundary in
`server/services/customerResponseOutboxService.js`. The Agent response graph supplies the same
server-owned response identifiers and provenance when a caller uses that boundary. The repository
does not yet have one globally registered production Agent route, so this task does not claim that
every future graph execution is already instrumented.

## Contract

`shared/contracts/localRun.js` defines `local-run-record-v1` and strict start, completion, failure,
and abort commands. A record contains only bounded operational fields:

- opaque internal UUIDs for conversation, source turn, batch, invocation, workflow, response, and
  Outbox correlation;
- fixed channel, route, workflow type, directive, status, outcome, and safe policy codes;
- UTC lifecycle timestamps and a bounded duration;
- a bounded node path and safe error category/code when a run fails;
- an immutable `agent-behavior-version-metadata-v1` snapshot for new runs, containing only safe
  release, graph, prompt, model, response-template, response-flow, and language-policy identifiers.

The allowed lifecycle is `running`, `completed`, `failed`, or `aborted`. Response runs use a stable
`local-run-v1:response:<responseId>` idempotency key. Response and Outbox linkage is a server-owned
pair; a response cannot be linked to a different conversation or message. Response-less runs must
use another opaque correlation identity and complete with `NO_RESPONSE`.

## Persistence and transaction boundary

Migration `0022_local_agent_runs.sql` adds `local_agent_runs` without changing earlier migrations.
Additive migration `0023_local_run_version_metadata.sql` adds nullable JSONB `version_metadata` and
enforces its schema-version shape. New runs require the complete strict metadata contract; historical
NULL values are projected as `legacy_unknown` and are never stamped with current release data. The
table enforces bounded status fields, lifecycle timing, response/Outbox pairing, foreign keys to
conversation and, when supplied, normalized-turn or processing-batch ownership, plus unique
response/request/Outbox indexes. Existing customer-response Outbox rows are reconciled using their
safe metadata identifiers only; message text is not copied.

The customer-response service creates the canonical message, Outbox row, local run, and immutable
version snapshot in the same PostgreSQL transaction. Replays return the existing Outbox result and do
not create a second run or rewrite its release/artifact provenance.
Finalization locks the row, derives duration from database-authoritative start and end timestamps,
and accepts only one compatible terminal result. A competing or contradictory terminal update is a
conflict. A generated-schema PostgreSQL harness verifies restart loading, concurrent starts,
terminal idempotency, response/Outbox linkage, rollback, and cross-conversation rejection.

JSON runtime mode exposes a disabled local-run service because this record requires PostgreSQL. It
does not add a second JSON store or a runtime fallback.

## Privacy boundary

The contract has no fields for customer text, phone numbers, email addresses, addresses, WhatsApp or
Telegram identifiers, provider payloads, provider message IDs, tokens, secrets, prompts, model
outputs, or stack traces. Strict objects reject those fields. Queue payloads are not used for local
run authority. Safe logs may reference only internal UUIDs, bounded codes, status, and timing.

## Relationship to later Phase 8 work

P8-T08 consumes the persisted `durationMs` only as authoritative local-run latency evidence. It does not
rewrite local-run records, persist budget telemetry, infer cost, or change the response/Outbox transaction.

P8-T04 adds the version metadata contract and the PostgreSQL snapshot needed to explain a run across
deployments. P8-T02 LangSmith tracing consumes the persisted snapshot through
`langsmith-trace-envelope-v2`; P8-T03 redaction remains the final provider boundary. This foundation
does not add evaluators, golden datasets, dashboards, CI release gates, or customer-facing behavior.
LangSmith remains telemetry and must not become the local record's source of truth.

## Validation

Focused coverage is in `server/tests/local-run.test.js` and
`server/tests/local-run-postgres.integration.test.js`. The existing customer-response PostgreSQL
test also asserts one local run for the one canonical response/Outbox result. The complete migration
chain is applied through `0023` in the isolated PostgreSQL harness. P8-T04 also verifies release-A/
release-B replay behavior, historical NULL projection, and metadata-only trace payloads. No live
LangSmith provider, Redis queue, Telegram, WAHA, or external observability service is required.
