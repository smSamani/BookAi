---
type: Component
title: Bounded Intent Classifier
description: P5-T03 stateless classifier boundary for finalized NormalizedTurn inputs, strict five-intent results, deterministic rules, safe provider fallback, and synthetic evaluation.
resource: ../../../agent/src/classification/classifier.js
tags: [architecture, agent, classifier, multimodal, security, evaluation]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:15:00Z
sources:
  - id: classifier
    resource: ../../../agent/src/classification/classifier.js
    title: Standalone bounded classifier orchestration and safe fallback
  - id: projection
    resource: ../../../agent/src/classification/projection.js
    title: NormalizedTurn privacy projection and deterministic bounds
  - id: rules
    resource: ../../../agent/src/classification/rules.js
    title: Narrow English/Turkish rule layer and prompt-injection detection
  - id: language-policy
    resource: ../../../agent/src/language/policy.js
    title: Resolved conversation locale used as a bounded classifier hint
  - id: provider
    resource: ../../../agent/src/classification/provider.js
    title: Strict provider boundary and deterministic fake provider
  - id: policy
    resource: ../../../agent/src/classification/policy.js
    title: Versioned no-tools classifier policy
  - id: config
    resource: ../../../agent/src/classification/config.js
    title: Disabled-by-default classifier configuration
  - id: shared-contract
    resource: ../../../shared/contracts/intentClassification.js
    title: Strict input, provider, result, and five-intent contracts
  - id: normalized-turn
    resource: ../../../shared/contracts/multimodal.js
    title: P5-T01B/P5-T01D NormalizedTurn source contract
  - id: evaluation
    resource: ../../../agent/src/classification/evaluation.js
    title: Offline per-class and safety metric calculation
  - id: classifier-tests
    resource: ../../../agent/tests/intent-classifier.test.js
    title: Contract, projection, rule, provider, injection, multimodal, and logging tests
  - id: evaluation-tests
    resource: ../../../agent/tests/intent-classifier-evaluation.test.js
    title: Synthetic dataset and deterministic evaluation tests
  - id: unknown-answer-policy
    resource: ../../../docs/architecture/unknown-answer-policy.md
    title: P7-T02 consumer of bounded classifier reason evidence
  - id: architecture-doc
    resource: ../../../docs/architecture/intent-classifier.md
    title: P5-T03 classifier architecture and deferred boundaries
  - id: agent-foundation
    resource: ../../../agent/src/graph/graph.js
    title: Existing production-disabled LangGraph foundation
  - id: tool-gateway
    resource: ../../../agent/src/tools/gateway.js
    title: Existing P5-T02 Tool Gateway, not invoked by the classifier
  - id: adr-agent
    resource: ../../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted separate Agent runtime boundary
  - id: adr-langgraph
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted explicit LangGraph StateGraph direction
  - id: adr-langsmith
    resource: ../../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted observability privacy boundary
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: P5-T03 intent-classifier requirements
---

## Current status

P5-T03 is implemented as a stateless, disabled-by-default classifier foundation. It accepts only a
validated finalized `NormalizedTurn`, projects bounded safe ordered content, applies a narrow deterministic
English/Turkish rule layer, and returns one strict result from `booking`, `status`, `repair_guidance`, `human_help`,
or `unknown`. The rule layer also emits bounded frustration, safety, security, unsupported, malformed, and
insufficient-signal evidence for the separate P7-T02 policy; it does not create tickets. The synthetic suite
contains 100 examples and reports complete per-class metrics, 100%
injection compliance, and zero unsafe route escapes.

## Boundaries

Raw provider/media data, channel identities, phone numbers, addresses, secrets, filenames, URLs, and
unrelated database values do not enter the classifier input. Generated voice transcripts and image
descriptions are marked untrusted; quarantined or unusable results are ignored. Documents are represented by
a generic metadata marker and are not parsed. Reply references do not determine intent. No media processing,
Core API access, database access, Tool Gateway call, Outbox write, booking, status lookup, knowledge
retrieval, customer response, or production LangGraph registration exists.

## Provider and policy state

The provider interface validates bounded structured output, supports timeout/abort, and rejects tool calls,
extra fields, unapproved intents, and free-form reasoning. A deterministic fake provider supports offline
tests. No approved production model adapter or live provider call exists. Classifier and policy versions are
recorded in results; no migration or persistence was needed. Model/provider selection, calibration, durable
classification storage, graph routing, and customer-facing behavior remain open for later tasks.

## Configuration

`INTENT_CLASSIFIER_ENABLED` and `INTENT_CLASSIFIER_MODEL_ENABLED` default to `false`. Threshold, ambiguity
margin, timeout, input length, part count, and supported-language bounds are validated in
`agent/src/classification/config.js`. Unsupported languages safely return `unknown`; current deterministic
rules include a bounded EN/TR phrase set. The P6-T07 resolved locale is a hint only; it is not intent or
business authority. The taxonomy remains unchanged and no provider is added.

## Verification

Focused classifier and evaluation tests pass with zero skips. The aggregate and Agent regression, build,
lint, audits, and OKF validation are run as part of the P5-T03 completion gate. No production model
credentials, customer data, or external model traffic is used.

BookAi adds the [OpenAI Agents SDK routing foundation](openai-agents-sdk-router.md). Hard policy outcomes (security boundary, injection, unusable/empty/malformed content) do not reach a model. The legacy deterministic classifier is reused by the SDK route boundary; no production worker has been added.
