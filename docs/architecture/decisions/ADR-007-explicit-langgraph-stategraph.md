# ADR-007: Explicit LangGraph StateGraph for Customer Orchestration

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-04, R-05, R-06, R-08, R-09, R-10, R-11, R-12, R-13, R-14, R-15, R-18, R-19, R-20, R-21, R-23, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [ADR-004: Redis and BullMQ for durable asynchronous processing](ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-006: Telegram escalation as a durable asynchronous ticket workflow](ADR-006-telegram-escalation-ticket-workflow.md)
  - [OKF system overview](../../../okf/architecture/system-overview.md)
  - [OKF booking flow](../../../okf/architecture/components/booking-flow.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow does not currently have an Agent runtime, LangGraph graph, checkpointing, queue worker, typed
tool gateway, or conversational state model. The future Agent must eventually support booking creation,
multi-turn missing-field collection, booking confirmation, status tracking, approved FAQ responses,
Repair Chat guidance, escalation, and human takeover.

Those workflows are business-critical. They require durable state, repeatable transitions, confirmation
before writes, explicit authorization, testable branches, explainable operational traces, controlled
failure behavior, and strict separation from channel delivery. ADR-002 makes the Core API authoritative,
ADR-003 makes the Agent a separate runtime, ADR-004 requires asynchronous processing, and ADR-006 makes
long-lived escalation a durable ticket workflow rather than a blocked graph execution.

## Decision drivers

- Booking, tracking, and escalation need deterministic gates around writes and customer-visible facts.
- The LLM is useful for language understanding, but not for trusted authorization, pricing, references,
  or service eligibility.
- Multi-turn booking must preserve draft state and support corrections safely.
- Human takeover and escalation need clear, testable branches.
- Operational staff need node-level summaries without private chain-of-thought.
- Customer conversations must remain isolated and serially processed.

## Decision

The core customer Agent workflow will use an explicit LangGraph `StateGraph` with deterministic routing,
typed state, narrowly scoped nodes, and controlled tool access. A generic free-running Agent must not
control the complete booking, tracking, or escalation lifecycle.

This ADR does not add LangGraph, Agent code, graph files, prompts, checkpoints, tools, queues, or
configuration. Implementation is pending.

## Detailed rules

1. Use an explicit LangGraph `StateGraph` for the primary customer workflow.
2. Graph state must be typed.
3. Graph nodes must be small and independently testable.
4. Deterministic application logic must control required-field checks, validation, authorization,
   confirmation gates, tool eligibility, idempotency, escalation lifecycle, and response policy.
5. LLM usage is appropriate for intent classification, structured extraction, natural-language response
   generation, correction detection, ambiguity handling, and approved FAQ applicability.
6. The LLM must not determine trusted customer IDs, authorization scope, prices, status, references, or
   service eligibility.
7. The Agent must use typed tools to access the Core API.
8. Graph nodes must not send directly to WhatsApp or Telegram.
9. Outbound messages must be queued through the outbox.
10. Long-running admin waits must not keep a graph execution open.
11. Escalation must end the current run normally and resume through a later workflow.
12. Booking creation must require explicit confirmation.
13. Draft version must be checked before a write.
14. Graph checkpoints are operational state, not the authoritative business record.
15. PostgreSQL checkpointing is the intended direction.
16. Opaque internal thread IDs must be used.
17. Raw phone numbers, WhatsApp IDs, tracking codes, or user-controlled values must not be used as
    LangGraph thread IDs.
18. Conversation state must remain isolated between customers.
19. One conversation must be processed serially.
20. Human takeover must bypass automated replies while active.
21. Graph and prompt versions must be recorded.
22. Node execution must emit sanitized operational summaries.
23. Private chain-of-thought must not be stored or displayed.
24. A generic LangChain Agent may be used inside a limited node only when constrained.
25. The entire business lifecycle must not be delegated to unrestricted tool-calling behavior.

Conceptual graph direction:

```text
START
-> normalize_input
-> resolve_conversation_context
-> check_human_takeover
-> classify_intent

create_booking
-> load_or_create_draft
-> extract_fields
-> validate_fields
-> ask_for_missing_fields
-> validate_estimate_and_area
-> present_summary
-> await_confirmation
-> create_booking_tool
-> compose_confirmation

track_booking
-> extract_reference
-> lookup_status_tool
-> compose_status_response

approved_faq
-> retrieve_approved_answer
-> policy_check
-> compose_response

unknown
-> deduplicate_escalation
-> create_escalation_ticket
-> compose_acknowledgement

all branches
-> apply_response_policy
-> queue_outbound_messages
-> persist_run_summary
-> END
```

This is architectural documentation only.

## Alternatives considered

### One unrestricted system prompt

Rejected. A single prompt cannot provide sufficient state control, write confirmation, authorization,
testability, or operational visibility for bookings and escalations.

### Generic tool-calling Agent for all workflows

Rejected for the full lifecycle. Generic tool calling may be helpful inside a limited node, but it must
not decide the complete booking, tracking, escalation, or human-takeover lifecycle.

### Hand-written state machine without LangGraph

Rejected as the primary approach. A hand-written state machine could be deterministic, but LangGraph
provides a graph model, checkpointing direction, node composition, and ecosystem support for inspection
and evaluation.

### LangGraph explicit StateGraph

Selected. It gives deterministic structure around LLM-assisted nodes while keeping the workflow
testable, observable, and constrained.

### Separate Agent for each intent immediately

Rejected as premature. Separate specialized Agents may be useful later, but the initial system needs one
coherent conversation state model that can route between booking, tracking, FAQ, escalation, and human
takeover.

## Consequences

### Positive consequences

- Predictable behavior.
- Testable paths.
- Safer writes.
- Better observability.
- Controlled retries.
- Easier human takeover.
- Reduced hallucination risk.

### Negative consequences

- More implementation effort.
- More graph state and routing code.
- Versioning complexity.
- More tests required.
- State migrations may later be needed.

### Risks

- Graph state can become too large or hard to migrate.
- Incorrect routing could send users down the wrong branch.
- Checkpoint retention could preserve data longer than intended.
- Developers could accidentally bypass graph gates with direct tools or channel sends.

### Mitigations

- Keep nodes narrow and independently testable.
- Version graph state, prompts, tools, and policies.
- Use typed tool contracts and deterministic write gates.
- Enforce outbox-only delivery from graph outputs.
- Test cross-customer isolation, conversation ordering, duplicate confirmation, and human takeover.

## Implementation implications

Future Agent implementation must define typed graph state, graph/node versioning, checkpointing,
deterministic routing, confirmation gates, typed Core API tools, response policy, human-takeover checks,
and sanitized run summaries before enabling customer-facing automation.

## Validation and enforcement

- Golden conversation tests must cover booking, tracking, FAQ, unknown escalation, pending follow-up,
  corrections, duplicate confirmation, and human takeover.
- Tests must prove no booking write occurs before confirmation.
- Tests must prove raw customer identifiers are not used as LangGraph thread IDs.
- Tests must prove graph nodes create outbox records rather than sending channel messages directly.
- Reviews must reject unrestricted lifecycle control by a generic Agent.

## Deferred decisions

- Exact graph package versions.
- Exact node boundaries.
- Exact checkpoint schema and retention.
- LangGraph open-source runtime versus Agent Server.
- Model provider.
- Prompt structure.
- Confidence thresholds.
- Graph state migration strategy.
- Exact human takeover routing.
- Exact FAQ retrieval implementation.

## Follow-up tasks

- P5-T01 -- LangGraph project setup.
- P5-T03 -- Intent classifier.
- P5-T04 -- Booking confirmation gate.
- Phase 6 multi-turn slot filling.
- Phase 7 escalation.
- Phase 8 observability and evaluation.

## Evidence

- P0-T01 records no Agent runtime, LangGraph graph, queue, or durable messaging pipeline in the current
  repository.
- `package.json` has no LangGraph or LangChain dependencies.
- ADR-003 requires a separate Agent runtime and prohibits long-running channel webhook requests.
- The Master Plan recommends an explicit `StateGraph` because booking and status operations require
  clear state, required-field checks, confirmation before writes, strict tool authorization, repeatable
  test paths, and explainable node transitions.
