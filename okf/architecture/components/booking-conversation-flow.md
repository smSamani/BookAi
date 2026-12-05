---
type: Component
title: Booking Conversation Flow
description: P5-T04 deterministic, disabled-by-default LangGraph booking state machine over the typed Tool Gateway.
resource: ../../../agent/src/booking/workflow.js
tags: [architecture, agent, booking, langgraph, core-api, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T08:17:36Z
sources:
  - id: workflow
    resource: ../../../agent/src/booking/workflow.js
    title: Deterministic booking StateGraph and Tool Gateway orchestration
  - id: state
    resource: ../../../agent/src/booking/state.js
    title: Strict booking workflow state, review, and idempotency helpers
  - id: input
    resource: ../../../agent/src/booking/input.js
    title: Bounded customer-authored booking input projection and extraction
  - id: directives
    resource: ../../../agent/src/booking/directives.js
    title: Customer-safe booking directives and projections
  - id: shared-contract
    resource: ../../../shared/contracts/bookingConversation.js
    title: Strict booking state, slot, directive, and confirmation schemas
  - id: tool-contract
    resource: ../../../shared/contracts/agentTools.js
    title: Fixed customer-safe Core API tool contracts
  - id: checkpointer
    resource: ../../../agent/src/checkpoint/createCheckpointer.js
    title: PostgreSQL checkpoint lifecycle with scoped namespace support
  - id: booking-draft
    resource: ../../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 separate PostgreSQL booking draft persistence foundation
  - id: booking-draft-contract
    resource: ../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md
    title: P6-T03 strict booking draft contract and boundary
  - id: tests
    resource: ../../../agent/tests/booking-flow.test.js
    title: Booking lifecycle, confirmation, restart, and redaction tests
  - id: postgres-tests
    resource: ../../../agent/tests/booking-flow-postgres.integration.test.js
    title: Isolated PostgreSQL booking checkpoint and replay test
  - id: architecture-doc
    resource: ../../../docs/architecture/booking-conversation-flow.md
    title: P5-T04 booking flow architecture and boundaries
  - id: adr-002
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted Core API authority boundary
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted explicit StateGraph direction
  - id: lifecycle-doc
    resource: ../../../docs/architecture/booking-draft-lifecycle.md
    title: P6-T05 persisted lifecycle guard at booking creation
---

## Current status

P5-T04 is implemented as a deterministic, disabled-by-default booking subgraph. It accepts a trusted
`booking` intent or an explicit internal invocation, consumes a validated `NormalizedTurn`, and emits a
strict safe directive. It is not registered in global production routing and does not generate customer
prose or channel messages.

## Authority and lifecycle

The flow stores bounded slot state, authoritative tool projections, a review version, and a server-created
confirmation marker. It calls only `search_device`, `list_issues`, `calculate_estimate`,
`validate_service_area`, and `create_booking` through the Tool Gateway. The Core API remains authoritative
for catalog, issue taxonomy, estimate, service-area eligibility, booking persistence, idempotency, and
reference generation. `get_public_status` is not used.

The lifecycle supports `collecting`, `awaiting_clarification`, `awaiting_confirmation`,
`creating_booking`, `completed`, `cancelled`, and `failed`. Duplicate normalized turns are ignored;
corrections invalidate review/confirmation; completed and cancelled workflows cannot create another
booking. A non-post service mode requires a postcode and area validation. Post uses the current Core API
nationwide default; address, consent, payment, and staff fields are not invented.

## Trust and privacy

Only customer-authored text/captions may fill slots or confirm. Generated voice transcripts and image
descriptions are untrusted context. Tool context contains opaque internal UUIDs and a stable idempotency
key derived from workflow/review/version values, not customer PII. Directives use display projections and
masked phone values; workflow logs are not permitted to include contact data or raw turn content.

## Persistence and pending work

Booking state uses the separate `ifixnow.booking.v1` LangGraph checkpoint namespace. The latest normalized
turn is an untracked graph input and is not checkpointed. Checkpoint state is orchestration state, not the
Core API business record, and no migration was needed. The separate P5-T07 response boundary now provides
fixed booking templates and a PostgreSQL Outbox enqueue path, but this flow still does not call it or send
messages. Production graph registration, LLM extraction, response activation, Outbox/channel delivery,
status flow, and later Agent workflows remain pending.

P6-T03 adds a separate PostgreSQL-authoritative `booking_drafts` record for incomplete booking state,
restart/delayed-return resume, versioned updates, ownership, and expiry. P6-T04 adds a separate correction
service that uses this boundary to invalidate stale dependent state and re-evaluate P6-T01; neither task is
connected to this disabled graph or global routing yet. P6-T05 adds an optional persisted-lifecycle guard so
only active drafts may reach booking creation. P6-T06 adds a separate bounded conversation context for
temporary status tracking while preserving the draft; P6-T07 supplies a conversation-level locale without
changing the draft or its business version.

## Verification

The focused booking suite verifies strict state/configuration, deterministic extraction, device and issue
disambiguation, service modes, authoritative-tool sequencing, review/confirmation, correction and cancel
paths, stable booking idempotency, safe failures, MemorySaver restart, namespace isolation, and directive
redaction. The isolated PostgreSQL integration verifies durable booking-namespace checkpoint state,
restart/replay behavior, and no business-table writes. Synthetic fixtures are used; no real customer or
provider data is involved.
