# BookAi OKF Update Log

## 2026-12-07
- **M20 customer-scoped memory**: derived PostgreSQL vector index (0037), 30-day/400-message bounded evidence, reply anchoring, service-topic embeddings, lexical and semantic weighted RRF, optional native pgvector/pg_trgm, exact workflow evidence links, fixed recall replies, fresh consent v4 and expiry/invalidation. No historical memory sent to Gemini; no booking authority changes. Product presentation updated.
- **Product README and context assessment**: redesigned private repository landing page; documented modular service-agent positioning, active and legacy technologies, limitations, and source-pinned Donna AI memory comparison. State-based memory is implemented; episodic hybrid retrieval remains a proposed milestone. Documentation only.

## 2026-12-05
- **M19 Gemini credential compatibility and connectivity**: current AQ. authorization-key format, exact private validation, verified metadata for all three keys; explicit Flash-Lite dialogue selection for observed Flash transport timeout, shared transport cooldown. No quota bypass.
- **M18 explicitly authorized Gemini synthetic test**: native Model through official Agents SDK, fixed Flash-Lite/Flash aliases, credential-only standby and shared capped cooldown, fresh provider disclosure and fixed multilingual reply through exact source-turn checkpoint (0036), no arbitrary business text or production.
- **M17 idle worker reliability**: dedicated BullMQ worker duplicate uses 15s minimum timeout for bounded blocking-read watchdog; shared conversation-lock client and producer deadlines unchanged, actual idle fixture regression and independent review.
- **M16 supervised test bot transport**: separate explicit fixture command with exact dedicated bot identity, existing-webhook refusal, single-use private pairing, real Bot API text transport, local-only synthetic Core/model and existing consent/Outbox. Default mock remains unchanged. Claude defensive review identified duplicate HTTP acknowledgment liveness; exact accepted duplicate advances the polling offset. No production activation.
- **M15 independent acceptance**: exact implementation commit 77f4d29 independently rechecked by Claude, no new or blocking findings, N5 closed; CI #21 passed. PROJECT_PROGRESS records scope and remaining production/product prerequisites. No runtime or production change.
- **M15 Claude recheck**: continued booking after exact noncreation uses a fresh automation generation and workflow; permanent Core fence checked before reservation, with end-to-end synthetic regression and independent read-only review.
- **M14 Claude recheck follow-up**: Core permanent noncreation fence (0035), old unverifiable reviews reopen, context CAS initial-row serialization, independent machine-readable test evidence and explicit suite-skip guard, safe staff snapshot and deadline bound.
- **M13 Claude review remediation**: audited human takeover text view/reply (0034), exact paused grant/Outbox fencing, bounded lock wait and sanitized phase logging, explicit failed-notice restart/deep-link recovery; independent defensive re-review.
- **M12 Claude review remediation**: exact per-authorization fixture Core review (0033), identity-wide hold, deterministic held-turn escalation, stricter required release fixture evidence; independent GPT regression review.
- **Documented media (M11)**: bounded private PDF metadata-only mock transport and caption provenance, fixed safe filename, consent v3 with explicit local-byte disclosure and superseded handle revocation. No parse/render/OCR or model PDF bytes. Format matrix and unsupported behavior documented.
- **Operational admin (M10)**: bounded SDK booking-draft metadata and fixture-only encrypted-data-free failure-review ledger, role-protected exact-revision/operation acknowledgment with no state change or replay (0032). Separate operator ticket remains authoritative.
- **Fixture retention rehearsal (M9)**: record-class provisional policy, explicit owned-test-schema preview/apply of obsolete SDK checkpoints, conservative hold and evidence filters and metadata audit ledger (0031); no automatic or production deletion.
- **Legacy draft reconciliation (M8)**: migration 0030 makes historical Telegram drafts read-only, expires resumable legacy records in place, and projects metadata from the single consent/generation-scoped SDK authority without importing unverified state. Non-Telegram lifecycle preserved.
- **Telegram fixed response and operator answer channel adaptation**: migration 0025, channel-aware fixed response and local-run linkage, trusted all-membership source consent epoch and correct operator-answer customer recipient; synthetic PostgreSQL and mock Bot API scenarios verify replay and cross-scope rejection.
- **Telegram customer durable inbox and consent**: migration 0024, field-limited raw webhook, protected recipient, bot scope and consent sequencing/epochs, explicit isolated fixture runtime, atomic mock Outbox authorization and no automatic retry of ambiguous sends. Fixed clean-checkout CI test race by making JSON settings reads non-writing.
- **Telegram customer adapter**: introduced a dedicated disabled-by-default customer bot config and authenticated private text adapter, scoped message IDs, separate consent commands, and injected mock official API sends. Operator adapter is unchanged. Durable inbox/outbox and consent remain pending.
- **Agents SDK migration foundation**: added the pinned official SDK Agent/Runner and strict route decision with explicit injected model, tracing disabled, no tools or session, consent/oversight gate and deterministic policy precedence. ADR-013 supersedes primary LangGraph choice; durable consumption and legacy flow migration remain pending.
- **BookAi import baseline and demo rebrand**: fresh private Cloud clone; remove live contact links, personal example values and third-party font fetch; change visible branding, release repository identity and README. See [PROJECT_PROGRESS.md](../PROJECT_PROGRESS.md) for baseline test evidence, acceptance milestones and Telegram target. Historical runtime contract identifiers remain unchanged. Independent GPT review corrected the live exchange-rate dependency and operator branding; CI seed failure diagnosis led to digest-pinned PostgreSQL/Redis fixtures, updated Node pin, non-forced dependency audit remediation, and fail-closed test summary checks. Agents SDK supersedes LangGraph as target orchestration.

## 2026-08-12
- **P8-T09 release gate in CI**: Added `release-gate-policy-v1`, four explicit verification profiles,
  fail-closed required-evidence aggregation, and bounded `release-evidence-manifest-v1` serialization.
  The local verifier runs fixed commands without a shell, validates the checked-in dataset digest,
  consumes existing evaluator/privacy/budget evidence, and scrubs production credentials. GitHub Actions
  uses read-only permissions and pinned action commits; staging provisioning, deployment, rollback execution,
  dashboards, live providers, and Phase 9 work remain outside scope. Focused release-gate tests, local
  pull-request verification, and OKF validation pass.
- **P8-T08 cost and latency budgets**: Added strict `latency-budget-policy-v1`, `cost-budget-policy-v1`,
  observation, and `budget-evaluation-result-v1` contracts with UTC windows, bounded deterministic
  aggregation, exact budget-boundary semantics, and explicit invalid/unavailable/not-applicable outcomes.
  Local-run and Outbox timing remain authoritative latency evidence; current provider token/pricing evidence
  is unavailable or not applicable, so no pricing table, token estimation, provider call, persistence,
  customer enforcement, alert rule, or CI release verdict was added. P8-T07 receives bounded latency/token,
  breach, and unavailable observations; focused budget, monitoring, build, and OKF checks pass. P8-T09 remains next.

## 2026-08-11
- **P8-T07 online monitoring and alerts**: Added the versioned `online-monitoring-snapshot-v1` and
  `online-alert-event-v1` contracts, bounded process-local metrics and health observation, deterministic
  alert lifecycle, and safe internal event delivery. Runtime integration remains read-only and provider-
  neutral; public health stays minimal, no database/Redis/provider call or new scheduler was added, and
  external sinks, durable retention, budgets, release gates, and dashboard behavior remain pending.
  Focused contract, alert, privacy, lifecycle, and side-effect tests pass; P8-T08 is next.

## 2026-08-11
- **P8-T06 deterministic evaluators**: Added the strict `agent-evaluation-result-v1` observation/result/report
  contracts and pure `p8-t06-v1` evaluators for required fields, confirmation ordering, tool selection,
  forbidden tools, tracking artifacts, authoritative values, trace privacy, and escalation deduplication.
  The runner consumes all 22 P8-T05 cases with stable ordering and reports unavailable evidence separately;
  it performs no model/provider call, persistence, LangSmith write, monitoring, release gate, or dashboard work.
  Focused evaluator, privacy, mutation-isolation, aggregate, and compatibility tests pass; P8-T07 remains pending.

## 2026-08-11
- **P8-T05 agent golden dataset**: Added the version-controlled synthetic `agent-golden-dataset-v1`
  manifest with 22 stable Master Plan scenarios, strict case/coverage validation, symbolic P8-T04
  metadata expectations, declarative safety and side-effect invariants, deterministic serialization and
  digest, and redaction-compatible metadata checks. Existing intent and structured-extraction datasets
  remain unchanged; no evaluator, model/provider call, LangSmith dataset write, migration, dependency,
  release gate, monitoring, or dashboard was added. P8-T06 and later Phase 8 work remain pending.

## 2026-08-11
- **P8-T04 agent behavior version metadata**: Added the strict `agent-behavior-version-metadata-v1`
  contract with explicit `used`/`not_used`/`legacy_unknown` semantics, immutable `APP_RELEASE_VERSION`
  authority, and truthful graph/prompt/model/template provenance. Additive migration `0023` persists the
  snapshot with each new PostgreSQL local run; replay preserves the original release and historical NULL
  rows remain explicitly legacy. LangSmith now uses `langsmith-trace-envelope-v2` with safe persisted
  metadata, empty inputs/outputs, and the existing P8-T03 redaction boundary. Focused, PostgreSQL,
  migration, Agent, and aggregate regression gates passed; P8-T05 and later Phase 8 work remain pending.

## 2026-08-11
- **P8-T03 trace PII redaction**: Added the versioned, bounded `trace-redaction-policy-v1` boundary with
  structural/text redaction, trace-local deterministic placeholders, recursion and payload limits, and a
  final provider-handoff leak guard. LangSmith remains metadata-only with empty inputs/outputs; unsafe
  payloads fail closed without retry or local-state mutation. Focused privacy and tracing tests passed; no
  migration or dependency was added. P8-T04 and later Phase 8 work remain pending.

## 2026-08-11
- **P8-T02 corrective closure**: Hardened LangSmith tracing isolation by rejecting enabled ambient
  LangChain tracing, guarding all compiled Agent graph entrypoints, clamping SDK retries to zero, draining
  the bounded adapter queue through an explicit shutdown lifecycle, and resolving environment precedence
  consistently across deployment signals. Removed the unused background setting; metadata-only tracing,
  PostgreSQL authority, no-migration scope, and P8-T03 boundary remain unchanged.

## 2026-08-11
- **P8-T02 LangSmith tracing**: Added the strict `langsmith-trace-envelope-v1`, direct pinned SDK boundary,
  disabled-by-default configuration, stable local-run correlation, and bounded post-commit metadata-only
  export with fake-client tests. No customer content, PII, provider payloads, secrets, prompts, model
  outputs, or raw errors are exported; no migration, live provider call, global auto-tracing, or fabricated
  graph/tool/model spans were added. P8-T03 and later Phase 8 work remain pending.

## 2026-08-11
- **P8-T01 structured local run logging**: Added the strict `local-run-record-v1` contract, additive
  PostgreSQL `0022` local-agent-run table, server-owned lifecycle repository/service, and atomic
  customer-response Outbox correlation. Records are bounded operational evidence only: no customer
  content, PII, provider data, secrets, prompts, model outputs, or stack traces. Isolated contract and
  PostgreSQL tests cover restart loading, concurrent idempotency, terminal replay, rollback, ownership,
  and one-response/one-Outbox integration. LangSmith, PII export, evaluation, dashboards, and later
  Phase 8 work remain pending.

## 2026-08-11
- **P7-T09 escalation dashboard queue foundation**: Added the PostgreSQL-authoritative, read-only
  `GET /api/staff/ai/escalations` boundary with existing `ai_operations.read` authorization, strict
  bounded filters, stable cursor pagination, safe reminder/answer/delivery metadata, and a versioned
  `escalation-queue-v1` projection. Focused HTTP/contract and isolated PostgreSQL tests passed; no migration,
  dashboard UI, management action, provider call, customer-data search, Phase 8, or Phase 9 behavior was added.
  The Phase 7 acceptance audit is complete and dashboard UI remains a later boundary.

## 2026-08-11
- **P7-T08 escalation time policy**: Added the disabled-by-default `escalation-time-policy-v1` boundary with
  validated `Europe/Istanbul` business-hours configuration, injectable-clock/DST-safe evaluation, bounded
  reminder occurrences through the existing Telegram notification queue, additive migration `0021`, and
  PostgreSQL-authoritative expiry through the P7-T01 state machine. Isolated PostgreSQL tests cover migration,
  reminder persistence, opaque queue scheduling, restart idempotency, reminder reply correlation, expiry,
  terminal deduplication release, and competing workers. P7-T09 dashboard behavior remains not started.

- **P7-T07 pending escalation follow-up**: Added the strict `escalation-follow-up-v1` read-only boundary
  that consumes only P7-T03 reused-ticket results, maps every active and terminal lifecycle state to fixed
  English/Turkish response keys, and preserves booking/status continuity without ticket mutation, Telegram
  resend, or duplicate P7-T06 Outbox work. Added unit, response-rendering, replay, ownership, and isolated
  PostgreSQL restart evidence. P7-T08 reminder/expiry/business-hours policy and P7-T09 dashboard behavior
  remain pending.

- **P7-T06 background customer answer delivery**: Added the disabled-by-default server-owned delivery
  boundary for accepted P7-T05 answers, fixed EN/TR rendering, trusted conversation-to-WhatsApp recipient
  resolution, one-answer/one-Outbox idempotency, atomic `answered` to `delivery_pending` scheduling, and
  dispatcher-confirmed completion. Added isolated PostgreSQL contract, concurrency, restart, duplicate, and
  provider-timeout evidence with a synthetic Adapter. P7-T07 through P7-T09, global routing, live customer
  activation, and provider-side exactly-once delivery remain pending.

- **P7-T05 admin reply correlation**: Added the strict `escalation-admin-answer-v1` contract, required
  Telegram reply-to-notification boundary, exact configured Chat/User authorization, additive PostgreSQL
  `0020` answer persistence, atomic `notified` to `answered` transition, update/message replay handling,
  competing-reply protection, and isolated unit/PostgreSQL verification. Customer delivery, follow-up,
  reminders, dashboard behavior, and live Telegram operations remain P7-T06 through P7-T09.

## 2026-08-11
- P7-T04 Telegram escalation notification: Added the disabled-by-default configured-destination
  notification intent, additive PostgreSQL migration `0019`, opaque `telegram-notification` queue job,
  lease-based worker, bounded provider retry, safe source-context rendering, and P7-T01 pending-to-notified
 correlation. P7-T05 through P7-T09 remain outside scope; no live Telegram call or customer delivery was
 added.

## 2026-08-10
- **P7-T03 ticket deduplication**: Added the strict opaque-fingerprint boundary, deterministic server-only
  question normalization, PostgreSQL active-ticket partial uniqueness, atomic concurrent reuse, terminal
  non-reuse, conversation isolation, migration `0018`, and focused unit/migration/PostgreSQL evidence. No
  Telegram, admin reply, customer delivery, pending follow-up, reminder, or dashboard behavior was added;
  those remain P7-T04 through P7-T09.

- **P7-T02 unknown-answer policy**: Added the strict `unknown-answer-policy-v1` input/result boundary,
  structured classifier reason evidence for unsupported/ambiguous/frustration/safety/security input, trusted
  guidance fallback mapping, server-owned pending-ticket creation through P7-T01, safe non-blocking completion,
  exact infrastructure replay compatibility, English/Turkish parity, and isolated policy/orchestration/
  PostgreSQL tests. Semantic ticket deduplication, Telegram, admin replies, customer delivery, reminders,
  pending follow-up, and dashboard behavior remain P7-T03 through P7-T09.

## 2026-08-09
- **P7-T01 escalation state foundation**: Added the strict versioned escalation ticket contract, immutable
  lifecycle registry, PostgreSQL `0017` ticket/event schema, conversation/source-turn ownership, safe context
  and fingerprint foundation, operation-idempotent creation/transitions, optimistic concurrency, restart
  durability, and isolated PostgreSQL verification. Pending tickets remain independent from booking/status
  context and do not keep an Agent run open. Unknown-answer policy, semantic deduplication, Telegram/admin
  handling, customer delivery, reminders, and dashboard work remain P7-T02 through P7-T09.

## 2026-08-09
- **Phase 6 acceptance closure**: Verified the five Master Plan acceptance criteria against the existing
  generated-schema PostgreSQL harness and deterministic suites. The complete 16-migration chain, draft and
  corrected-state restart durability, lifecycle/context/language persistence, customer isolation, coherent
  fragmented-turn assembly, and correction-before-confirmation gates passed. Aggregate server tests passed
  309 with 12 existing Redis-infrastructure skips; Agent tests passed 179 with zero skips. Phase 6 is now
  Complete; P7-T01 and all Phase 7 runtime work remain untouched.
- **P6-T07 deterministic language behavior**: Added the exact `en`/`tr` customer-language contract and
  versioned bounded policy, explicit-switch and neutral-token stability rules, conversation-level
  PostgreSQL compare-and-set persistence, resolved-turn locale projection, bounded Turkish classifier
  phrases, and fail-closed parity checks for all 39 approved response directives in both locales. No
  translation provider, frontend localization, global routing, live channel delivery, migration, or Phase 7
  behavior was added.

## 2026-08-08
- **P6-T06 temporary intent switching**: Added a bounded PostgreSQL conversation workflow context with one
  preserved booking draft and one temporary status workflow, strict versioned commands, replay-safe event
  fingerprints, explicit pause separation, P6-T01 return evaluation, and isolated PostgreSQL verification.
  Multiple serial status lookups remain exact-reference P5-T05 operations; global routing, customer delivery,
  multiple editable drafts, and P6-T07 language behavior remain pending.
- **P6-T05 explicit booking draft lifecycle completed**: Added strict pause/resume/cancel/restart contracts,
  immutable transitions, PostgreSQL lifecycle persistence, paused-draft expiry, clean restart lineage,
  replay/concurrency protection, P6-T01 lifecycle evaluation, correction blocking, the P5-T04 booking
  guard, and a strict metadata-only result projection. Additive migration `0015` is verified in isolated
  PostgreSQL; no customer response, Tool Gateway, Outbox, WAHA, Telegram, P6-T06, or P6-T07 behavior was added.
- **P6-T04 correction/recalculation completed**: Added strict validated correction commands, immutable
  dependency invalidation, semantic no-op and duplicate-turn idempotency, stale review/confirmation guards,
  candidate-only address persistence, P6-T01 re-evaluation, and isolated PostgreSQL restart, concurrency,
  race, and isolation coverage. No migration, Tool Gateway call, booking, Outbox, channel, or customer-facing
  activation was added; P6-T05 through P6-T07 remain open.

## 2026-08-07
- **P6-T03 durable booking draft persistence**: Added the strict `booking-draft-v1` contract, additive
  PostgreSQL `booking_drafts` migration, conversation-scoped repository, versioned/idempotent draft service,
  deterministic inactivity expiry, restart/delayed-return resume, P6-T01 restored-state projection, and
  focused contract/PostgreSQL concurrency tests. The explicit draft record complements the separate
  LangGraph checkpoint; P5-T04 production wiring, correction/recalculation, lifecycle controls, multiple
  bookings, language behavior, customer responses, Outbox, Redis, and channel delivery remain deferred.
- **P6-T02 bounded structured booking extraction**: Added strict shared input/result contracts, deterministic
  device/issue/contact/address/schedule candidate parsing, explicit correction evidence, ordering and
  generated-evidence precedence, safe multimodal projection, a disabled provider boundary, and a 90-case
  synthetic evaluation. Address remains candidate-only, schedule remains optional, P6-T01 remains the
  completeness authority, and no persistence, tools, provider, migration, routing, or customer response was added.
- **P6-T01 deterministic required-field engine**: Added the frozen booking field registry, strict
  versioned context/result contracts, safe P5-T04 state projection, service-mode applicability, fixed
  priority/system actions, dependency blocking, authority pending/stale handling, and non-mutating
  invalidation reporting. Focused verification covers all field states, source/prototype-pollution
  rejection, completed-state immutability, and P5 parity. No extraction, persistence, Tool Gateway/Core
  API call, database migration, graph routing, customer response, or production activation was added.

## 2026-08-06
- **P5-T07 deterministic customer response flow**: Added strict response request/result and channel-neutral
  Outbox command contracts, a complete immutable `v1` English/Turkish template registry for the existing
  booking/status/repair-guidance directives, bounded safe-variable rendering, authoritative booking and
  public-status gating, approved Knowledge Gateway content matching, stale-version checks, deterministic
  idempotency, and a PostgreSQL-transactional Outbox enqueue service with server-side recipient resolution.
  The flow is disabled by default, does not call WAHA/Telegram or a model, and does not add global routing,
  migrations, or dependencies. Focused Agent verification passed; PostgreSQL integration is skip-safe and
  requires an explicit isolated `TEST_DATABASE_URL`. Live customer delivery remains pending.
- **P5-T06 bounded repair guidance flow**: Added the disabled-by-default deterministic repair-guidance
  StateGraph, strict evidence/plan/directive contracts, bounded authored/generated multimodal projection
  with opaque reply references and safe document metadata,
  narrow urgent-safety precedence, prompt-injection and unsupported-request resistance, fixed-key exact-locale
  Knowledge Gateway retrieval, source/version provenance, correction/cancellation/expiry handling, and the
  isolated `ifixnow.guidance.v1` checkpoint boundary. Generated observations cannot select guidance keys.
  No production guidance corpus, model, business Tool
  Gateway operation, booking/status mutation, customer response, ticket, Outbox, or channel delivery was added.
- **P5-T05 deterministic status conversation flow**: Added the disabled-by-default status subgraph over
  finalized turns, strict exact-reference parsing, reserved reference-only verification policy, safe
  `get_public_status` projection, bounded retry/timeout/expiry behavior, correction/cancellation handling,
  duplicate-safe restart behavior, and the separate `ifixnow.status.v1` checkpoint namespace. No global
  routing, status mutation, customer response, Outbox, or channel send was added; focused status tests and
  the isolated PostgreSQL checkpoint test pass, and the complete serial server regression passed with zero
  failures and zero skips.
- **P5-T04 deterministic booking conversation flow**: Added the disabled-by-default booking subgraph with
  strict resumable state, authored-input slot extraction, deterministic device/issue/service/estimate/area
  sequencing, review-bound confirmation, stable booking idempotency, and a separate PostgreSQL checkpoint
  namespace. The flow uses only the five approved booking tools, does not write business data directly, and
  does not register global routing or customer replies. Focused workflow tests passed 13/13, isolated
  PostgreSQL checkpoint replay passed 1/1, the complete Agent suite passed 55/55, and the serial server
  aggregate passed 310/312 with zero failures; the two skips are existing named-container Redis outage
  checks. No booking business-data migration or later Phase 5 flow was added.

## 2026-08-06
- **P5-T03 bounded intent classifier**: Added the strict five-intent contract, bounded privacy projection from
  finalized `NormalizedTurn` values, deterministic human/status/booking/guidance precedence, unknown fallback,
  prompt-injection resistance, versioned no-tools policy, provider interface with deterministic fake, safe audit
  metadata, return-only persistence decision, and a 100-example synthetic evaluation. Focused classifier and
  evaluation tests pass with 100% curated accuracy, complete per-class recall, 100% injection compliance, and
  zero unsafe route escapes. No live provider, Tool Gateway, Core API, database, Outbox, customer reply, or
  production LangGraph route was added; P5-T04 remains pending.
- **P5-T02 secure Agent Tool Gateway**: Added the fixed six-tool registry, strict shared contracts and
  trusted invocation context, disabled-by-default configuration, PostgreSQL-backed service-identity
  authorization, fixed customer-safe Core API routes, bounded read retries, trusted booking confirmation,
  and Core API-owned booking idempotency. Gateway unit tests passed 9/9, isolated Core API integration
  passed 5/5, Agent regression passed 25/25, and the serial server aggregate passed 310/312 with zero
  failures; the only skips were the existing named-container Redis outage checks. No production LangGraph
  registration, LLM selection, channel send, customer response, or P5-T03 intent classification was added.
- **P5-T01D presence-aware multimodal turn assembly**: Added additive migration `0013` for PostgreSQL-
  authoritative normalized turns, message membership, ordered parts, quiet/max deadlines, media readiness,
  and advisory presence metadata. Added the disabled-by-default `turn-assembly` BullMQ wake-up, bounded
  finalization/reconciliation service and Worker, WAHA presence normalization, generated media-result parts,
  and mutually exclusive runtime configuration with the earlier P4 collector. Focused unit, adapter/ingress,
  migration, isolated PostgreSQL, and real Redis/BullMQ tests passed with zero skips; no live WAHA presence,
  Agent consumer, semantic grouping, or customer reply was added.

## 2026-08-05
- **P5-T01C secure media processing foundation**: Added additive migration `0012` for PostgreSQL-authoritative
  media assets, processing jobs, and strict generated results; persist-first inbound media preparation;
  opaque `media-processing` BullMQ work; bounded provider-reference streaming, MIME/signature/filename and
  image-policy validation; protected development/test storage; deterministic provider fakes; provider-pending
  production boundaries; PostgreSQL-owned retry/dead-letter/quarantine; and explicit retention/deletion
  services. Isolated PostgreSQL and Redis/BullMQ verification passed, including idempotency, concurrent claims,
  queue isolation, and temporary-file cleanup. No real media, provider credential, AI vendor, customer reply,
  OCR, document parsing, Agent routing, or P5-T01D turn assembly was added.

## 2026-08-05
- **P5-T01B multimodal message contracts**: Added the strict shared `NormalizedTurn`/`TurnPart` Zod
  contract and repository-safe inbound normalizer for text, voice, image, document, audio, video, location,
  contact, sticker, reaction, system, and unknown parts. Ordering, reply references, MIME/metadata bounds,
  strict keys, prototype-pollution rejection, and provider/secret exclusion are covered by focused tests.
  No media processing, AI, Agent routing, customer reply, database migration, or Phase 4 behavior changed;
  P5-T01C media processing and P5-T01D turn assembly remain pending.

## 2026-08-05
- **P5-T01A approved knowledge gateway**: Added the additive PostgreSQL knowledge-entry/version and audit
  schema, strict shared content contracts, staff-authorized lifecycle API, immutable-after-review transitions,
  exact-locale effective/expiry filtering, and a customer-safe internal gateway. Isolated PostgreSQL tests
  cover migrations, lifecycle/RBAC, audit attribution, publication visibility, and concurrent version
  allocation. No seed content, Admin UI, Agent consumer, public knowledge route, or P5-T01B+ implementation
  was added.
- **P5-T01 LangGraph foundation**: Added the production-disabled deterministic `ifixnow_foundation`
  StateGraph, strict versioned state, opaque conversation-derived thread IDs, read-only `ready_for_agent`
  batch projection, explicit PostgreSQL checkpoint setup with a fixed namespace, local synthetic Studio
  export, and focused security/Studio tests. Real isolated PostgreSQL verification passed setup rerun,
  durable write, new-runtime resume, two-conversation isolation, dedicated checkpoint tables, and unchanged
  business tables with no Outbox or booking writes. No model, tools, knowledge, media, presence, channel,
  customer response, or automatic Phase 4 invocation was added; P5-T01A remains next.
- **Planning correction for Phase 5 Agent scope**: Root Master Plan now records R-27 through R-31 and
  planned `P5-T01A` through `P5-T01D` for admin-managed approved knowledge, structured operational facts,
  multimodal normalization, secure media processing, and bounded presence-aware turns. Phase 4 remains
  complete and Phase 5 remains ready but unstarted; no runtime, dependency, migration, Agent, media,
  knowledge UI, or Phase 5 implementation was added.
- **Phase 4 messaging acceptance corrective gate**: Replaced sender-specific E.164 matching with a
  disabled-by-default durable PostgreSQL first-eligible-sender claim storing only internal UUIDs. The
  focused acceptance suite passed 19/19 with zero skips. One controlled direct message traversed live WAHA
  HMAC ingress, conversation ordering, `ready_for_agent`, the Outbox, and WAHA; exactly one fixed reply was
  observed. The raw WEBJS response mapping was corrected, and the already observed provider send was
  reconciled from provider evidence without a resend. WAHA restart, session stop/start, and backend
  runtime restart did not duplicate the reply; acceptance mode was disabled afterward. A reconstructed
  provider-shaped duplicate replay returned duplicate success twice without a new message, batch, Outbox
  row, or reply; exact original raw-envelope replay remains unverified because payloads are not retained.
  The file-serial aggregate passed 260/260 with zero failures or skips. No Phase 5, Agent, general customer
  workflow, or production deployment was added.
- **P4-T08 conversation ordering**: Added migration 0009 for durable batch and membership state, a
  PostgreSQL-authoritative `conversation-processing` queue boundary with opaque `{ conversationId }` jobs,
  token-owned Redis locks, bounded debounce/max-wait, deterministic ordering, and post-commit ingress
  wake-ups. The focused disposable PostgreSQL/Redis suite passed 9/9 with zero skips, including two-Worker
  serialization, lock renewal, Worker restart, namespace cleanup, and Redis stop/start recovery. A hard
  Redis stop requires a fresh queue runtime/service restart; no Agent, Outbox, Telegram, WhatsApp, or customer
  response behavior was added. P4-T08 is complete; the future Agent consumer remains pending.
- **P4-T07 live Telegram gate**: With process-injected credentials, `getMe` and `getWebhookInfo` passed;
  `getWebhookInfo` reported no Webhook configured. The existing CLI sent exactly one fixed non-PII test
  message, and the Adapter validated the returned Chat against the configured allow-listed test Chat. No
  public Webhook was registered, no inbound Update was tested, and no customer data, Redis job, Outbox row,
  or escalation ticket was created. P4-T08 remains pending.

## 2026-08-03
- **P4-T07 Telegram admin bot skeleton**: Added the disabled-by-default native-fetch Telegram admin
  adapter, exact User/Chat allow-list, authenticated bounded Webhook, update normalization and process-local
  duplicate handling, health and explicit fixed test-message operations, runtime composition, synthetic
  verification, and security/API/OKF documentation. No Telegram credentials, public Webhook, real admin
  chat, Redis job, Outbox record, escalation ticket, customer operation, or Phase 7 workflow was used;
  the real provider gate remains pending.
- **P4-T06 corrective Redis/BullMQ gate**: Ran 11 live Dispatcher integration cases with zero skips
  against a disposable localhost-only `redis:7.4.2-alpine` instance and an isolated PostgreSQL schema.
  Verified the real opaque queue contract, competing Workers, stable job-ID reuse after handled-job
  cleanup, PostgreSQL-owned retry/exhaustion, stale recovery, namespace-scoped cleanup with a surviving
  sentinel, and Redis stop/start recovery. The hard-stop scenario requires a fresh queue runtime and
  dispatcher restart. No real WAHA account or message was used; P4-T07 remains pending.
- **P4-T06 WhatsApp Outbox dispatcher**: Added the PostgreSQL-authoritative bounded scanner, opaque
  `outbound-dispatch` BullMQ producer, lease-aware delivery Worker, protected recipient boundary, durable
  submission-start transition, retry/dead-letter/outcome-unknown handling, lifecycle configuration, safe
  health projection, focused unit tests, and isolated PostgreSQL verification. The live Redis/BullMQ gate
  was pending at the initial implementation checkpoint and was completed by the corrective entry above;
  no real WhatsApp account or message was used, and P4-T07 remains pending.
- **P4-T06A Outbox delivery-safety prerequisites**: Added migration 0008, AES-256-GCM protected direct
  WhatsApp recipient targets, authenticated ingress persistence, canonical outbound-message enforcement,
  explicit Outbox leases/send phases, and stale-lease recovery primitives with focused unit and disposable
  PostgreSQL verification. No Redis jobs, dispatcher, worker, WAHA send, Provider call, real WhatsApp
  traffic, or production migration was performed; P4-T06 remains next.
- **P4-T05 authenticated WhatsApp ingress**: Added migration 0007 for unlinked direct identity/conversation
  ownership, raw-body SHA-512 HMAC verification, bounded private webhook handling, supported-event and
  message deduplication, transactional persist-first PostgreSQL writes, and synthetic isolated integration
  coverage. Groups, session-status events, JSON persistence, queues, outbox delivery, Agent processing,
  customer linking, and real WhatsApp traffic remain outside this task.
- **P4-T05A WhatsApp customer identity policy**: Accepted unlinked-first direct WhatsApp identities and
  conversations with explicit Core API verification or audited staff-assisted linking, unsupported group
  customer operations, nullable-ownership migration/repository planning, and focused identity-linking
  threat analysis. No migration, ingress, customer linking, or runtime messaging code was implemented;
  P4-T05 can resume after its additive persistence prerequisite.
- **P4-T04 WAHA WhatsApp adapter**: Added a disabled-by-default, replaceable WAHA WEBJS adapter with bounded
  native-fetch transport, text-send mapping, channel-neutral inbound/session/ACK normalization, explicit
  error categories, redacted configuration, synthetic tests, and read-only local verification guidance.
  Webhook ingress, persistence, deduplication, outbox delivery, and real account/message workflows remain
  pending; P4-T05 is next.
- **P4-T03 WAHA deployment foundation**: Added a digest-pinned ARM64 WEBJS Compose service with
  localhost-only exposure, injected API/HMAC secrets, named session persistence, bounded health/resource/
  log controls, static validation, and a disposable local smoke-test runbook. No account pairing, adapter,
  webhook receiver, message ingestion, queue worker, or production deployment was added; P4-T04 remains next.
- **P4-T02 messaging persistence**: Added migration 0006 for channel identities, conversations, additive
  channel-neutral messages, inbound events, and outbox records; added PostgreSQL repositories, safe mappers,
  transaction-aware claims, JSON fail-closed compatibility, focused PostgreSQL integration tests, and
  documentation. WAHA/Telegram connectors, queue workers, outbox dispatch, Agent integration, and production
  cutover remain pending.
- **P4-T01 corrective Redis verification**: Ran all 23 queue/config/integration cases against a pinned
  disposable localhost-only `redis:7.4.2-alpine` instance; corrected final-failure/restart test races,
  verified sentinel-safe cleanup and reconnect, and updated PostCSS to 8.5.25 so `npm audit` reports zero
  vulnerabilities. BullMQ 5.81.3 still carries deprecated `cron-parser@4.9.0`; production/multi-instance
  Redis and P4-T02 remain pending.
- **P4-T01 Redis/BullMQ foundation**: Added validated environment-specific queue configuration, centralized
  BullMQ registry and retry/retention defaults, Redis lifecycle and internal health, bounded shutdown, safe
  test-target cleanup, and focused queue tests. Local queues remain disabled by default; no Redis service or
  messaging workflow was provisioned, and P4-T02 remains next.
- **P3-T04 HTTP transport hardening**: Added validated exact-origin CORS and preflight handling, trusted
  proxy/Host/protocol checks, production-like HTTPS/HSTS guards, security headers/CSP, bounded request
  headers and endpoint bodies, in-process category rate limits, client retry metadata, focused security
  tests, and updated security/API/OKF documentation. Distributed limits, deployed TLS/proxy provisioning,
  edge enforcement, and operational monitoring remain pending.

## 2026-08-02
- **P3-T03 secret injection and plaintext prevention**: Added the central validated provider-secret
  boundary, metadata-only admin settings, legacy JSON detection, safe-reference handling, recursive error/
  diagnostic redaction, read-only audit and migration-plan commands, fictional-secret tests, environment
  examples, and security/OKF documentation. Deployment-platform binding, external rotation, and incident
  response remain operator work; P3-T04 remains next.
- **P3-T02 scoped Agent service identities**: Added PostgreSQL-backed machine identities, explicit service
  scopes, hashed one-time bearer credentials, staff-only lifecycle management, immediate-revoke rotation,
  revocation, expiration cleanup, service-principal middleware, CLI safeguards, JSON fail-closed behavior,
  isolated PostgreSQL tests, and updated API/security/OKF documentation. Agent endpoint integration,
  production credential provisioning, secret migration, service-action audit events, and distributed
  rate limiting remain pending.
- **P3-T01 staff authentication and RBAC**: Added PostgreSQL staff users, roles, permissions, scrypt
  password verification, opaque hashed-cookie sessions, protected staff routes, final-admin safeguards,
  authenticated actor attribution, login lockout, frontend login/session state, bootstrap/cleanup commands,
  focused isolated tests, and updated security/API/dashboard knowledge. Service identities and production
  provisioning remain pending.
- **P2-T06 PostgreSQL runtime cutover and operational verification**: Added explicit `PERSISTENCE_DRIVER`
  composition for PostgreSQL and JSON compatibility modes, PostgreSQL runtime repository coverage,
  transaction-bound booking/idempotency writes, readiness/liveness checks, graceful pool shutdown,
  controlled database-failure responses, isolated concurrency/restart/import/backup verification, and the
  runtime cutover/rollback runbook. Production data import and production cutover remain pending.
- **P2-T05 PostgreSQL test database safety**: Added fail-closed `TEST_DATABASE_URL` validation, generated
  schema lifecycle with guarded cleanup, protected temporary JSON fixtures, concurrency/restart and
  backup/restore tests, a safe full server suite, and the PostgreSQL test recovery runbook. Runtime API
  persistence remains JSON-backed and PostgreSQL cutover remains pending.
- **P2-T04 JSON import tooling**: Added a guarded dry-run/apply JSON-to-PostgreSQL importer using the
  P2-T03 repositories, checksum-verified external backups, conflict/duplicate findings, safe reports,
  transactional reconciliation, fictional fixtures, focused tests, and operator documentation. The
  active API remains JSON-backed; runtime cutover and production execution remain pending.
- **P2-T03 PostgreSQL repository interfaces**: Added booking, message, settings, and idempotency repository
  contracts; direct parameterized `pg` implementations and mappers; stable repository errors; explicit
  transaction handling; JSON compatibility adapters; SQL/transaction/interface tests; and the repository
  documentation boundary. The active API remains JSON-backed with no automatic selection, dual write, or
  cutover. PostgreSQL integration was not run because no explicit safe test database was available; JSON
  import and runtime cutover remain for P2-T04.
- **P2-T02 PostgreSQL core schema migrations**: Added `pg@8.22.0`, guarded migration/status commands,
  SQL-first migrations with checksums and advisory locking, initial booking/status/idempotency/message/
  staff/settings schema, fail-closed test-database configuration, and safe static migration tests. The
  current API remains JSON-backed; PostgreSQL integration was not run because no explicit test database was
  available. Repository implementation, JSON import, and runtime cutover remain deferred to P2-T03/P2-T04.
- **P2-T01 PostgreSQL access approach**: Added ADR-011 selecting direct `pg` behind repository interfaces,
  SQL-first versioned migrations, explicit transaction boundaries, isolated PostgreSQL testing, and
  controlled JSON import. Package installation, migration tooling, repositories, schema, and database
  implementation remain pending; P2-T02 is next.
- **P1-T06 idempotent booking creation**: Added validated `Idempotency-Key` handling, canonical SHA-256
  booking fingerprints, same-process reservation/replay/conflict behavior, isolated JSON idempotency
  storage, frontend retry-key lifecycle, uncertain-outcome messaging, focused temporary-storage tests,
  API documentation, and updated OKF. PostgreSQL transactions, distributed locking, refresh recovery, and
  exactly-once semantics remain deferred.
- **P1-T05 shared Zod API contracts**: Added the approved `zod` runtime dependency, shared browser/Node
  contract modules, backend request/response validation, frontend response parsing, standard error
  envelopes, and explicit public/staff projections. Added safe contract coverage while leaving P1-T06
  idempotency, PostgreSQL persistence, production authentication, messaging, and Agent runtime work
  deferred.
- **P1-T04 production booking fallback removal**: Removed browser-generated references and the in-memory
  booking store from the frontend submission path. Booking success now requires a validated Core API
  response; network/HTTP/invalid-response failures remain visible and retryable. Added safe boundary tests,
  build/lint coverage notes, and updated booking-flow documentation. Full idempotent retry semantics remain
  deferred to P1-T06.
- **P1-T03 repair-issue taxonomy**: Made the backend taxonomy authoritative with stable IDs, EN/TR
  translations, active/applicability/display-order/pricing metadata; moved website selectors and summaries
  to `GET /api/repair-issues` with visible failure handling; added narrow legacy-label compatibility and
  safe taxonomy tests. P1-T04 mock booking fallback remains deferred.
- **P1-T02 pricing authority**: Made the Core API estimator authoritative for TRY pricing, added
  customer-safe assumptions/version/validity metadata and bounded custom-device manual assessment,
  recomputed booking estimates server-side, moved the wizard to API-driven estimates, and added safe
  pricing contract tests. Repair-issue taxonomy unification and mock-fallback removal remain deferred.
- **P1-T01 catalog authority**: Expanded the backend catalog to cover current website device selections,
  moved customer and staff catalog consumers to `GET /api/devices`, validated known IDs, and preserved a
  bounded explicit custom-device path. Added safe catalog tests; pricing, repair-issue authority, and the
  browser-only mock booking fallback remain deferred.
- **P0-T05 delivery and environment plan**: Added the accepted delivery baseline for development, test,
  staging, production, configuration and secrets, deployment topology, CI/CD, migrations, backups,
  rollout, rollback, incidents, and operational readiness. Updated OKF links while keeping runtime
  infrastructure, CI/CD, staging, production, backups, monitoring, and deployment implementation pending.
- **P0-T04 system threat model**: Added the accepted baseline threat model, asset classification, trust
  boundaries/data flows, threat register, abuse cases, and security-control roadmap. Updated OKF links
  while keeping runtime security controls pending unless verified.
- **P0-T03 shared architecture contracts**: Added CONTRACT-001 through CONTRACT-007 and the contracts
  index, defining accepted conceptual contracts for normalized inbound/outbound messages, booking
  drafts, Tool Gateway requests/results, error envelopes, escalation ticket state, and health status.
  Updated OKF references while keeping runtime implementation pending.
- **P0-T02C final Phase 0 ADRs**: Added ADR-007 through ADR-010 and updated the ADR index, accepting an
  explicit LangGraph StateGraph for future customer orchestration, LangSmith observability with
  application-side privacy redaction, individual staff auth plus scoped service identities, and durable
  inbox/outbox processing with database-enforced idempotency. Updated OKF references and deferred
  implementation notes.
- **P0-T02B messaging ADRs**: Added ADR-004 through ADR-006 and updated the ADR index, accepting
  Redis/BullMQ for operational asynchronous processing, WAHA Core with WEBJS behind a replaceable
  WhatsApp adapter for the pilot, and durable Telegram escalation tickets. Updated OKF references and
  deferred-decision notes while keeping implementation pending.
- **P0-T02A foundational ADRs**: Added ADR-001 through ADR-003 and the ADR index, accepting PostgreSQL as
  future durable production persistence, the Core API as the authoritative business-data boundary, and a
  separately started future Agent runtime inside the monorepo. Updated OKF links, open questions, and
  implementation-pending notes without changing runtime behavior.

## 2026-08-01
- **P0-T01 baseline audit**: Added `docs/architecture/current-system-baseline-audit.md` after comparing
  the current React frontend, Node HTTP backend, JSON persistence, API routes, booking schema/status
  sets, catalog/pricing paths, security posture, tests, and deployment gaps against OKF. Updated
  `project/open-questions.md` with the audit's remaining human-decision points.

## 2026-07-25
- **Back-glass repair option**: Added the customer-facing `back_glass` repair type to the booking wizard
  and updated booking-flow/open-question docs so the old “backend-only back_glass” gap is no longer
  documented as current.
- **Device catalog bridge**: Documented that the admin Pricing UI now merges backend devices, persisted
  custom devices, and missing storefront `DEVICE_MODELS` entries, persisting priced storefront-only
  models into `customDevices` with stable `storefront:*` ids.
- **Initialization**: Created the initial OKF bundle (`okf/`) and repository-root `AGENTS.md` by
  investigating the repository (frontend `src/`, backend `server/`, `docs/API_CONTRACTS.md`,
  `DESIGN.md`, config files, and `server/tests/api.test.js`). Documented the frontend/backend
  architecture, REST API, booking lifecycle, voice/maps integrations, and known gaps (catalog/currency
  unification, plaintext AI key storage, open staff auth by default, undocumented deployment/CI).
