---
type: Component
title: Repair Guidance Flow
description: Disabled-by-default deterministic safety-aware repair guidance subgraph over finalized multimodal turns and the approved Knowledge Gateway.
resource: ../../../agent/src/guidance/workflow.js
tags: [architecture, agent, guidance, safety, multimodal, knowledge]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T08:17:36Z
sources:
  - id: guidance-workflow
    resource: ../../../agent/src/guidance/workflow.js
    title: P5-T06 deterministic repair-guidance StateGraph and lifecycle
  - id: guidance-contract
    resource: ../../../shared/contracts/repairGuidance.js
    title: Strict repair-guidance state, plan, evidence, and directive contracts
  - id: guidance-input
    resource: ../../../agent/src/guidance/input.js
    title: Normalized-turn projection, evidence trust, safety detection, and redaction
  - id: guidance-state
    resource: ../../../agent/src/guidance/state.js
    title: Bounded state creation, correction, cancellation, expiry, and escalation helpers
  - id: guidance-knowledge
    resource: ../../../agent/src/guidance/knowledge.js
    title: Fixed-key approved Knowledge Gateway query and source validation
  - id: guidance-config
    resource: ../../../agent/src/guidance/config.js
    title: Disabled-by-default repair-guidance configuration bounds
  - id: guidance-tests
    resource: ../../../agent/tests/guidance-flow.test.js
    title: Repair-guidance contract, lifecycle, safety, security, and checkpoint tests
  - id: guidance-postgres-tests
    resource: ../../../agent/tests/guidance-flow-postgres.integration.test.js
    title: Isolated PostgreSQL Knowledge Gateway and checkpoint integration test
  - id: architecture-doc
    resource: ../../../docs/architecture/repair-guidance-flow.md
    title: P5-T06 repair-guidance architecture and verification boundary
  - id: normalized-turn
    resource: ../../../shared/contracts/multimodal.js
    title: Finalized normalized multimodal turn contract
  - id: knowledge-service
    resource: ../../../server/services/knowledgeService.js
    title: P5-T01A approved guidance gateway implementation
  - id: knowledge-contract
    resource: ../../../shared/contracts/knowledge.js
    title: Approved guidance and structured policy response contract
  - id: foundation
    resource: ../../../agent/src/graph/version.js
    title: Separate Agent checkpoint namespace registry
  - id: adr-langgraph
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted explicit StateGraph direction
  - id: adr-agent-runtime
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted separate Agent runtime boundary
---

## Current status

P5-T06 is implemented as a deterministic, model-free, disabled-by-default subgraph. It accepts only a
trusted `repair_guidance` intent or explicit internal invocation, consumes a finalized `NormalizedTurn`,
and returns strict internal directives. It is not registered in global production routing and does not send
customer messages.

## Authority and safety

Only P5-T01A's exact-key `getApprovedGuidance({ knowledgeKey, locale, now })` operation is used. The flow
does not use the P5-T02 business Tool Gateway, Core API repositories, direct PostgreSQL business access,
pricing, booking, status, or channel adapters. Fixed guidance and policy keys prevent customer-controlled
source selection. Urgent safety suppresses routine guidance and falls back to a directive-only escalation
when no approved safety policy is published.

## State and privacy

State is bounded, source-attributable, correction-aware, expiry-aware, language-scoped, and checkpointed
under `ifixnow.guidance.v1`. The transient input projection retains only opaque reply references and safe
document MIME/size metadata in addition to bounded authored/generated evidence; generated observations
cannot select a guidance scope or Knowledge Gateway key. Raw media/provider payloads, PII, secrets,
filenames, paths, failed media results, and private reasoning are excluded. Guidance plans contain
approved source metadata and content-field selectors rather than generated prose or diagnosis.

P6-T07 supplies an exact resolved `en`/`tr` locale to this projection. Retrieval remains exact-locale;
an unavailable locale is not machine-translated or silently replaced with another locale.

## Pending boundary

No approved production guidance corpus is seeded. Model/provider selection, semantic retrieval, global
Agent routing, human escalation tickets, WhatsApp/Telegram delivery, and production response activation
remain pending. P5-T07 now provides the separate fixed-template renderer and approved-content boundary for
future integration, but this flow does not invoke it. No migration or dependency was added for this boundary.
