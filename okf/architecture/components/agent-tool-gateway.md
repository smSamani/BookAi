---
type: Component
title: Agent Tool Gateway
description: P5-T02 fixed typed and authenticated customer-safe tool boundary between the future Agent and Core API.
resource: ../../../agent/src/tools/gateway.js
tags: [architecture, agent, tools, core-api, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T16:30:00Z
sources:
  - id: gateway
    resource: ../../../agent/src/tools/gateway.js
    title: Fixed gateway invocation, confirmation, idempotency, and safe audit metadata
  - id: registry
    resource: ../../../agent/src/tools/registry.js
    title: Immutable six-tool registry and scope policy
  - id: context
    resource: ../../../agent/src/tools/context.js
    title: Trusted opaque invocation context and stable booking idempotency key
  - id: client
    resource: ../../../agent/src/tools/coreApiClient.js
    title: Fixed-route authenticated Core API client with bounded retries and validation
  - id: configuration
    resource: ../../../agent/src/tools/config.js
    title: Disabled-by-default gateway configuration and secret boundary
  - id: shared-contracts
    resource: ../../../shared/contracts/agentTools.js
    title: Strict tool request, result, context, and projection schemas
  - id: core-service
    resource: ../../../server/services/agentToolCoreService.js
    title: Customer-safe Core API service boundary over existing domain services
  - id: internal-routes
    resource: ../../../server/app.js
    title: Authenticated fixed internal Agent tool routes
  - id: service-auth
    resource: ../../../server/security/serviceAuth.js
    title: PostgreSQL-backed scoped service identity authentication
  - id: gateway-doc
    resource: ../../../docs/architecture/agent-tool-gateway.md
    title: P5-T02 gateway architecture and implementation boundary
  - id: unit-tests
    resource: ../../../agent/tests/tool-gateway.test.js
    title: Focused registry, client, policy, and redaction tests
  - id: integration-tests
    resource: ../../../agent/tests/tool-gateway-core-api.integration.test.js
    title: Isolated PostgreSQL Core API tool integration tests
  - id: adr-002
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted Core API source-of-truth boundary
  - id: adr-003
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted separate Agent runtime boundary
  - id: adr-009
    resource: ../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted scoped service identity boundary
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted idempotency and durable side-effect boundary
  - id: booking-flow
    resource: booking-conversation-flow.md
    title: P5-T04 deterministic booking workflow consumer
  - id: status-flow
    resource: status-conversation-flow.md
    title: P5-T05 deterministic status workflow consumer
  - id: repair-guidance-flow
    resource: repair-guidance-flow.md
    title: P5-T06 repair-guidance consumer that deliberately does not use business tools
---

## Current status

P5-T02 is implemented as a fixed, independently testable customer-safe gateway. It contains exactly six
approved tools and no generic HTTP, database, staff, channel, file, or shell operation. The gateway is
disabled by default and is not registered with the production LangGraph graph.

## Authority and access

The Agent client calls fixed Core API routes. PostgreSQL-backed service authentication and scope checks
run before the route invokes existing catalog, issue, estimate, service-area, persistence, or public-status
services. The gateway does not query repositories or JSON storage and does not reproduce Core API business
rules. `validate_service_area` currently reuses the existing `catalog.read` scope because the persisted
scope registry has no separate service-area permission.

## Approved operations

The registry covers bounded device search, active issue listing, authoritative estimate calculation,
service-area eligibility, explicitly confirmed idempotent booking creation, and customer-safe public
status. Booking creation requires a trusted confirmation marker and a stable key derived from opaque
conversation context and the validated request. Core API generates booking references and remains the
idempotency authority.

## Safety boundary

Context contains only opaque internal identifiers and bounded metadata. Tokens are injected at runtime,
kept out of graph state and logs, and never committed. Result envelopes contain typed safe projections or
stable error codes, not raw exceptions, private fields, customer prose, provider payloads, SQL, or URLs.
Read-only dependency failures may retry within a bounded policy; booking writes are not blindly retried.

## Verification evidence

The focused gateway tests passed 9/9, the isolated PostgreSQL Core API integration passed 5/5, and the
complete Agent regression passed 25/25. The serial server regression passed 310/312 with zero failures;
the two documented skips are the existing P4-T06 and P4-T08 Redis outage checks when no container name is
provided. Their focused Redis suites passed with an explicit disposable container. Build, lint, secret
audit, dependency audit, package-tree, and OKF validation passed. No migration or dependency was added.

## Follow-up

P5-T03 intent classification, P5-T04's deterministic booking workflow, and P5-T05's deterministic status
workflow are implemented as separate consumers of this gateway. The booking workflow uses only the five
booking-safe operations and does not use `get_public_status`; the status workflow uses only
`get_public_status`. Production graph registration, LLM calls, customer responses, status mutation, and live
channel behavior remain pending. P5-T06 repair guidance uses the separate approved Knowledge Gateway
method rather than this business-tool registry.
