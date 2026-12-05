# Shared Architecture Contracts

Shared architecture contracts define the stable shapes that iFixNow runtime schemas, API contracts, Agent
tools, queue workers, adapters, and operations dashboards must implement. They sit between high-level ADRs
and executable validation code. Most early contracts remain conceptual; CONTRACT-008 also has a strict
shared runtime implementation from P5-T01B.

ADRs record why an architectural decision was accepted. Contracts record what shape the cross-component
data must take after that decision. Contracts may be conceptual or implemented; when a runtime schema exists
it must remain aligned with this directory without silently diverging from the accepted shape.

## Naming

Contracts use zero-padded identifiers and stable filenames:

```text
CONTRACT-001-short-title.md
CONTRACT-002-short-title.md
```

Do not use ADR numbering for contracts.

## Status

- Proposed: under discussion and not yet binding.
- Accepted conceptual contract: the conceptual shape and ownership are selected.
- Superseded: replaced by a later contract.
- Deprecated: retained for history, but no longer recommended.

`Implementation: Pending` means the runtime schema, database tables, API changes, workers, and tests do
not yet exist.

## Versioning

Every accepted contract starts with `version: 1`. Additive optional fields are generally compatible.
Renaming fields, removing fields, changing meanings, weakening validation, or changing state-machine
rules is breaking. Enum expansion requires consumer review. Consumers should ignore unknown optional
fields unless the contract is security-sensitive; unknown auth scopes, write operations, tool requests,
or state transitions must fail closed.

## Ownership

Each contract names the component or boundary that owns it. Implementation owners must keep runtime
schemas, API documentation, tests, and OKF aligned with the accepted contract. Material changes require
updating this directory and the smallest relevant OKF documents.

## Contract Index

| Contract | Title | Status | Owner | Primary consumers | Runtime task |
| -------- | ----- | ------ | ----- | ----------------- | ------------ |
| [CONTRACT-001](CONTRACT-001-normalized-inbound-message.md) | Normalized inbound message | Accepted conceptual contract | Messaging ingress / channel normalization boundary | WhatsApp adapter, Telegram adapter, inbox, Agent worker, AI Operations | P1-T05 -- Shared Zod API contracts; P4 messaging ingress |
| [CONTRACT-002](CONTRACT-002-normalized-outbound-message.md) | Normalized outbound message | Accepted conceptual contract | Application outbox | Agent worker, Core API, outbox dispatcher, channel adapters, AI Operations | P1-T05 -- Shared Zod API contracts; P4-T06 -- Outbox dispatcher |
| [CONTRACT-003](CONTRACT-003-booking-draft.md) | Booking draft | Accepted conceptual contract | Core API booking-draft domain | Agent, Core API, frontend preview flows, booking creation | P1-T05 -- Shared Zod API contracts; P5/P6 Agent booking work |
| [CONTRACT-004](CONTRACT-004-tool-request-result.md) | Tool request and result | Accepted conceptual contract | Typed Tool Gateway | Agent runtime, Core API, service identity auth, AI Operations | P1-T05 -- Shared Zod API contracts; Typed Tool Gateway |
| [CONTRACT-005](CONTRACT-005-error-envelope.md) | Error envelope | Accepted conceptual contract | Core API and shared platform boundary | Frontend, Agent tools, channel adapters, staff UI, operations | P1-T05 -- Shared Zod API contracts; API hardening |
| [CONTRACT-006](CONTRACT-006-escalation-ticket-state-machine.md) | Escalation ticket state machine | Accepted conceptual contract | Application escalation-ticket domain | Agent, Telegram adapter, outbox, Core API, AI Operations | P1-T05 -- Shared Zod API contracts; Phase 7 escalation |
| [CONTRACT-007](CONTRACT-007-health-status.md) | Health status | Accepted conceptual contract | Platform health and operations boundary | Core API, Agent runtime, workers, connectors, AI Operations | P1-T05 -- Shared Zod API contracts; health/readiness work |
| [CONTRACT-008](CONTRACT-008-normalized-multimodal-turn.md) | Normalized multimodal turn | Accepted contract | Shared contracts / messaging normalization boundary | Future Agent, media pipeline, Tool Gateway, AI Operations | P5-T01B -- Multimodal message contracts |

## Cross-Contract Consistency

The contracts intentionally keep these identifiers and authorities separate:

- Inbound message IDs and outbound message IDs are different records.
- External channel IDs are not internal customer, conversation, ticket, booking, or Agent-run IDs.
- Booking draft IDs are not booking IDs, and booking IDs are not customer-visible booking references.
- Escalation ticket status is not outbound delivery status.
- Agent-run status is not channel delivery status.
- Trusted tool context is separate from model-supplied arguments.
- Stable error codes are machine-readable; messages remain localizable.
- Health `status` and check `code` values are machine states; consumers must not parse human text.
- Side-effecting contracts require idempotency keys or database-backed idempotency rules.
- Personal fields use privacy classification and must not appear in public or unredacted observability.
- Connector-specific payloads stop at adapter boundaries.
- Core API authority, PostgreSQL authority, and local audit authority remain preserved.
- Redis queues, LangSmith traces, Telegram messages, Agent memory, and frontend preview values are not
  authoritative business persistence.
- Runtime implementation remains pending for CONTRACT-001 through CONTRACT-007. CONTRACT-008 has a strict
  shared implementation; media processing and multi-message turn assembly remain pending.
