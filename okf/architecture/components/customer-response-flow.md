---
type: Component
title: Customer Response Flow
description: P5-T07/P7-T07 deterministic disabled-by-default response renderer and PostgreSQL Outbox enqueue boundary for workflow and escalation follow-up directives.
resource: ../../../agent/src/response/flow.js
tags: [architecture, agent, customer-response, outbox, whatsapp, security]
status: draft
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:44:00Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/customer-response-flow.md
    title: P5-T07 customer response flow architecture and boundaries
  - id: response-contract
    resource: ../../../shared/contracts/customerResponse.js
    title: Strict customer response request, result, template, and Outbox command contracts
  - id: response-flow
    resource: ../../../agent/src/response/flow.js
    title: Deterministic workflow directive validation, stale checks, and response idempotency
  - id: templates
    resource: ../../../agent/src/response/templates.js
    title: Immutable English and Turkish fixed template registry
  - id: language-contract
    resource: ../../../shared/contracts/customerLanguage.js
    title: Canonical customer locale and language policy result contract
  - id: language-policy
    resource: ../../../agent/src/language/policy.js
    title: Deterministic locale resolution before response rendering
  - id: language-parity-test
    resource: ../../../agent/tests/language-behavior.test.js
    title: EN/TR response-template parity and locale-boundary tests
  - id: renderer
    resource: ../../../agent/src/response/render.js
    title: Bounded customer-safe response renderer
  - id: variables
    resource: ../../../agent/src/response/variables.js
    title: Workflow-specific safe variable projection and approved guidance resolution
  - id: config
    resource: ../../../agent/src/response/config.js
    title: Disabled-by-default customer response configuration bounds
  - id: outbox-service
    resource: ../../../server/services/customerResponseOutboxService.js
    title: Transactional PostgreSQL customer-response Outbox enqueue boundary
  - id: runtime
    resource: ../../../server/createRuntime.js
    title: JSON fail-closed and PostgreSQL runtime composition
  - id: agent-tests
    resource: ../../../agent/tests/customer-response.test.js
    title: Customer response template, rendering, stale, security, and idempotency tests
  - id: postgres-tests
    resource: ../../../server/tests/customer-response-outbox.test.js
    title: Isolated PostgreSQL concurrent Outbox replay verification
  - id: booking-flow
    resource: booking-conversation-flow.md
    title: P5-T04 booking directive authority
  - id: status-flow
    resource: status-conversation-flow.md
    title: P5-T05 public-status directive authority
  - id: guidance-flow
    resource: repair-guidance-flow.md
    title: P5-T06 approved-guidance directive authority
  - id: messaging
    resource: ../../../docs/architecture/messaging-persistence.md
    title: PostgreSQL messaging and Outbox persistence boundary
  - id: dispatcher
    resource: outbox-dispatcher.md
    title: Existing Outbox dispatcher and WhatsApp delivery boundary
  - id: adr-api
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted Core API source-of-truth boundary
  - id: adr-queue
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted Redis/BullMQ operational queue boundary
  - id: escalation-follow-up-doc
    resource: ../../../docs/architecture/escalation-pending-follow-up.md
    title: P7-T07 fixed escalation follow-up directive boundary
  - id: escalation-follow-up-contract
    resource: ../../../shared/contracts/escalationFollowUp.js
    title: P7-T07 strict follow-up contract
---

## Current status

P5-T07 adds a deterministic, model-free, disabled-by-default customer response boundary. It covers all
implemented booking, status, and repair-guidance directives with fixed `v1` templates in `en` and `tr`.
P7-T07 adds four fixed EN/TR escalation follow-up directives for server-owned reused-ticket state; it does
not add global routing or enable production delivery.
It returns strict internal results and queues no customer response unless an enabled Agent caller supplies
the authoritative PostgreSQL Outbox enqueue boundary. Requests require an approved resolved `en`/`tr`
locale and record `customer-language-policy-v1`; global production routing and live customer delivery remain
pending.

## Authority and boundaries

Workflow directives remain authoritative for their own facts. Booking confirmation requires a completed
authoritative booking projection and uses the Core API reference; status uses only the public status
projection; repair guidance uses only matching approved Knowledge Gateway content. The response flow does
not calculate business values, query business tables, call WAHA, call Telegram, invoke a model, or create
provider requests. The existing Outbox dispatcher and WhatsApp Adapter remain the only delivery path.

The Outbox service resolves the active conversation's WhatsApp identity server-side inside a transaction,
creates the canonical outbound message and Outbox row together, and binds them to a stable idempotency key.
It rejects cross-conversation or conflicting replays. Retry, lease, provider-acceptance, dead-letter,
reconciliation, and delivery state remain owned by the existing messaging infrastructure.

## Safety and privacy

The registry and renderer are immutable/code-controlled and reject unknown directives, templates,
variables, locales, markup, URLs, raw structured data, control characters, direction controls, oversized
content, and unsupported guidance. No response contract accepts a raw recipient, provider identifier,
credential, database URL, customer text as template instructions, or arbitrary metadata. Results omit the
rendered body and recipient. Customer-facing booking references and masked contact values are projected
only where the approved template permits them.

The registry also performs fail-closed EN/TR parity validation for directive keys, variable allow-lists,
workflow/security metadata, and compatible template versions. The flow rechecks workflow version before
rendering and does not enqueue stale directives. Stable response
keys contain only opaque workflow, template, and language-policy values, not PII or response text. The JSON compatibility
runtime fails closed for this PostgreSQL-only boundary. No migration or dependency was required.

## Verification status

The focused Agent tests cover both locales, the fixed registry, safe booking/status/guidance mappings,
authoritative completion gating, public-status enumeration resistance, approved-content matching, stale
directives, prompt-injection attempts, idempotency, provider isolation, and disabled-by-default behavior.
The PostgreSQL test uses a generated schema and verifies concurrent replay creates one canonical message
and one Outbox row when an explicit safe `TEST_DATABASE_URL` is available. Production routing, live
WhatsApp delivery, and a production approved-content corpus are not claimed by this component.

## BookAi customer channel adaptation

BookAi Telegram requests and queue commands require a persisted source turn. The response flow keeps fixed template rendering and legacy WhatsApp idempotency stable; Telegram response identity includes exact channel/conversation/source-turn. Replay also matches original source and consent epoch in durable canonical metadata; local-run linkage checks source and channel. PostgreSQL resolves the trusted conversation channel and exact grant epoch from every source membership, adds that epoch to canonical message metadata, and persists one local run. No caller can choose a different recipient.
