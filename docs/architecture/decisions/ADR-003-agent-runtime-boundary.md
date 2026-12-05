# ADR-003: Agent as a Separate Runtime Service Within the Monorepo

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-03, R-04, R-05, R-06, R-09, R-10, R-11, R-12, R-13, R-14, R-15, R-16, R-18, R-19, R-20, R-21, R-22, R-23, R-24, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [OKF system overview](../../../okf/architecture/system-overview.md)
  - [OKF backend API server](../../../okf/architecture/components/backend-api-server.md)
  - [OKF REST API](../../../okf/interfaces/apis/rest-api.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow currently has two runtime halves: the React frontend in `src/` and the raw Node Core API in
`server/`. There is no Agent runtime, queue, messaging ingress, outbox, LangGraph graph, LangSmith
integration, service identity, or deployment topology yet.

The Master Plan requires a future conversational Agent for WhatsApp and later channels, but warns that it
must not be bolted directly into the current prototype. Agent work must not reimplement pricing, read
storage directly, invent repair status, generate booking references, or run long-lived orchestration
inside customer web requests. The Agent needs durable inbound/outbound event handling and typed
customer-safe access to the Core API.

## Decision drivers

- The customer website and Core API must remain available if Agent orchestration fails.
- Conversational orchestration needs independent startup, restart, health checks, and deployment
  controls.
- Security boundaries must distinguish customer-safe Agent tools from staff-only operations.
- Queue-based messaging and outbox dispatch are easier with a separate worker/runtime.
- LangGraph and LangSmith should be integrated without turning them into the business system of record.
- The monorepo should keep early development simple while preserving process boundaries.

## Decision

The conversational Agent will be implemented as a separately started runtime service or worker inside the
existing monorepo, with an independent process boundary from the Core API and frontend.

It may initially be deployed on the same host or Compose stack, but it must remain independently
startable, testable, restartable, and replaceable. It must not be embedded inside the React frontend. It
must not execute as unrestricted logic inside the Core API request lifecycle.

This ADR decides the runtime boundary only. It does not create an `agent/` directory, add dependencies,
add queues, add LangGraph, or implement messaging infrastructure.

## Detailed rules

### Repository boundary

The target incremental structure is:

```text
src/                Existing frontend
server/             Core business API
agent/              Agent runtime
packages/           Future shared contracts/utilities where justified
infra/              Future deployment definitions
okf/                Project knowledge
```

This is a target boundary, not permission to create runtime directories in this task.

### Runtime boundary

The Agent must:

- Run as a separate process.
- Have its own startup command later.
- Have its own validated configuration later.
- Use a narrowly scoped service identity.
- Communicate with the Core API through typed, authenticated interfaces.
- Use queues for durable asynchronous work when messaging infrastructure is introduced.
- Be restartable without losing authoritative booking data.
- Avoid directly sending channel messages from graph nodes.
- Avoid direct access to Core API persistence.
- Avoid staff-level privileges.
- Remain replaceable independently of the frontend.
- Fail without bringing down the customer website or Core API.
- Continue to rely on local durable audit records even if LangSmith is unavailable.

### Deployment direction

Separate runtime service does not necessarily mean a separate repository. It does not initially require
Kubernetes. Same-machine deployment is acceptable for early environments, but independent
process/container boundaries are still required. A later hosting ADR will decide exact topology. Agent
scaling must not be implemented before queue, locking, and conversation ordering exist.

### Communication direction

Future communication should follow this shape:

```text
WhatsApp adapter
-> persisted inbound event
-> queue
-> Agent worker
-> typed Core API tools
-> persisted outbox
-> channel dispatcher
```

No long-running WhatsApp webhook request should hold an Agent run open.

### LangGraph relationship

Core customer orchestration will later use an explicit LangGraph `StateGraph`. This ADR decides the
runtime boundary, not detailed graph design. LangGraph checkpoints are not a substitute for business
persistence. The Agent must use opaque internal conversation/thread identifiers. LangSmith is
observability, not the system of record.

## Alternatives considered

### Agent embedded in the frontend

Rejected. Browser-embedded Agent logic would expose orchestration to an untrusted environment, make
durable messaging impossible, and couple customer website availability to Agent behavior.

### Agent embedded directly in Core API route handlers

Rejected. Directly running Agent orchestration inside request handlers would create long-running web
requests, mix security privileges, complicate retries, and risk taking down core booking operations.

### Agent as a separate repository and independently owned product

Rejected for the current phase. A separate repository may be useful later, but it would create
coordination overhead before the Core API contracts, persistence, queues, and Agent boundaries are
stable.

### Agent as a separate runtime inside the monorepo

Selected. This keeps one repository and shared review context while preserving independent process,
security, deployment, and failure boundaries.

### Full microservice platform immediately

Rejected as premature. The project does not yet have the persistence, queue, deployment, or observability
foundation to justify a broad platform split.

## Consequences

### Positive consequences

- Failure isolation.
- Independent deployment and restart.
- Clear security boundary.
- Easier queue-based processing.
- Easier LangGraph and LangSmith integration.
- Easier future channel replacement.
- Cleaner separation of product data and conversational orchestration.

### Negative consequences

- More processes to operate.
- Service authentication is required.
- Local development becomes more complex.
- Shared contracts must be versioned carefully.
- Queue and health monitoring become necessary.
- Distributed failure modes are introduced.

### Risks

- The Agent could accidentally gain staff-level capabilities if API tools are not scoped.
- Conversation ordering bugs may appear if scaling arrives before queues and locks.
- Shared contracts may drift across frontend, Core API, and Agent.
- LangSmith may be mistaken for durable audit storage.

### Mitigations

- Require a narrow Agent service identity and customer-safe tool contracts.
- Introduce queue, locking, ordering, and idempotency before horizontal scaling.
- Version shared contracts carefully and add contract tests.
- Persist local inbound, outbound, and audit records independently of LangSmith.

## Implementation implications

Future work should scaffold an `agent/` runtime with its own command, configuration validation, health
checks, service identity, typed Core API tools, durable queue intake, outbox dispatch, and explicit
LangGraph `StateGraph` orchestration. The Agent must not import Core API storage modules or execute
inside the React frontend.

## Validation and enforcement

- Code review must reject Agent imports from `server/services/*` persistence modules.
- Agent tools must call typed authenticated Core API interfaces rather than storage.
- Messaging ingress must persist inbound events before enqueueing work.
- Dispatch must use a persisted outbox rather than direct sends from graph nodes.
- Health and readiness checks must prove Agent failure does not take down the Core API or website.

## Deferred decisions

- Exact runtime package layout.
- Node process versus container topology.
- Open-source LangGraph runtime versus LangGraph Agent Server.
- Exact API/service authentication method.
- Exact hosting provider.
- Horizontal scaling model.
- Queue topology.
- Shared package strategy.
- Exact deployment pipeline.

## Follow-up tasks

- Agent service scaffolding.
- Service identity.
- Redis/BullMQ infrastructure.
- Messaging ingress.
- Typed Tool Gateway.
- LangGraph setup.
- Health and readiness endpoints.
- AI Operations monitoring.

## Evidence

- Current repository code has `src/` and `server/` runtime halves only; no `agent/`, `packages/`, queue,
  messaging, or LangGraph runtime exists.
- `server/app.js` is a raw request/response HTTP API with route handlers for booking, status, staff, and
  admin operations.
- P0-T01 records that there is no Agent runtime and that current Core API storage is JSON-backed.
- The Master Plan requires the Agent to use Core API tools, queues, persisted events, and separation from
  authoritative business data.
