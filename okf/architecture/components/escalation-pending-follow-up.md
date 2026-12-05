---
type: Architecture Component
title: Escalation Pending Follow-up
description: P7-T07 read-only customer-facing interpretation of reused escalation tickets with fixed EN/TR response directives.
resource: ../../../server/services/escalationPendingFollowUpService.js
tags: [architecture, component, escalation, follow-up, customer-response, phase-7, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 pending follow-up boundary and lifecycle mapping
  - id: follow-up-service
    resource: ../../../server/services/escalationPendingFollowUpService.js
    title: Server-owned ticket-state read and follow-up directive service
  - id: follow-up-contract
    resource: ../../../shared/contracts/escalationFollowUp.js
    title: Strict escalation-follow-up-v1 input, directive, and result contracts
  - id: response-helper
    resource: ../../../agent/src/escalation/pendingFollowUp.js
    title: Existing customer-response request adapter for follow-up directives
  - id: response-flow
    resource: ../../../agent/src/response/flow.js
    title: Fixed-template customer response renderer and Outbox boundary
  - id: response-templates
    resource: ../../../agent/src/response/templates.js
    title: EN/TR escalation follow-up response templates
  - id: follow-up-unit-tests
    resource: ../../../server/tests/escalation-pending-follow-up.test.js
    title: P7-T07 lifecycle, contract, security, and mutation tests
  - id: follow-up-postgres-tests
    resource: ../../../server/tests/escalation-pending-follow-up-postgres.integration.test.js
    title: P7-T07 isolated PostgreSQL reuse, restart, locale, and ownership tests
  - id: follow-up-agent-tests
    resource: ../../../agent/tests/escalation-pending-follow-up.test.js
    title: P7-T07 fixed-template, parity, and response-idempotency tests
  - id: ticket-dedup-tests
    resource: ../../../server/tests/ticket-deduplication.test.js
    title: P7-T03 new-ticket-only notification scheduling regression
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 7 pending follow-up task and acceptance criteria
---

## Current status

P7-T07 is complete as a read-only follow-up decision boundary. Phase 7 acceptance is complete after P7-T09;
dashboard UI is not implemented. Customer-facing production routing remains disabled by the existing
response-flow configuration; P7-T08 is a separate disabled-by-default time-policy boundary.

## Boundary

P7-T03 remains the only semantic ticket deduplication owner. This component accepts only its server-generated
reused result, reads the conversation-owned ticket through P7-T01, and maps the current lifecycle state to a
fixed response directive. It does not create tickets, reschedule P7-T04 notifications, mutate ticket state,
read admin answer text, or create P7-T06 delivery work.

Active states map to `pending_follow_up` for `pending`/`notified` and `answer_delivery_in_progress` for
`answered`/`delivery_pending`. Completed, cancelled, expired, and failed tickets produce no active pending
directive. `failed` is not a P7-T03 active deduplication state.

## Response boundary

`escalation-follow-up-v1` adds four fixed EN/TR response keys to the existing customer-response registry:
processing, admin-pending, answer-processing, and answer-delivery-pending. The response helper passes the
directive through `customerResponseFlow`, which preserves existing version checks, Outbox idempotency, and
server-side recipient resolution. Ticket UUIDs, customer questions, answer text, and provider identifiers do
not appear in customer text.

## Evidence

Unit tests cover all lifecycle states, strict input, locale parity, no timing promises, terminal handling,
replay idempotency, cross-conversation rejection, and no lifecycle mutation. Isolated PostgreSQL tests cover
real P7-T03 reuse, restart-safe state reads, state-version preservation, locale selection, and ownership.
P7-T08 separately verifies policy time boundaries, durable reminder occurrences, expiry state-machine use,
and restart/concurrency behavior.
