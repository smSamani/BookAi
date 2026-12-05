# Architecture

- [system-overview.md](system-overview.md) — the whole system in one picture, and how the two halves talk.

## Architecture decisions

- [docs/architecture/decisions/README.md](../../docs/architecture/decisions/README.md) — accepted ADRs
  and the ADR convention.

## Shared contracts

- [docs/architecture/contracts/README.md](../../docs/architecture/contracts/README.md) — accepted
  conceptual contracts for future messaging, Agent tools, booking drafts, errors, escalation, and health.

## Delivery

- [docs/delivery/README.md](../../docs/delivery/README.md) — accepted delivery baseline for
  environments, configuration, deployment topology, CI/CD, migrations, backups, rollout, rollback,
  incidents, and readiness gates. Runtime implementation is pending.

## Components

- [components/frontend-app.md](components/frontend-app.md) — the React SPA shell, routing, and state contexts.
- [components/booking-flow.md](components/booking-flow.md) — the 3-step booking wizard and success screen.
- [components/staff-dashboard.md](components/staff-dashboard.md) — the permission-filtered admin, technician and AI Operations dashboard.
- [components/backend-api-server.md](components/backend-api-server.md) — the `server/app.js` HTTP router and its services.
- [components/booking-store.md](components/booking-store.md) — booking persistence (JSON file adapter).
- [components/messaging-persistence.md](components/messaging-persistence.md) — implemented PostgreSQL messaging tables, repository boundary, and Outbox authority.
- [components/conversation-ordering.md](components/conversation-ordering.md) — P4-T08 PostgreSQL-authoritative conversation batching, lock, debounce, and queue boundary.
- [components/agent-foundation.md](components/agent-foundation.md) — P5-T01 deterministic LangGraph foundation, safe batch boundary, and PostgreSQL checkpoints.
- [components/agent-tool-gateway.md](components/agent-tool-gateway.md) — P5-T02 fixed typed customer-safe
  Tool Gateway, trusted context, service scopes, and Core API authority.
- [components/intent-classifier.md](components/intent-classifier.md) — P5-T03 bounded normalized-turn
  projection, deterministic intent rules, safe provider boundary, and offline evaluation.
- [components/booking-conversation-flow.md](components/booking-conversation-flow.md) — P5-T04 deterministic
  booking state machine, typed Tool Gateway orchestration, confirmation, and checkpoint boundary.
- [components/status-conversation-flow.md](components/status-conversation-flow.md) — P5-T05 deterministic
  public-status lookup state machine, exact-reference validation, safe directives, and separate checkpoints.
- [components/repair-guidance-flow.md](components/repair-guidance-flow.md) — P5-T06 deterministic safety-aware
  repair-guidance subgraph, multimodal evidence projection, approved Knowledge Gateway boundary, and safe directives.
- [components/customer-response-flow.md](components/customer-response-flow.md) — P5-T07 deterministic
  fixed-template customer response boundary, safe variable projection, stale checks, and PostgreSQL Outbox enqueue.
- [components/required-field-engine.md](components/required-field-engine.md) — P6-T01 deterministic
  booking required-field registry, strict context/result contracts, dependency blocking, and P5-T04 parity adapter.
- [components/structured-booking-extraction.md](components/structured-booking-extraction.md) — P6-T02 bounded
  deterministic candidate extraction, evidence precedence, multimodal provenance, and correction evidence without authority.
- [components/booking-draft-persistence.md](components/booking-draft-persistence.md) — P6-T03 PostgreSQL-
  authoritative draft record, conversation ownership, optimistic concurrency, restart resume, and expiry.
- [components/booking-correction-recalculation.md](components/booking-correction-recalculation.md) — P6-T04
  validated correction application, immutable dependency invalidation, stale authority/review/confirmation,
  and P6-T01 re-evaluation.
- [components/booking-draft-lifecycle.md](components/booking-draft-lifecycle.md) — P6-T05 PostgreSQL-
  authoritative pause, resume, cancel, restart, expiry, and lifecycle idempotency boundary.
- [components/temporary-intent-switching.md](components/temporary-intent-switching.md) — P6-T06 bounded
  conversation context that preserves one booking draft during a temporary status workflow.
- [components/customer-language-behavior.md](components/customer-language-behavior.md) — P6-T07 bounded
  English/Turkish language policy, conversation persistence, and localized response parity.
- [components/escalation-state-machine.md](components/escalation-state-machine.md) — P7-T01 PostgreSQL-
  authoritative escalation ticket contract, immutable lifecycle, ownership, concurrency, and idempotency.
- [components/unknown-answer-policy.md](components/unknown-answer-policy.md) — P7-T02 deterministic
  unknown-answer eligibility, clarification boundary, trusted guidance mapping, and P7-T01 creation handoff.
- [components/ticket-deduplication.md](components/ticket-deduplication.md) — P7-T03 deterministic
  active-ticket reuse, server-produced opaque question fingerprints, and PostgreSQL uniqueness/concurrency.
- [components/telegram-escalation-notification.md](components/telegram-escalation-notification.md) — P7-T04
  disabled-by-default Telegram ticket notification intent, queue worker, bounded retry, and state correlation.
- [components/telegram-admin-reply-correlation.md](components/telegram-admin-reply-correlation.md) — P7-T05
  exact sent-notification reply correlation, authorized answer persistence, and atomic ticket answering.
- [components/escalation-customer-answer-delivery.md](components/escalation-customer-answer-delivery.md) — P7-T06
  disabled-by-default background delivery of accepted admin answers through the PostgreSQL Outbox and existing
  WhatsApp dispatcher.
- [components/escalation-time-policy.md](components/escalation-time-policy.md) — P7-T08 deterministic
  reminder, expiry, timezone, business-hours, restart, and concurrency policy.
- [components/escalation-dashboard-queue.md](components/escalation-dashboard-queue.md) — P7-T09
  PostgreSQL-authoritative, read-only staff escalation queue projection, filters, cursors, and privacy boundary.
- [components/local-run-logging.md](components/local-run-logging.md) — P8-T01 PostgreSQL-authoritative,
  bounded local execution evidence at the customer-response Outbox boundary.
- [components/langsmith-tracing.md](components/langsmith-tracing.md) — P8-T02 explicit, disabled-by-default,
  metadata-only LangSmith tracing correlated with PostgreSQL local runs.
- [components/trace-pii-redaction.md](components/trace-pii-redaction.md) — P8-T03 versioned, bounded,
  application-owned trace PII redaction, recursive leak guard, and fail-closed provider boundary.
- [components/agent-version-metadata.md](components/agent-version-metadata.md) — P8-T04 immutable,
  PostgreSQL-authoritative release and behavior provenance for local runs and LangSmith metadata.
- [components/agent-golden-dataset.md](components/agent-golden-dataset.md) — P8-T05 version-controlled,
  synthetic Agent behavior cases, coverage, integrity validation, and evaluator boundary.
- [components/deterministic-evaluators.md](components/deterministic-evaluators.md) — P8-T06 strict,
  observation-only Agent safety and authority evaluators, privacy-safe evidence, and aggregate reports.
- [components/online-monitoring-and-alerts.md](components/online-monitoring-and-alerts.md) — P8-T07 bounded,
  process-local online metrics, health observations, deterministic alert lifecycle, and safe internal events.
- [components/cost-latency-budgets.md](components/cost-latency-budgets.md) — P8-T08 strict latency/cost
  contracts, authoritative-evidence rules, pure evaluation, bounded samples, and monitoring integration.
- [components/release-gate-in-ci.md](components/release-gate-in-ci.md) — P8-T09 strict release profiles,
  bounded evidence manifests, fixed-command verification, and least-privilege CI integration.
- [components/approved-knowledge-gateway.md](components/approved-knowledge-gateway.md) — P5-T01A versioned approved guidance, structured-policy boundary, staff RBAC, audit, and customer-safe retrieval.
- [components/media-processing.md](components/media-processing.md) — P5-T01C bounded media asset/job processing, protected storage, and provider-pending AI boundaries.
- [components/turn-assembly.md](components/turn-assembly.md) — P5-T01D bounded PostgreSQL-authoritative multimodal turn assembly, media readiness, presence hints, and opaque queue scheduling.
- [components/outbox-dispatcher.md](components/outbox-dispatcher.md) — P4-T06 scanner, opaque BullMQ producer, delivery Worker, outcome state machine, and verification boundary.
- [../../docs/architecture/outbox-delivery-safety.md](../../docs/architecture/outbox-delivery-safety.md) — protected recipient and Outbox lease/send-phase safety prerequisites consumed by P4-T06.
- [components/waha-deployment.md](components/waha-deployment.md) — implemented local WAHA/WEBJS Compose foundation and read-only deployment boundary.
- [components/whatsapp-adapter.md](components/whatsapp-adapter.md) — implemented replaceable WAHA adapter boundary and its P4-T06 delivery handoff.
- [components/telegram-admin-bot.md](components/telegram-admin-bot.md) — implemented P4-T07 Telegram admin adapter, authenticated Webhook, allow-list, health, and fixed test-message boundary.
- [components/admin-settings-store.md](components/admin-settings-store.md) — runtime-configurable settings (AI provider, coverage, pricing).

## Data flows

- [data-flows/booking-lifecycle.md](data-flows/booking-lifecycle.md) — a booking from submission to completion, and its status model.

## Integrations

- [integrations/gemini-voice.md](integrations/gemini-voice.md) — voice-note-to-repair-description via Gemini (OpenAI fallback).
- [integrations/google-maps.md](integrations/google-maps.md) — the admin coverage map.

- [OpenAI Agents SDK routing foundation](components/openai-agents-sdk-router.md) — target primary orchestration with legacy workflow migration still pending.

- [BookAi customer Telegram transport](components/telegram-customer-transport.md) — dedicated customer bot adapter; durable integration pending.

- [Telegram customer inbox and consent](components/telegram-customer-inbox-consent.md) — PostgreSQL, separate HTTP route, mock delivery and consent epoch guards.
