---
type: Component
title: LangGraph Agent Foundation
description: P5-T01 deterministic LangGraph StateGraph, safe ready_for_agent projection, and PostgreSQL checkpoint boundary.
resource: ../../../agent/src/index.js
tags: [architecture, agent, langgraph, postgresql, checkpoint]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T16:30:00Z
sources:
  - id: foundation-doc
    resource: ../../../docs/architecture/langgraph-foundation.md
    title: P5-T01 LangGraph foundation architecture and boundaries
  - id: graph
    resource: ../../../agent/src/graph/graph.js
    title: Explicit deterministic foundation StateGraph
  - id: state
    resource: ../../../agent/src/graph/state.js
    title: Strict runtime-validated foundation graph state
  - id: thread-identity
    resource: ../../../agent/src/graph/threadIdentity.js
    title: Opaque conversation-derived thread identity and checkpoint configuration
  - id: batch-boundary
    resource: ../../../agent/src/integration/readyForAgentBatch.js
    title: Read-only ready_for_agent batch adapter
  - id: checkpointer
    resource: ../../../agent/src/checkpoint/createCheckpointer.js
    title: PostgreSQL checkpointer lifecycle and fixed namespace wrapper
  - id: checkpoint-setup
    resource: ../../../agent/src/checkpoint/setup.js
    title: Explicit checkpoint setup boundary
  - id: studio
    resource: ../../../agent/src/studio.js
    title: Local synthetic Studio graph export
  - id: manifest
    resource: ../../../langgraph.json
    title: Local LangGraph graph manifest
  - id: package
    resource: ../../../package.json
    title: Pinned LangGraph dependencies and foundation scripts
  - id: graph-tests
    resource: ../../../agent/tests/graph.test.js
    title: Deterministic graph tests
  - id: checkpoint-tests
    resource: ../../../agent/tests/checkpoint-postgres.integration.test.js
    title: Real isolated PostgreSQL checkpoint tests
  - id: adr-003
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted Agent runtime boundary
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted explicit StateGraph direction
  - id: conversation-ordering
    resource: ../../../server/repositories/postgres/postgresConversationProcessingRepository.js
    title: Phase 4 ready_for_agent batch repository
  - id: test-database
    resource: ../../../server/db/testDatabase.js
    title: Isolated PostgreSQL test database lifecycle
  - id: tool-gateway
    resource: agent-tool-gateway.md
    title: P5-T02 fixed customer-safe Agent Tool Gateway boundary
  - id: intent-classifier
    resource: intent-classifier.md
    title: P5-T03 bounded standalone intent classifier boundary
  - id: booking-flow
    resource: booking-conversation-flow.md
    title: P5-T04 deterministic booking conversation boundary
  - id: status-flow
    resource: status-conversation-flow.md
    title: P5-T05 deterministic status conversation boundary
  - id: repair-guidance-flow
    resource: repair-guidance-flow.md
    title: P5-T06 deterministic repair-guidance boundary
---

## Current status

P5-T01 is complete. The `ifixnow_foundation` graph is deterministic, model-free, and disabled from
production routing. It validates a strict foundation state, derives `conv_<conversation UUID>` internally,
reads one owned `ready_for_agent` batch through a narrow PostgreSQL adapter, and records a foundation result
without business writes. The graph has no model, tools, knowledge, media, presence, channel, customer
response, booking, or Outbox behavior.

## Checkpoints

PostgreSQL `PostgresSaver` uses a dedicated application-controlled schema and fixed namespace
`ifixnow.foundation.v1`. Setup is explicit through `agent:checkpoint:setup`, requires an explicit
`LANGGRAPH_CHECKPOINT_DATABASE_URL`, and is not invoked on import, server startup, or ordinary graph calls.
The checkpointer stores resumable graph state only; application PostgreSQL remains the business source of
truth. The real isolated integration suite verifies setup rerun, new-instance resume, two-conversation
isolation, and preservation of Phase 4 batches at `ready_for_agent`.

## Local Studio

`langgraph.json` exports the graph through a synthetic local-only boundary. Programmatic export loading and
synthetic invocation pass; visual Studio UI verification is optional and was not opened. Tracing is not
required and no LangSmith key or local secret file is committed.

## Deferred work

Checkpoint retention/cleanup, production Agent process startup, model/provider choice, and later Agent tasks
remain pending. P5-T01B's normalized-turn contract, P5-T01C media foundation, P5-T01D turn assembler,
P5-T02's fixed Tool Gateway, P5-T03's standalone intent classifier, P5-T04's booking subgraph, and P5-T05's
status subgraph exist independently and are not consumed, invoked, or registered by this foundation graph.
Production routing, customer response generation, status mutation, and channel delivery remain pending.
P5-T06's repair-guidance subgraph is also separate from this foundation graph and is not globally routed.
