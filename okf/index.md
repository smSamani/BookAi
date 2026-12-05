---
okf_version: "0.2"
---

# BookAi — Knowledge Bundle

**BookAi** is a device-repair booking product for the Turkey market. It has two
independently-owned halves in one repo: a React SPA storefront + staff dashboard (`src/`), and a plain Node.js HTTP API backend (`server/`) with an explicitly selected
JSON compatibility or PostgreSQL repository runtime. Customers book a repair through a 3-step wizard,
track it by reference code, and chat with staff; admins and technicians run the pipeline from a unified
dashboard. See [project/overview.md](project/overview.md) for the full picture.

This bundle is generated documentation (OKF v0.2), not hand-verified. Check each document's `status` and
`generated` fields before relying on it — see [AGENTS.md](/AGENTS.md) for the full protocol.

The imported plans and technical contracts preserve historical identifiers. For current scope, verified baseline, and milestones, see [PROJECT_PROGRESS.md](../PROJECT_PROGRESS.md). Customer-facing Telegram (separate from operator Telegram) supersedes the legacy WAHA pilot; no live traffic is authorized. The target primary orchestration framework is the official OpenAI Agents SDK; imported LangGraph components remain as documented legacy code until migrated and tested.

## Knowledge areas

- [architecture/components/bookai-retention.md](architecture/components/bookai-retention.md) — offline fixture checkpoint cleanup, holds and record-class policy.

- [architecture/components/telegram-customer-inbox-consent.md](architecture/components/telegram-customer-inbox-consent.md) — durable consent, inbox, fixture webhook and authorized mock Outbox.

- [architecture/components/telegram-customer-transport.md](architecture/components/telegram-customer-transport.md) — dedicated authenticated customer Bot API adapter foundation.

- [architecture/components/openai-agents-sdk-router.md](architecture/components/openai-agents-sdk-router.md) — BookAi official Agents SDK migration foundation and trusted eligibility gate.

- [project/](project/index.md) — what the product is, repo layout, open questions.
- [architecture/](architecture/index.md) — system shape, components, data flows, external integrations.
- [interfaces/](interfaces/index.md) — the REST API contract and core data models.
- [workflows/](workflows/index.md) — running, testing, and troubleshooting the app.
- [conventions/](conventions/index.md) — coding, configuration, and security conventions.
- [references/](references/index.md) — pointers to the design system and other source-of-truth docs.
- [docs/architecture/decisions/README.md](../docs/architecture/decisions/README.md) — accepted architecture
  decision records, including the PostgreSQL access decision.
- [docs/architecture/outbox-delivery-safety.md](../docs/architecture/outbox-delivery-safety.md) — protected
  WhatsApp recipient storage and Outbox delivery-safety prerequisites consumed by the dispatcher.
- [architecture/components/outbox-dispatcher.md](architecture/components/outbox-dispatcher.md) — P4-T06
  PostgreSQL-authoritative Outbox dispatcher, queue contract, recovery, and verification status.
- [architecture/components/conversation-ordering.md](architecture/components/conversation-ordering.md) — P4-T08
  PostgreSQL-authoritative conversation batching, per-conversation lock, debounce, and opaque queue boundary.
- [architecture/components/agent-foundation.md](architecture/components/agent-foundation.md) — P5-T01
  deterministic LangGraph foundation, safe `ready_for_agent` projection, and PostgreSQL checkpoint boundary.
- [architecture/components/agent-tool-gateway.md](architecture/components/agent-tool-gateway.md) — P5-T02
  fixed customer-safe Agent tool registry, trusted context, Core API boundary, and booking idempotency.
- [architecture/components/intent-classifier.md](architecture/components/intent-classifier.md) — P5-T03
  strict five-intent classifier, bounded multimodal projection, unknown fallback, and synthetic evaluation.
- [architecture/components/booking-conversation-flow.md](architecture/components/booking-conversation-flow.md) — P5-T04
  deterministic booking state machine, typed Tool Gateway orchestration, confirmation, and checkpoint boundary.
- [architecture/components/status-conversation-flow.md](architecture/components/status-conversation-flow.md) — P5-T05
  deterministic public-status lookup state machine, exact-reference policy, safe projection, and checkpoint boundary.
- [architecture/components/repair-guidance-flow.md](architecture/components/repair-guidance-flow.md) — P5-T06
  deterministic safety-aware repair-guidance state machine, bounded multimodal evidence, and Knowledge Gateway boundary.
- [architecture/components/customer-response-flow.md](architecture/components/customer-response-flow.md) — P5-T07
  deterministic fixed-template customer response renderer, safe variable binding, and PostgreSQL Outbox boundary.
- [architecture/components/required-field-engine.md](architecture/components/required-field-engine.md) — P6-T01
  deterministic booking required-field registry, safe context projection, dependency blocking, and completeness evaluation.
- [architecture/components/structured-booking-extraction.md](architecture/components/structured-booking-extraction.md) — P6-T02
  bounded deterministic device, issue, contact, address, schedule, and correction candidates with provenance and no workflow authority.
- [architecture/components/booking-draft-persistence.md](architecture/components/booking-draft-persistence.md) — P6-T03
  PostgreSQL-authoritative booking draft persistence, resume, ownership, idempotency, versioning, and expiry.
- [architecture/components/booking-correction-recalculation.md](architecture/components/booking-correction-recalculation.md) — P6-T04
  deterministic correction application, audited dependency invalidation, stale review/confirmation handling,
  and P6-T01 re-evaluation through the P6-T03 draft boundary.
- [architecture/components/booking-draft-lifecycle.md](architecture/components/booking-draft-lifecycle.md) — P6-T05
  PostgreSQL-authoritative pause, resume, cancel, restart, expiry, and lifecycle idempotency boundary.
- [architecture/components/temporary-intent-switching.md](architecture/components/temporary-intent-switching.md) —
  P6-T06 bounded conversation context for preserving a booking draft during temporary status tracking.
- [architecture/components/approved-knowledge-gateway.md](architecture/components/approved-knowledge-gateway.md) —
  P5-T01A PostgreSQL-backed versioned knowledge lifecycle, RBAC, audit, and customer-safe retrieval.
- [architecture/components/multimodal-message-contracts.md](architecture/components/multimodal-message-contracts.md) —
  P5-T01B strict NormalizedTurn/TurnPart contracts and repository-safe normalization boundary.
- [architecture/components/media-processing.md](architecture/components/media-processing.md) —
  P5-T01C PostgreSQL-authoritative media assets/jobs, bounded validation, protected test storage, queue worker,
  deterministic fake providers, and provider-pending production boundary.
- [architecture/components/turn-assembly.md](architecture/components/turn-assembly.md) —
  P5-T01D PostgreSQL-authoritative presence-aware multimodal turn assembly, media readiness, and opaque
  `turn-assembly` queue boundary.
- [../docs/architecture/phase6-acceptance-closure.md](../docs/architecture/phase6-acceptance-closure.md) —
  Phase 6 acceptance matrix, disposable PostgreSQL evidence, regression results, and the Phase 7 boundary.
- [architecture/components/escalation-state-machine.md](architecture/components/escalation-state-machine.md) —
  P7-T01 durable escalation ticket contract, PostgreSQL state machine, ownership, and safe lifecycle boundary.
- [architecture/components/unknown-answer-policy.md](architecture/components/unknown-answer-policy.md) —
  P7-T02 deterministic unknown-answer policy, clarification boundary, and P7-T01 ticket handoff.
- [architecture/components/ticket-deduplication.md](architecture/components/ticket-deduplication.md) —
  P7-T03 deterministic active-ticket reuse, opaque question fingerprints, and PostgreSQL concurrency safety.
- [architecture/components/telegram-escalation-notification.md](architecture/components/telegram-escalation-notification.md) —
  P7-T04 disabled-by-default Telegram ticket notification intent, queue boundary, bounded retries, and ticket correlation.
- [architecture/components/telegram-admin-reply-correlation.md](architecture/components/telegram-admin-reply-correlation.md) —
  P7-T05 exact Telegram admin reply correlation, bounded answer persistence, and atomic `notified -> answered` transition.
- [architecture/components/escalation-customer-answer-delivery.md](architecture/components/escalation-customer-answer-delivery.md) —
  P7-T06 disabled-by-default background customer answer delivery through the PostgreSQL Outbox and existing WhatsApp dispatcher.
- [architecture/components/escalation-pending-follow-up.md](architecture/components/escalation-pending-follow-up.md) —
  P7-T07 read-only reused-ticket lifecycle interpretation, fixed EN/TR directives, and existing response idempotency boundary.
- [architecture/components/escalation-time-policy.md](architecture/components/escalation-time-policy.md) —
  P7-T08 deterministic reminder, expiry, timezone, business-hours, persistence, and scheduling boundary.
- [architecture/components/escalation-dashboard-queue.md](architecture/components/escalation-dashboard-queue.md) —
  P7-T09 PostgreSQL-authoritative, read-only staff escalation queue projection and API boundary.
- [architecture/components/local-run-logging.md](architecture/components/local-run-logging.md) — P8-T01
  PostgreSQL-authoritative bounded local run evidence at the customer-response Outbox boundary.
- [architecture/components/langsmith-tracing.md](architecture/components/langsmith-tracing.md) — P8-T02
  explicit, disabled-by-default metadata-only LangSmith tracing correlated with PostgreSQL local runs.
- [architecture/components/trace-pii-redaction.md](architecture/components/trace-pii-redaction.md) — P8-T03
  bounded, deterministic application-owned trace PII redaction and provider-boundary leak guard.
- [architecture/components/agent-version-metadata.md](architecture/components/agent-version-metadata.md) — P8-T04
  immutable PostgreSQL-authoritative release, graph, prompt, model, template, and flow provenance for
  local runs and metadata-only traces.
- [architecture/components/agent-golden-dataset.md](architecture/components/agent-golden-dataset.md) — P8-T05
  version-controlled synthetic Agent behavior cases, Master Plan coverage, privacy validation, and later
  evaluator boundary.
- [architecture/components/deterministic-evaluators.md](architecture/components/deterministic-evaluators.md) — P8-T06
  observation-only deterministic safety, authority, privacy, tool, booking, and escalation evaluators.
- [architecture/components/online-monitoring-and-alerts.md](architecture/components/online-monitoring-and-alerts.md) — P8-T07
  bounded process-local online metrics, health observations, deterministic alerts, and safe lifecycle events.
- [architecture/components/cost-latency-budgets.md](architecture/components/cost-latency-budgets.md) — P8-T08
  strict latency/cost contracts, authoritative-evidence rules, pure budget evaluation, and bounded monitoring integration.
- [architecture/components/release-gate-in-ci.md](architecture/components/release-gate-in-ci.md) — P8-T09
  strict release profiles, bounded evidence manifests, fail-closed promotion evidence, and least-privilege CI integration.
- [docs/architecture/phase4-messaging-acceptance.md](../docs/architecture/phase4-messaging-acceptance.md) —
  Phase 4 corrective acceptance observer, durable first-sender claim, deterministic Outbox response boundary,
  and verified local WAHA gate with documented replay limits.
- [../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md](../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md) — current long-term
  plan; Phase 4 is complete, Phase 5 is in progress, Phase 6 is complete, and Phase 7 is complete with
  P7-T01 through P7-T09 complete; P8-T01 through P8-T09 are complete and Phase 8 is complete, with the
  next Master Plan phase pending. P8-T09 adds only a repository-owned CI verification gate. The P5-T01/P5-T01A/P5-T01B/P5-T01C/P5-T01D backend
  foundations are complete; P5-T02 adds a disabled-by-default fixed Tool Gateway, P5-T04 adds a
  disabled-by-default booking state machine, P5-T05 adds a disabled-by-default status state machine, P5-T06
  adds a disabled-by-default repair-guidance subgraph, and P5-T07 adds a disabled-by-default fixed-template
  customer-response boundary while Agent consumption, LLM selection, global production routing, live customer
  delivery, dashboard UI, and later conversation flows remain pending. P7-T09 provides the read-only queue
  API foundation; it does not implement dashboard UI or escalation management.
- [server/queues/README.md](../server/queues/README.md) — implemented Redis/BullMQ queue foundation,
  safe configuration, lifecycle, and deferred messaging boundaries.
- [docs/delivery/README.md](../docs/delivery/README.md) — accepted delivery baseline, environment
  boundaries, deployment, CI/CD, migration, backup, rollout, rollback, and readiness planning.
- [server/security/SECRETS.md](../server/security/SECRETS.md) — implemented application secret-injection,
  plaintext-prevention, redaction, and manual migration boundary.
- [server/security/HTTP_SECURITY.md](../server/security/HTTP_SECURITY.md) — implemented Core API HTTP
  boundary for explicit CORS, proxy-aware HTTPS, headers, bounded bodies, and single-process limits.

## Where to start for a task

| Task | Read this first |
|---|---|
| Understand the product end-to-end | [project/overview.md](project/overview.md) |
| Find which file owns a feature | [project/repository-map.md](project/repository-map.md) |
| Change or add a backend endpoint | [interfaces/apis/rest-api.md](interfaces/apis/rest-api.md), [architecture/components/backend-api-server.md](architecture/components/backend-api-server.md) |
| Change the booking wizard or dashboard UI | [architecture/components/frontend-app.md](architecture/components/frontend-app.md), [references/index.md](references/index.md) (design system) |
| Understand booking status lifecycle | [architecture/data-flows/booking-lifecycle.md](architecture/data-flows/booking-lifecycle.md) |
| Understand accepted conceptual contracts | [docs/architecture/contracts/README.md](../docs/architecture/contracts/README.md) |
| Review accepted architecture decisions | [docs/architecture/decisions/README.md](../docs/architecture/decisions/README.md) |
| Run or review PostgreSQL migrations, runtime cutover, repositories, JSON import, or test isolation | [server/db/README.md](../server/db/README.md), [server/db/RUNTIME_CUTOVER.md](../server/db/RUNTIME_CUTOVER.md), [server/db/TEST_DATABASE.md](../server/db/TEST_DATABASE.md), [server/db/JSON_IMPORT.md](../server/db/JSON_IMPORT.md), [server/repositories/README.md](../server/repositories/README.md), [workflows/testing.md](workflows/testing.md) |
| Review security risks and mitigations | [docs/security/threat-model/README.md](../docs/security/threat-model/README.md) |
| Plan delivery, environments, deployment, CI/CD, backups, or rollout | [docs/delivery/README.md](../docs/delivery/README.md) |
| Wire up voice intake or maps | [architecture/integrations/gemini-voice.md](architecture/integrations/gemini-voice.md), [architecture/integrations/google-maps.md](architecture/integrations/google-maps.md) |
| Run the app locally / run tests | [workflows/development.md](workflows/development.md), [workflows/testing.md](workflows/testing.md) |
| Something is broken | [workflows/troubleshooting.md](workflows/troubleshooting.md) |
| Add an env var or secret | [conventions/configuration.md](conventions/configuration.md), [conventions/security.md](conventions/security.md), [server/security/SECRETS.md](../server/security/SECRETS.md) |

## Known gaps

Delivery and environment boundaries now have an accepted documentation baseline. The application secret
injection and plaintext-prevention boundary plus the Core API HTTP boundary are implemented in code and
isolated tests, but external platform binding remains pending; there is no Dockerfile, IaC, staging deployment,
production deployment, backup automation, Redis provisioning, or an external monitoring platform in the
repository. P8-T07 adds a bounded process-local monitoring and alert
  foundation, while external sink delivery, durable retention, deployment monitoring, and on-call operations
  remain pending. P8-T09 adds `.github/workflows/release-gate.yml` and a local release verifier, but it does
  not provision staging, production, deployment, or rollback execution. The Redis/BullMQ queue foundation is implemented but disabled locally
by default; P4-T08 conversation-ordering and P5-T01D turn-assembly infrastructure are also disabled by
default and have no production Agent consumer. P5-T01 adds only a separately testable, production-disabled
foundation graph, and P5-T01A adds only a PostgreSQL-backed governed knowledge boundary with no seeded
business content or Agent routing; P5-T02 adds only a disabled-by-default fixed Core API Tool Gateway.
It does not add LLM selection, production graph registration, or customer responses. The P5-T05 status flow
is independently checkpointed and uses only `get_public_status`; it does not enable global routing or status
  mutation. P5-T06 uses only fixed-key approved knowledge/policy reads, prioritizes urgent safety, and remains
  independently checkpointed and unregistered from global routing.
Distributed rate limiting and real proxy/TLS verification remain operational work. See
[docs/delivery/README.md](../docs/delivery/README.md) and [project/open-questions.md](project/open-questions.md).
