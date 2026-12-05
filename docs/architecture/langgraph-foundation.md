# P5-T01 LangGraph Foundation

## Purpose and scope

P5-T01 establishes the smallest deterministic LangGraph foundation for iFixNow. It is an independently
testable graph library under `agent/`; it is not wired into the Core API, WhatsApp ingress, Telegram, the
Outbox, customer responses, or normal application startup.

The foundation deliberately contains no model provider, prompt, Tool Gateway, intent classifier, knowledge
source, media pipeline, presence handling, booking write, or customer-facing output. The accepted direction
for the eventual customer workflow remains [ADR-007](decisions/ADR-007-explicit-langgraph-stategraph.md),
and the runtime boundary remains [ADR-003](decisions/ADR-003-agent-runtime-boundary.md).

## Repository structure

The root package owns the pinned LangGraph dependencies and test/setup scripts. The Agent module is:

```text
agent/
  src/
    config/
    checkpoint/
    graph/
      nodes/
    integration/
  scripts/
  tests/
langgraph.json
```

No future-task placeholder directories are created. Knowledge, multimodal contracts, media, presence,
tools, and intent classification remain outside this task.

## Graph and state

The exported graph is named `ifixnow_foundation` and has graph version
`ifixnow-customer-agent-foundation-v1`. Its only transitions are:

```text
START
  -> validate_invocation
  -> load_safe_batch_projection
  -> record_foundation_result
  -> END
```

`FoundationStateSchema` validates a strict state containing only the graph version, internal UUIDs,
server-derived `conv_<conversation UUID>` thread ID, ordered inbound message UUIDs, bounded status,
safe batch timestamps/count, policy codes, and sanitized error codes. It has no phone number, raw channel
identity, caller thread ID, arbitrary namespace, media, message text, booking fields, tool results,
customer reply, secret, or private reasoning. Nodes return owned updates and do not mutate input state.

`invokeFoundationGraph({ conversationId, processingBatchId })` derives the thread configuration internally.
Callers cannot supply a thread ID or checkpoint namespace. Malformed, path-like, wildcard, prototype-like,
or external identity values are rejected before they reach LangGraph or PostgreSQL.

## `ready_for_agent` boundary

`createReadyForAgentBatchAdapter` is a narrow read-only adapter over the existing PostgreSQL conversation and
conversation-processing repositories. It verifies conversation existence, batch ownership, exact
`ready_for_agent` status, membership completeness, UUID shape, and Phase 4 message ordering. It returns
only opaque message IDs and safe count/timestamp metadata. It does not change the batch, create a queue
job, invoke production Agent processing, write a booking, create an Outbox record, or send a channel
message. Phase 4 workers continue to produce `ready_for_agent` batches as before.

## PostgreSQL checkpoints

The PostgreSQL checkpointer is operational graph state only. Application PostgreSQL remains authoritative
for conversations, messages, batches, bookings, prices, tickets, and Outbox records. The checkpointer uses
the explicitly supplied `LANGGRAPH_CHECKPOINT_DATABASE_URL`; it never falls back to `DATABASE_URL` and is
never opened on import.

The default dedicated checkpointer schema is `langgraph_checkpoint`. Tests may use a generated safe suffix
inside the isolated `TEST_DATABASE_URL`. The package setup routine creates/updates only the checkpointer
schema and is available through the explicit command:

Set `LANGGRAPH_CHECKPOINT_DATABASE_URL` to an isolated test URL and
`LANGGRAPH_CHECKPOINT_SETUP_ENABLED=true` in the invoking environment, then run:

```bash
npm run agent:checkpoint:setup
```

The setup command is not called by normal server startup, graph invocation, or module import. The saver
uses the fixed application namespace `ifixnow.foundation.v1`; a small wrapper compensates for LangGraph's
root-graph normalization of non-empty `checkpoint_ns` while keeping the namespace application-controlled.
Connection ownership is explicit: an owned pool is closed by the setup path, while an injected shared pool
is never closed by the graph.

Checkpoint retention, cleanup, production migration ownership, deployment topology, and future Agent
runtime configuration remain undecided operational work.

## Local Studio

`langgraph.json` points the local graph export at `agent/src/studio.js:foundationGraph`. The export uses a
synthetic in-memory `ready_for_agent` boundary, so it cannot read live customer data or reach PostgreSQL,
WhatsApp, Telegram, Redis, or the Outbox. Programmatic JSON/export loading and synthetic graph invocation
are covered by tests. The visual Studio UI was not opened as part of this task; it is optional developer
verification and is not a production dependency.

The documented CLI strategy is the exact ephemeral command
`npx --yes @langchain/langgraph-cli@1.4.4 dev`; the CLI is intentionally not a package dependency. No
LangSmith key is committed and `LANGGRAPH_STUDIO_TRACING=false` is the default. Visual Studio/LangSmith
login and operator-hosting decisions remain outside P5-T01.

## Configuration and health

Agent graph integration defaults off with `AGENT_GRAPH_ENABLED=false`. Checkpoint setup additionally
requires an explicit database URL and `LANGGRAPH_CHECKPOINT_SETUP_ENABLED=true`. The configuration parser
validates booleans and schema names and keeps the URL non-enumerable. The current Core API remains healthy
and startable without Agent configuration; no Agent health route or production readiness claim was added.

## Verification and boundaries

Focused unit, security, boundary, Studio, and real PostgreSQL tests cover graph execution, safe errors,
malicious identifiers, setup idempotence, durable checkpoints, restart/resume, conversation isolation,
dedicated schema/table creation, and preservation of `ready_for_agent` with zero Outbox/booking writes.
The existing Phase 4 queue, ingress, Outbox, WhatsApp, Telegram, booking, and authentication behavior is
not changed by this foundation.

P5-T01A and P5-T01B are implemented as separate backend foundations. P5-T01B's normalized-turn contract
is not imported by this graph and does not enable production routing. P5-T01C, P5-T01D, P5-T02, and P5-T03
remain unimplemented. This document does not claim a customer-facing Agent.

## Version policy

The selected exact versions are `@langchain/langgraph@1.4.9`,
`@langchain/langgraph-checkpoint-postgres@1.0.4`, and `@langchain/core@1.2.4`. Future upgrades must verify
the compatible package set together, review current official API behavior, rerun focused PostgreSQL resume
and isolation tests, and update this document and OKF in the same change set.
