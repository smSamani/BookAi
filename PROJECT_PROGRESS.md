# BookAi progress and verification ledger

Cloud Default workspace: `/workspace/BookAi`. Private origin: `https://github.com/smSamani/BookAi.git`. Imported baseline: `8a6f5c96f504d289aae44d972827841eeb303cc2` (clean main at clone). No live credentials or customer storage imported. Do not use the original project repository or customer server.

## Actual baseline (2026-12-05 UTC)

Read AGENTS.md, the master plan and OKF index; inspected the source tree, runtime composition, migration inventory, release gate, integration boundaries and frontend. Source and test evidence supersede the old Phase 0 baseline and plan checkboxes.

- Phases 0–2: ADRs, shared contracts, authoritative backend catalog/pricing, booking idempotency, PostgreSQL migrations 0001–0023 and repository composition are present; JSON remains a development compatibility runtime. PostgreSQL acceptance not established by this run.
- Phase 3: staff identity/RBAC, agent service credentials, secrets and HTTP security exist; deployment/proxy and operational security remain unverified. Release workflow is present, not deployment.
- Phase 4: existing WAHA customer adapter, authenticated inbox, protected recipient and Outbox, Redis queues, ordering and Telegram operator adapter are implemented but customer channel must change; no live account verification authorized.
- Phases 5–7: deterministic LangGraph foundation and separate booking/status/guidance, approved knowledge, media and turn assembly, draft lifecycle, asynchronous escalation, admin reply and answer delivery foundations exist. Global agent consumption and real customer delivery are not enabled; no claim of end-to-end agent behavior.
- Phase 8: local run evidence, trace redaction, version metadata, dataset, evaluators, monitoring, budgets, CI gate exist; no live tracing.
- Phase 9: no full AI Operations UI; staff escalation read queue foundation is present. Human takeover, run display, controlled operations and test lab require implementation/verification.
- Phase 10: production rollout is outside authorization; local mock, load/recovery, backup/restore and rollback preparations still required.

### Baseline checks

Node 24.22.3, npm 11.19.1. `npm ci --cache /tmp/bookai-npm-cache` installed 106 packages from lockfile. `npm run build` (includes TypeScript), `npm run lint`, `node scripts/validate-okf.mjs` passed (73 OKF files). `npm run test:agent`: 204 passed. `npm run test:server`: 344 passed, 13 skipped, no failures, executed only after checking no real .env or booking/admin-settings JSON existed. PostgreSQL/Redis test infrastructure not configured. Baseline logs in /tmp/bookai-baseline-*.log (local, not committed).

## CI seed failure (actual GitHub evidence)

[Release gate #1](https://github.com/smSamani/BookAi/actions/runs/47502033430), job 145617988047 at imported SHA. Checkout, Node setup and install succeeded. Gate output: UNAVAILABLE repository.queue_tests INFRASTRUCTURE_TESTS_SKIPPED (optional in main profile) and FAILED repository.dependency_audit COMMAND_FAILED (required); install recorded five high-severity dependency findings. Remaining main-profile required checks reported passed, but independent review found Node summary/suite-skip parsing insufficient to prove migration integration. Local audit reproduced high findings for nanoid, source-map-js, vite, ws and zod. npm audit fix --ignore-scripts resolved all five without force or root package range changes; npm audit --audit-level=high reports zero. Workflow adds digest-pinned disposable Redis with test DB 15 and PostgreSQL with a clearly temporary test DB, and pins locally tested Node 24.22.3; gate policy unchanged. The verifier now accepts TAP and Node 24 spec summary, retains a bounded tail, rejects missing/inconsistent test counts, and recognizes skipped suites. Cloud-local main release gate passed with disposable containers, 518 server tests passing / 2 skipped (outage/backup fixtures), 226 agent tests passing, 13 migration tests passing, 24 queue tests passing, zero dependency vulnerabilities, build/lint/OKF/secrets/evaluator/privacy/budget-contract checks passed. Local evidence: /tmp/bookai-main-gate.json; pushed milestone 2108f3101bdd816ac5ad2909801902e7c977f276 to BookAi main. [CI #2](https://github.com/smSamani/BookAi/actions/runs/47502978433) successfully initialized both isolated containers and now passes dependency, migration, queue, build, lint and OKF checks; full server suite alone failed without raw details (gate intentionally hides raw logs). Cloud-local server suite passed again and local PostgreSQL backup/restore plus cutover rehearsal passed 3/3 using the container’s own pg_dump/psql. [CI #3](https://github.com/smSamani/BookAi/actions/runs/47503542373) repeats only the full server-suite failure; SDK, dependencies and every other required gate pass. Added bounded failing-test-file-only diagnostics (no raw assertions, output, payloads or credentials) to locate the exact CI cause without weakening the gate. Exact remote failing file remains pending the next CI run. Final focused verifier tests 13/13 passed after adding all-skipped rejection.

## Updated architecture requirement

Official [OpenAI Agents SDK (JS)](https://openai.github.io/openai-agents-js/) replaces LangGraph as primary orchestration, by incremental migration. Apply an explicitly configured, bounded Runner with an injected test model, strict structured decisions, no unrestricted tools, no provider tracing, and deterministic Core API authority. Preserve PostgreSQL business state, trusted scope, normalized turns, confirmation/consent and idempotency, human takeover, and async escalation; legacy LangGraph flows remain during the migration, not a claim of completion. See official [Runner](https://openai.github.io/openai-agents-js/guides/running-agents/) and [tracing](https://openai.github.io/openai-agents-js/guides/tracing/) guidance. No model or service is called live.

## Milestones and acceptance

| Milestone | Status | Acceptance |
|---|---|---|
| M0 Imported baseline, demo rebrand and CI unblock | Committed/pushed; remote CI #2 full server suite unresolved | Clean private clone, verified baseline, no live contact links or personal fixture examples, local build/lint/tests/OKF, independent review |
| M1a Official Agents SDK routing foundation | Locally verified; independent GPT review passed | Actual SDK Runner, mock Model, no ambient provider/traces/tools, strict route, trusted consent and takeover eligibility, independent review |
| M1b Customer Telegram transport foundation | Locally verified; review corrections applied | Dedicated customer bot config, webhook secret authentication, strict private-chat normalization, stable chat-scoped message identities, consent, mock send, no operator path crossover |
| M2 Durable customer Telegram inbox/outbox integration | Pending | Persist-first dedupe, protected target, ordering and mock dispatch; recovery, two-user isolation, separate operator escalation delivery |
| M3 Global agent orchestration and consent/oversight | Pending | Use official OpenAI Agents SDK as primary orchestrator, routing finalized turns to existing bounded business workflows with durable checkpoints, explicit consent and confirmation gates, no duplicate writes, unknown-answer escalation and takeover pause; fixture-based full scenarios |
| M4 AI Operations | Pending | Role-protected sanitized dashboard health, run details, queue/escalation and human pause/release; safe synthetic lab |
| M5 Local release readiness | Pending | Disposable PostgreSQL/Redis test, full regression/build/OKF, failure/restart/rollback evidence, production-disabled defaults and runbook |

Review policy: exact Claude Opus 5.5 high via locally authorized Claude Code if available; `command -v claude` returned absent, and Cloud environment lists no secret bindings. No credentials copied. Independent GPT read-only review fallback where available; record actual model/evidence and findings per milestone.

## M0 independent review evidence

Claude Code CLI absent. Independent read-only GPT agent review (review_m0, three passes) found unconditional live exchange-rate API, old operator branding, plausible contact placeholders, Node 24 reporter/skip parsing, and missing required PostgreSQL fixture; all corrected. Final reviewer confirmed prior high findings resolved and no required release gate weakened. Minor recommendation to reject all-skipped generic test commands also implemented and tested. No reviewer made external calls or file changes. No Claude review claimed.

## M1a SDK verification (2026-12-05)

Official Agents SDK core pinned to 0.21.0, not the aggregate package (avoids default OpenAI provider/tracing initialization). Initial 0.23.1 package had high transitive dependency findings, so it was removed; npm audit at final pin reports zero. SDK tests exercise actual Agent/Runner with injected synthetic Model only. 8 focused scenarios, 234 agent tests passed with isolated PostgreSQL, 518 server tests passed and 2 skipped with PostgreSQL/Redis; build, lint, OKF (74 files), audit passed. Backup/cutover separate isolated integration: 3 passed. Independent GPT review (review_m0 follow-up) identified package-root default wiring, re-redaction, eligibility errors and audit issues; corrected with official core import, additional guards, version pin and tests. Final read-only review found no blocking issues. No Claude review claimed. No live provider call, no global consumer, no claim of completed framework migration.

## M1b customer Telegram transport

Standalone dedicated customer adapter and config, disabled by default; official Bot API client with only explicitly injected transport, no ambient fetch. Authenticated private text, stable bot/chat-scoped pseudonyms, no operator credential sharing or route crossover, exact consent command recognition (not durable consent), no retry after send ambiguity. Independent read-only GPT review found no blocking issue and recommended ID bound alignment, reply and provider failure tests, and secret-audit coverage; all corrected. Local 6 customer adapter tests and 7 secrets tests passed. Full suite with local PostgreSQL/Redis and container pg_dump/psql passed 523, 2 skipped before the two extra focused cases; agent suite 234 passes, build/lint/OKF and audit good. No live Bot API call. M2 durable consent, inbox/outbox and HTTP route remain pending.

## Setup and limitations

See README; use synthetic fixtures and mocked provider clients only. No production infrastructure, external messaging, live secrets, accounts or deployments. Historical protocol identifiers (including the existing booking reference prefix) remain stable until coordinated contract migration; no rewrite of the imported Git history. The first commit contains inherited historical examples, now removed from the working tree; do not publish the repository.
