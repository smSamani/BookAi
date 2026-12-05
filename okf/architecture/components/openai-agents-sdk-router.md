---
type: Component
title: OpenAI Agents SDK routing foundation
description: Explicit SDK Agent and Runner, strict bounded intent decisions, trusted eligibility gate and no direct side effects.
resource: ../../../agent/src/orchestration/bookAiTurnRouter.js
tags: [architecture, agent, orchestration, privacy]
status: draft
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:15:00Z
sources:
  - id: sdk-provider
    resource: ../../../agent/src/orchestration/agentsSdk.js
    title: Official Agents SDK model adapter and runner
  - id: turn-router
    resource: ../../../agent/src/orchestration/bookAiTurnRouter.js
    title: Normalized turn and trusted eligibility boundary
  - id: classifier
    resource: ../../../agent/src/classification/classifier.js
    title: Deterministic rules and fail-closed provider fallback
  - id: sdk-tests
    resource: ../../../agent/tests/agents-sdk-router.test.js
    title: Synthetic explicit model tests through actual SDK Runner
  - id: adr-013
    resource: ../../../docs/architecture/decisions/ADR-013-openai-agents-sdk-orchestration.md
    title: Accepted SDK migration direction
---

BookAi's target primary orchestration uses the official Agents SDK. The imported standalone LangGraph workflows remain legacy modules until their business-state and persistence contracts can be migrated without regression.

The SDK provider accepts a bounded projected intent input and reapplies classifier text redaction and sends only language and content parts without provenance IDs. An explicit Model implementation must be supplied; there is no default-provider fallback. The fixed Agent has zero tools and handoffs and strict two-field structured output. A Runner executes at most one turn with tracing disabled and sensitive tracing excluded. No SDK session or model-controlled state is persisted.

The turn router requires an application-owned eligibility loader returning the exact conversation ID, consent and automation permission. Missing, mismatched, withdrawn or paused data blocks before classification. Deterministic rules have precedence, and security-boundary, malformed and unusable-content outcomes cannot fall through to a model. Unknown or invalid model decisions degrade to the existing unknown/clarification boundary. This module does not create bookings, persist consent, handle escalations, send traffic or register a worker. Durable integration and consent management are pending.

The direct SDK tests use a synthetic Model and the real Runner; no network model or tracing calls are authorized. Official @openai/agents-core dependency pin 0.21.0 is required by current audit evidence; revalidate before upgrading.
