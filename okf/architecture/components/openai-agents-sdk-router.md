---
type: Component
title: OpenAI Agents SDK routing foundation
description: Explicit SDK Agent and Runner, strict bounded intent decisions, trusted eligibility gate and no direct side effects.
resource: ../../../agent/src/orchestration/bookAiTurnRouter.js
tags: [architecture, agent, orchestration, privacy]
status: draft
generated:
  by: openai/gpt-6.2
  at: 2026-12-07T00:00:00Z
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
  - id: durable-fixture
    resource: ../../../server/services/bookAiTurnProcessor.js
    title: Persisted fixture consumer
  - id: exact-booking-authorization
    resource: ../../../server/db/migrations/0028_bookai_booking_authorization.sql
    title: Exact durable reservation before Core and audited recovery
  - id: fixture-runbook
    resource: ../../../docs/delivery/bookai-fixture-runbook.md
    title: Isolated Cloud fixture startup, cleanup and verification
  - id: fixture-worker
    resource: ../../../server/workers/bookAiFixtureWorker.js
    title: Non-overlapping fixture consumer lifecycle
  - id: runtime-scenario
    resource: ../../../server/tests/bookai-fixture-runtime.test.js
    title: Real local HTTP, Redis and PostgreSQL fixture restart
  - id: workflow-migration
    resource: ../../../server/db/migrations/0026_bookai_agent_workflow_state.sql
    title: Scoped workflow and per-turn checkpoints
  - id: scenario
    resource: ../../../server/tests/telegram-customer-ingress.test.js
    title: Local Core and Telegram orchestration scenario
  - id: memory-service
    resource: ../../../server/services/bookAiConversationMemory.js
    title: Scope-checked local episodic retrieval and expiry maintenance
  - id: memory-context-builder
    resource: ../../../agent/src/orchestration/conversationMemory.js
    title: Concept embeddings, RRF ranking and bounded context projection
  - id: memory-index
    resource: ../../../server/db/migrations/0037_bookai_conversation_memory.sql
    title: Derived vector cache with invalidation triggers
  - id: memory-context-assessment
    resource: ../../../docs/architecture/memory-context-comparison.md
    title: Comparative source audit of scope, workflow memory and episodic retrieval
  - id: adr-013
    resource: ../../../docs/architecture/decisions/ADR-013-openai-agents-sdk-orchestration.md
    title: Accepted SDK migration direction
---

BookAi's target primary orchestration uses the official Agents SDK. The imported standalone LangGraph workflows remain legacy modules until their business-state and persistence contracts can be migrated without regression.

The SDK provider accepts a bounded projected intent input and reapplies classifier text redaction and sends only language and content parts without provenance IDs. An explicit Model implementation must be supplied; there is no default-provider fallback. The fixed Agent has zero tools and handoffs and strict two-field structured output. A Runner executes at most one turn with tracing disabled and sensitive tracing excluded. No SDK session or model-controlled state is persisted.

The turn router requires an application-owned eligibility loader returning the exact conversation ID, consent and automation permission. Missing, mismatched, withdrawn or paused data blocks before classification. Deterministic rules have precedence, and security-boundary, malformed and unusable-content outcomes cannot fall through to a model. Unknown or invalid model decisions degrade to the existing unknown/clarification boundary. This module does not create bookings, persist consent, handle escalations, send traffic or register a worker. The fixture consumer below integrates durable consent and Core API workflows; the router remains side-effect free.

The direct SDK tests use a synthetic Model and the real Runner; no network model or tracing calls are authorized. Official @openai/agents-core dependency pin 0.21.0 is required by current audit evidence; revalidate before upgrading.

## Durable fixture turn consumer (M3a)

The fixture-only `server/services/bookAiTurnProcessor.js` consumes finalized customer Telegram turns in the generated test schema. A bounded scan and per-conversation advisory lock serialize ready turns. Migration 0026 persists immutable per-turn route decisions, exact response checkpoints and at most three attempts; domain workflow state is keyed by conversation, consent epoch and workflow type. Booking, status and guidance call existing deterministic transition functions directly, **not** a LangGraph graph. The SDK supplies only bounded classification; Core API tools and approved knowledge retain authority. Legacy standalone Graph exports remain for backward compatibility, not in the new execution path.

Every member of a turn must belong to the current Telegram consent grant and active conversation. Booking creation requires the existing deterministic confirmation plus the exact reviewed workflow version accepted by the mock provider, with all confirmation membership sequences later than the accepted review. Consent and conversation row locks serialize booking and ticket submission against changes; a submission already accepted cannot be undone by a later withdrawal. A persisted route and language policy cannot be reclassified after failure. The state and exact directive checkpoint are committed atomically; a submitted response is recognized from the exact completed response run and matching canonical Outbox. An unsent escalation checkpoint alone may refresh to the current operator ticket version; already submitted messages are never replaced. Stable Core idempotency permits retry when Core accepted booking but the checkpoint failed. Operator dispatch checks source eligibility before loading text and immediately before mock provider submission. Human and unsupported guidance escalation use durable tickets while the guidance safety response stays intact.

The real isolated PostgreSQL and local authenticated Core API fixture scenario covers normal and premature confirmation, crash before/after Outbox and after Core acceptance, changing model decisions during retries, synthetic guidance and human escalation, and pause. No ambient model, provider, credentials, production scheduler or deployment. The fixture runtime starts the consumer explicitly via programmatic `startBookAiFixture` only with isolated customer Telegram, enabled turn assembly and Outbox configuration. A non-overlapping bounded scan uses PostgreSQL as the durable work source, independent of wake loss. Runtime shutdown drains the in-flight scan before its dependencies close; concurrent shutdown calls share the same promise. The full test uses real Redis, generated PostgreSQL schema, local HTTP, mocked Telegram/SDK, and restarts the runtime with the same persisted workflow. Health exposes only bounded counts, not prompts or provider errors. No environment-only activation. Migration 0027 extends the scope to automation generation, invalidating old work after human takeover; see [staff dashboard](staff-dashboard.md). Permanent failed-turn recovery, production enrollment, and reconciliation with legacy draft lifecycle remain open.


M5: the existing 24-hour booking draft inactivity rule is enforced by the SDK fixture processor; a status interruption does not erase a current booking draft. A genuinely fresh/expired draft starts with a new workflow identity. Classification time cannot authorize a delayed Core write. Migration 0028 persists an exact reviewed operation reservation (including a request digest, scope and stable Core idempotency key) before first Core submission; current expiry and exact review delivery are checked before reservation and current consent/automation generation is rechecked for every submission. Only a previously reserved exact operation reuses its original evaluation timestamp after a crash. An unresolved reservation fences new automatic work across consent epochs until staff explicitly acknowledge Core outcome review on audited release. No automated new booking on uncertain previous outcome. Legacy draft lifecycle table/service reconciliation and retention policy remain separate from the new scoped fixture checkpoint store.

## M12 booking hold correction

Unknown Core reservation outcomes remain conservatively fenced per channel identity, not only per conversation. Eligible later turns bypass the SDK model and booking tools and use the existing fixed support follow-up with deduplicated ticket per reservation/current consent and generation. Migration 0033 stores exact staff review evidence and protects linked Core ledger entries. Release refuses every unresolved reservation; no blanket acknowledgment. See PROJECT_PROGRESS.md and staff-dashboard.md.

M13: Core submission remains bounded (default 10s; allowed 0.5–60s), proof locks held through submission. Competing transaction-local lock timeout is 12s; timeout rolls back/defer and never bypasses consent checks. Fixture worker emits only fixed sanitized phase labels on deferred errors.

M14: exact noncreation requires immutable Core fence (0035), not absence. Legacy workflow context registration and temporary switch CAS serialize missing context creation using the owning conversation row; independent of active SDK routing. Configured Core booking gateway deadline in fixture must be below 12s competing lock wait.

M15: staff pause/review/release advances automation generation; the old failed workflow is historical, and a bare repeated confirmation starts fresh intake without Core submission or a new authorization marker. The exact key fence is also checked before reservation as defense in depth; Core retains final authority. A new booking requires a newly delivered review and a new authored confirmation. Actual fixture scenario verifies noncreation/release and distinct new key.

M16 (separately owner-authorized test only): the explicit supervised BookAiTestbot polling harness forwards one paired private text chat to the same fixture ingress. It verifies bot identity, preserves the runtime's generated schema and mock Model/Core, and uses the real Bot API only for verified dedicated test transport. Default mock paths and all consent, confirmation and Outbox fences stay unchanged. See the fixture runbook for token handling, session expiry and shutdown. No production activation.

M18: explicit owner-selected Gemini fixture mode supplies a native Gemini Model to the existing official SDK runner; Flash-Lite classification and Flash conversation-choice use a shared budget, fixed origin and credential-only standby (not quota hopping). Fresh fixture disclosure/consent, projected fictional text, no contact-field inference, fixed multilingual non-authoritative replies and exact durable per-turn Outbox checkpoint. Booking authority/confirmation and Core remain unchanged. See runbook; no production or free-form domain reply.

## Current context maturity

M20 adds a local scoped conversation memory service alongside durable workflow fields. Prior eligible text evidence is selected only within the current consent and automation scope. A 30-day / 400-message limit, explicit reply precedence, bounded recent excerpt, topic vectors, lexical/semantic RRF, native optional pgvector/pg_trgm, and exact workflow evidence links are implemented. Only explicitly allow-listed local fixture models receive bounded fixed service concepts and workflow codes; all external or unknown providers receive no historical memory. Missing/ambiguous reply context or unavailable memory on a reply causes fixed local clarification; a reply-anchored booking confirmation must match the accepted review. Explicit recall requests use deterministic topic recap. Existing booking authorization and Core rules never read memory as authority. See [memory architecture](../../../docs/architecture/memory-context-comparison.md).
