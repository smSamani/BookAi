---
type: Service
title: Approved Knowledge and Policy Gateway
description: PostgreSQL-backed versioned knowledge lifecycle, staff authorization, audit attribution, and customer-safe approved-guidance retrieval.
resource: ../../../server/services/knowledgeService.js
tags: [architecture, backend, knowledge, policy, security, agent]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-06T16:30:00Z
sources:
  - id: knowledge-service
    resource: ../../../server/services/knowledgeService.js
    title: Transactional knowledge lifecycle and customer-safe gateway
  - id: knowledge-entry-repository
    resource: ../../../server/repositories/postgres/postgresKnowledgeEntryRepository.js
    title: PostgreSQL stable knowledge-entry repository
  - id: knowledge-version-repository
    resource: ../../../server/repositories/postgres/postgresKnowledgeVersionRepository.js
    title: PostgreSQL version and publication-window repository
  - id: audit-repository
    resource: ../../../server/repositories/postgres/postgresAuditEventRepository.js
    title: PostgreSQL audit-event repository
  - id: knowledge-migration
    resource: ../../../server/db/migrations/0011_approved_knowledge_gateway.sql
    title: Additive knowledge and audit schema migration
  - id: knowledge-contracts
    resource: ../../../shared/contracts/knowledge.js
    title: Bounded knowledge content and gateway contracts
  - id: knowledge-api
    resource: ../../../server/app.js
    title: Staff knowledge lifecycle routes
  - id: knowledge-permissions
    resource: ../../../server/security/permissions.js
    title: Knowledge permissions in the existing staff RBAC registry
  - id: knowledge-tests
    resource: ../../../server/tests/knowledge-gateway.test.js
    title: PostgreSQL lifecycle, visibility, audit, and concurrency tests
  - id: knowledge-api-tests
    resource: ../../../server/tests/knowledge-api.test.js
    title: Staff session, RBAC, and actor-attribution API tests
  - id: adr-core-api
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted Core API source-of-truth boundary
  - id: adr-agent-runtime
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted separate Agent runtime boundary
  - id: adr-langgraph
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted deterministic LangGraph boundary
  - id: adr-staff-auth
    resource: ../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted staff auth and RBAC boundary
  - id: adr-inbox-outbox
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted durable side-effect and audit direction
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: iFixNow production Agent Master Plan
  - id: architecture-doc
    resource: ../../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A implementation and boundary documentation
  - id: repair-guidance-flow
    resource: repair-guidance-flow.md
    title: P5-T06 consumer of exact-key approved guidance and safety policy retrieval
---

## Status

P5-T01A is implemented for the backend foundation. This document describes the accepted and implemented
boundary; implementation of the Admin UI, Agent graph consumption, LLM/RAG retrieval, and customer-channel
responses is pending later tasks.

## Ownership

The gateway owns versioned explanatory guidance and future structured policy records. It does not own or
copy catalog, repair-issue taxonomy, pricing, coverage, service availability, booking, repair status, or
customer identity. Those values remain with the existing Core API services and PostgreSQL records.

## Data and lifecycle

`knowledge_entries` provides the stable `(knowledge_key, locale)` identity and active/archived state.
`knowledge_versions` provides monotonic per-entry version numbers, bounded structured content, lifecycle
state, approval actors, effective/expiry windows, and optional supersession metadata. Versions move through
`draft`, `in_review`, `approved`, `published`, `rejected`, and `archived` without in-place edits after
review submission. Scheduled publication is represented by `published` plus a future `effective_at`.

The customer-safe resolver uses trusted server time, exact locale, active entries, published status, and
inclusive effective/exclusive expiry checks. It deterministically selects the newest currently eligible
publication and never falls back to another locale or an unavailable lifecycle state.

## Authorization and audit

Existing cookie-backed PostgreSQL staff sessions and the central staff RBAC registry authorize staff API
operations. The request body cannot supply the actor. Administrators receive lifecycle permissions; other
roles receive only the read/history permissions assigned by the current role matrix. Every meaningful
mutation writes a compact `audit_events` row in the same transaction, attributed to the authenticated staff
principal. Full content, internal notes, secrets, and customer PII are excluded from summaries and the
customer projection.

## Interfaces

The staff API is implemented in the existing `server/app.js` router under `/api/staff/knowledge`. The
customer-safe gateway is an internal service method; P5-T01A does not add a public customer endpoint or
wire the LangGraph foundation to it. JSON compatibility mode fails closed rather than creating a second
knowledge store.

## P5-T06 consumer boundary

The P5-T06 repair-guidance subgraph is the first deterministic consumer of this gateway. It calls only
`getApprovedGuidance` with fixed internal guidance or safety-policy keys and exact locale/server time. It
does not perform semantic search, accept customer-controlled source identifiers, use the business Tool
Gateway, or treat missing content as permission to invent repair or safety instructions. No approved
production guidance corpus is seeded by P5-T06; synthetic published rows are used only in isolated tests.

## Validation

The shared Zod contract bounds fields and rejects unknown fields, HTML/script markup, unsafe URL schemes,
secret-like assignments, internal UUIDs, booking references, and oversized content. PostgreSQL constraints
and unique indexes enforce stable identity, version numbering, lifecycle values, time-window validity, and
audit summary shapes. Focused tests cover migration application, lifecycle visibility, locale behavior,
RBAC, actor attribution, audit events, expiry/archive hiding, and concurrent version allocation.
