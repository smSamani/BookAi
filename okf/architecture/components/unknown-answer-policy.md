---
type: Architecture Component
title: Unknown-Answer Policy
description: P7-T02 deterministic escalation eligibility policy between trusted Agent evidence and the P7-T01 ticket service.
resource: ../../../agent/src/policies/unknownAnswerPolicy.js
tags: [architecture, component, agent, escalation, phase-7, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T14:34:38Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/unknown-answer-policy.md
    title: P7-T02 policy boundary, decision table, and deferred task boundaries
  - id: policy-contract
    resource: ../../../shared/contracts/unknownAnswerPolicy.js
    title: Strict versioned policy input, result, and orchestration contracts
  - id: policy-implementation
    resource: ../../../agent/src/policies/unknownAnswerPolicy.js
    title: Deterministic supported, unknown, human-help, guidance, and security policy decisions
  - id: escalation-orchestration
    resource: ../../../server/services/unknownAnswerEscalationService.js
    title: Server-owned P7-T01 ticket creation boundary and safe failure handling
  - id: classifier
    resource: ../../../agent/src/classification/rules.js
    title: Structured reason evidence for ambiguity, frustration, safety, security, and unsupported input
  - id: ticket-service
    resource: ../../../server/services/escalationService.js
    title: P7-T01 server-owned pending ticket creation and infrastructure idempotency
  - id: policy-tests
    resource: ../../../agent/tests/unknown-answer-policy.test.js
    title: Strict policy contract and eligibility tests
  - id: orchestration-tests
    resource: ../../../server/tests/unknown-answer-escalation.test.js
    title: Policy-to-ticket orchestration and boundary tests
  - id: postgres-tests
    resource: ../../../server/tests/unknown-answer-escalation-postgres.integration.test.js
    title: Isolated PostgreSQL ticket creation, replay, ownership, and policy boundary tests
  - id: deduplication-doc
    resource: ../../../docs/architecture/ticket-deduplication.md
    title: P7-T03 active-ticket deduplication boundary consumed after policy evaluation
  - id: deduplication-service
    resource: ../../../server/services/ticketDeduplicationService.js
    title: P7-T03 policy-to-persistence deduplication result service
  - id: p7-foundation
    resource: ../../../docs/architecture/escalation-state-machine.md
    title: P7-T01 durable ticket foundation consumed by the policy
  - id: follow-up-doc
    resource: ../../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 reused-ticket pending follow-up boundary
  - id: follow-up-service
    resource: ../../../server/services/escalationPendingFollowUpService.js
    title: Server-owned read-only follow-up directive projection
  - id: follow-up-contract
    resource: ../../../shared/contracts/escalationFollowUp.js
    title: Strict escalation-follow-up-v1 result contract
  - id: follow-up-tests
    resource: ../../../server/tests/escalation-pending-follow-up.test.js
    title: P7-T07 lifecycle, ownership, and no-mutation tests
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 7 unknown-answer policy task and acceptance boundary
---

## Current status

P7-T02 is complete as a deterministic, versioned policy foundation. It distinguishes supported booking,
status, and approved guidance from explicit human requests, trusted unsupported questions, ambiguity,
noise, security boundaries, and untrusted generated-only evidence. Phase 7 acceptance is complete after
P7-T09; dashboard UI remains outside this component.

## Authority and boundaries

The policy consumes the strict P5-T03 classifier result and trusted P5-T06 guidance metadata. It does not
inspect raw text, execute tools, route the global graph, or create customer messages. Escalation creation is
server-owned and delegates either exact P7-T01 creation or the separate P7-T03 active-ticket deduplication
operation when an opaque server fingerprint is available. Exact infrastructure retries and semantic reuse
remain separate, bounded behaviors.

## Verification

Unit, orchestration, and isolated PostgreSQL tests cover strictness, English/Turkish parity, supported and
unknown decisions, explicit human handling, guidance fallback, security/prompt-injection rejection,
non-blocking completion, P7-T01 replay/ownership, P7-T03 handoff, and the absence of Telegram or later Phase
7 behavior. P7-T07 separately verifies that only a P7-T03 reused result can produce a read-only pending or
delivery-in-progress directive; new ticket creation, unrelated turns, and terminal states do not render
follow-up copy.
