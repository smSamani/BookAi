# Cost and Latency Budgets

## Status and responsibility

P8-T08 adds a bounded, deterministic policy boundary for latency and cost evidence. It separates four
things that must not be conflated:

1. an observed value;
2. a reviewed budget policy;
3. a pure budget evaluation;
4. a bounded monitoring observation of the result.

This task does not make a release decision. P8-T09 now consumes budget results in its repository CI release
profiles; deployment and promotion interpretation remain later delivery work. A budget result never blocks
a customer response, changes model selection, rejects a booking, pauses a queue, or triggers rollback.

## Authority and current evidence

The authority order is:

1. PostgreSQL local-run timestamps and committed local-run duration;
2. application-owned Outbox/message timestamps and delivery latency;
3. provider usage and pricing only when an existing provider adapter supplies authoritative, normalized data;
4. LangSmith and online monitoring as non-authoritative observability;
5. in-memory derived values only for the current bounded process window.

The current repository has authoritative local-run duration fields and Outbox delivery latency events. The
current LangSmith adapter exposes queue/export counters, not provider token usage or cost. The deterministic
customer-response flow does not make a model call. Consequently, current cost evaluation is explicitly
`unavailable` or `not_applicable`; no pricing table, token estimate, or zero-cost claim is introduced.

## Contracts

`shared/contracts/costLatencyBudgets.js` defines strict, frozen contracts:

- `latency-budget-policy-v1` describes scope, millisecond unit, aggregation, UTC window, budget, and minimum
  sample count.
- `cost-budget-policy-v1` describes scope, ISO 4217 currency, monetary minor units, aggregation, UTC window,
  budget, and minimum sample count.
- `latency-observation-v1` and `cost-observation-v1` describe safe observations without customer, channel,
  prompt, provider-payload, credential, or database fields.
- `budget-evaluation-result-v1` reports `within_budget`, `exceeded`, `unavailable`, `not_applicable`, or
  `invalid`.

Latency scopes are limited to evidence currently supported by the application boundary: `local_run`,
`customer_response`, `outbox_delivery`, and `agent_run`. A scope is not enabled merely because a future
Master Plan example names it.

## Latency semantics

Milliseconds are canonical. Windows are normalized to UTC and use the half-open interval `[startAt, endAt)`.
Boundary equality for a budget is within budget: `observed <= budget`. No tolerance is implicit.

Terminal duration is authoritative only when the evidence is complete and non-contradictory. A running run,
missing terminal timestamp, clock regression, negative duration, or mismatched supplied duration is never
converted into a fabricated terminal latency. Such evidence is `unavailable` or `invalid` with a bounded
reason code.

Supported latency aggregations are average, median, p95, and maximum. P95 uses a deterministic sorted rank
(`ceil(0.95 * n)`) and a policy minimum sample count. Empty or insufficient windows are `unavailable`, not
zero. Duplicate observations with the same safe observation key count once; observations without a key are
treated as separate evidence supplied by the caller.

## Cost and token semantics

Money is represented in validated ISO 4217 currency and integer minor units. Currencies are never mixed.
Token counts are bounded integers and remain counts only; token text, prompts, outputs, and provider payloads
are never stored or logged.

An authoritative cost observation requires provider usage evidence, a resolved provider model revision, an
exact pricing identity, a pricing-source version, currency, and a provider-supplied cost. A configured model
alias alone is not a pricing identity. Missing pricing or missing cost is `unavailable`, with
`PRICING_IDENTITY_UNRESOLVED` or `COST_EVIDENCE_UNAVAILABLE` as appropriate. The evaluator never derives
cost from text length, character count, model name, or estimated tokens.

The current deterministic response path is `not_applicable` for model usage and cost. A future adapter may
provide normalized authoritative usage and cost to this contract without changing the customer flow.

## Configuration

`server/config/costLatencyBudgets.js` owns strict bounded configuration. The global feature defaults to
disabled and has no silent policy thresholds. Reviewed trusted definitions may configure latency and cost
policies in code-owned configuration; environment variables only control the explicit enable flag and sample
bounds. There is no environment-controlled arbitrary pricing injection.

The example environment contains safe placeholders only:

- `COST_LATENCY_BUDGETS_ENABLED=false`;
- bounded `COST_LATENCY_BUDGETS_MAX_SAMPLES`;
- bounded `COST_LATENCY_BUDGETS_MINIMUM_SAMPLE_COUNT`.

Invalid configuration fails closed for budget evaluation while leaving customer service available. Policy
configuration is immutable after resolution.

## Monitoring integration

`server/services/costLatencyBudgets.js` is a pure-evaluation boundary with an injectable clock. It rejects
observation batches above the configured bounded sample limit before normalization and can feed
authoritative latency samples and token counts into the existing P8-T07 process-local monitor. New bounded
metric names are:

- `agent.local_run_latency_ms`;
- `agent.customer_response_latency_ms`;
- `outbox.delivery_latency_ms`;
- `agent.model_input_tokens`;
- `agent.model_output_tokens`;
- `agent.model_total_tokens`;
- `budget.latency_breaches`;
- `budget.cost_breaches`;
- `budget.evidence_unavailable`.

No customer or business identifier is a label. Budget breaches are observations only. They do not create a
new P8-T07 alert rule, external notification, dashboard record, durable telemetry table, or release gate.
Existing P8-T07 alert thresholds and lifecycle remain unchanged.

## Failure isolation and restart behavior

Budget evaluation is in-memory and bounded. It does not write PostgreSQL, Redis, Outbox, bookings,
escalation tickets, or local-run records. It does not call a model, provider, LangSmith, WhatsApp, or
Telegram. Monitoring callback failures are isolated from the result and customer path. Process restart does
not fabricate or restore historical samples; authoritative local-run and Outbox evidence remains owned by
their existing stores and can be supplied again by a later observation.

Budget observations are not application retries. Repeated evaluation of the same safe observation is
deterministic, and a repeated keyed observation is not double-counted within one evaluation.

## Privacy boundary

Budget contracts reject unknown fields and contain no customer name, phone, email, address, postcode,
booking/reference/ticket/conversation identifier, raw question, prompt, output, tool payload, provider
payload, API key, token, cookie, session data, database URL, or private reasoning. Only bounded scope,
workflow-safe source, timing, counts, currency, cost minor units, safe model/pricing metadata, policy version,
and bounded reason codes may be supplied.

## Deferred boundaries

The following remain outside P8-T08:

- pricing registry approval and live provider usage integration;
- durable cost telemetry and historical retention;
- operational dashboards and external alert sinks;
- CI release blocking or deployment decisions;
- model, prompt, graph, booking, pricing, status, guidance, escalation, channel, and Agent behavior changes;
- automated rollback and Phase 9 AI Operations work.

## Verification

`server/tests/cost-latency-budgets.test.js` covers strict contracts, UTC windows, boundary equality,
negative/regressed/open/missing latency evidence, minimum samples, median/p95/maximum, keyed duplicate
observations, authoritative cost identity, token relationships, currency mismatch, unavailable/not-applicable
semantics, bounded configuration, privacy, monitoring integration, and side-effect isolation. Existing
P8-T07 tests remain a regression gate.
