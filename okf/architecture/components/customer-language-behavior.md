---
type: Component
title: Customer Language Behavior
description: P6-T07 deterministic English/Turkish language policy, conversation persistence, and approved response-template parity boundary.
resource: ../../../agent/src/language/policy.js
tags: [architecture, agent, phase-6, language, localization, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-09T15:57:50Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/customer-language-behavior.md
    title: P6-T07 language policy and localization boundary
  - id: language-contract
    resource: ../../../shared/contracts/customerLanguage.js
    title: Canonical locale, policy input/result, and conversation-state contracts
  - id: language-policy
    resource: ../../../agent/src/language/policy.js
    title: Bounded deterministic English/Turkish language policy
  - id: language-service
    resource: ../../../server/services/conversationLanguageService.js
    title: Conversation-scoped language resolution and compare-and-set persistence
  - id: conversation-repository
    resource: ../../../server/repositories/postgres/postgresConversationRepository.js
    title: PostgreSQL conversation language compare-and-set update
  - id: response-templates
    resource: ../../../agent/src/response/templates.js
    title: Immutable localized response registry and parity validation
  - id: response-flow
    resource: ../../../agent/src/response/flow.js
    title: Locale and language-policy version enforcement at response boundary
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: Runtime service-bundle exposure for conversation language resolution
  - id: language-tests
    resource: ../../../agent/tests/language-behavior.test.js
    title: Language policy, routing, Unicode, and template parity tests
  - id: phase6-acceptance-closure
    resource: ../../../docs/architecture/phase6-acceptance-closure.md
    title: Phase 6 acceptance matrix and disposable PostgreSQL closure evidence
  - id: postgres-tests
    resource: ../../../server/tests/conversation-language-postgres.integration.test.js
    title: Isolated PostgreSQL language persistence and concurrency tests
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: P6-T07 language behavior requirements
---

## Current status

P6-T07 is implemented as a deterministic, bounded English/Turkish presentation policy. It persists the
resolved locale at conversation scope with PostgreSQL compare-and-set semantics, projects it into supported
turn/workflow boundaries, extends only bounded Turkish intent phrases, and validates the existing immutable
39-key-per-locale customer-response registry for structural parity. Translation providers, arbitrary locales,
frontend localization, global routing, and Phase 7 remain outside this component.

## Authority and privacy

The policy does not own booking, status, guidance, pricing, service-area, extraction, or confirmation facts.
Conversation locale is not duplicated in booking drafts and does not change their version or business state.
The policy result contains no customer text or PII. The response renderer remains the only approved localized
customer-response boundary and still queues through the existing PostgreSQL Outbox service when explicitly
enabled by a caller.

## Verification status

Focused language and regression tests cover canonical locale rejection, explicit switching, neutral-token
stability, mixed/unsupported input, Turkish Unicode, resolved-locale projections, template parity, and
conversation isolation. The PostgreSQL suite uses the repository's generated-schema safety helper against
an isolated local `TEST_DATABASE_URL`. The separate Phase 6 acceptance audit is complete; see the closure
record for the five-criterion evidence and the remaining Phase 7 boundary.
