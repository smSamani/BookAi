# P8-T07: Online Monitoring and Alerts

- Status: Implemented process-local monitoring foundation
- Implementation: `server/services/onlineMonitoring.js`
- Contract versions: `online-monitoring-snapshot-v1`, `online-alert-event-v1`
- Scope: metrics, health observations, deterministic alerts, budget observations, and safe internal events

## Responsibility

P8-T07 observes operational behavior without becoming an authority for bookings, messages, queues,
escalation tickets, traces, or evaluator results. PostgreSQL, Redis/BullMQ, the WhatsApp adapter,
Telegram services, LangSmith tracing, and the deterministic evaluators remain the owners of their
respective state. Monitoring receives bounded observations and produces read-only snapshots and alert
events.

The implementation is intentionally process-local. It does not add a database table, Redis key, queue,
external monitoring provider, network call, dashboard, staff route, or customer-facing alert. A process
restart clears the in-memory observation window and does not fabricate resolution events.

## Contracts

`shared/contracts/onlineMonitoring.js` exposes strict Zod contracts:

- `online-monitoring-snapshot-v1` contains a bounded metric list, component health projections, active
  alert projections, sink state, and bounded recorder counters.
- `online-alert-event-v1` contains only a rule, severity, lifecycle state, low-cardinality component and
  environment, safe reason code, bounded values, timestamps, and delivery status.

Unknown keys, unknown metric names, non-allow-listed labels, unsafe identifiers, non-finite values, and
unbounded collections are rejected. Parsed snapshots and events are deeply frozen.

## Metric ownership

Metrics are recorded only where a source can be identified:

| Group | Current source | Examples |
| --- | --- | --- |
| WhatsApp | Outbox delivery outcome hook or an explicit connector observation | outbound count, latency, dead letters, outage duration |
| Queue | Existing queue health projection | pending jobs, failed jobs, ready workers |
| Outbox | Existing dispatcher health projection | pending, eligible, processing, stale, outcome-unknown, dead-letter |
| Agent | Explicit Agent event boundary, existing processing health, or P8-T08 observation | runs, workflow runs, booking completions, tool errors, latency, bounded token counts |
| Telegram/escalation | Existing notification worker event and health projections | notification failures, pending items, escalation counts |
| LangSmith | Existing tracing `getStats()` and health projection | queued, exported, sampled out, failed, timeout, queue depth, outage |
| Evaluators | Validated P8-T06 result | runs, failures, unavailable, critical failures, redaction failures |
| Budgets | P8-T08 pure evaluator and supplied authoritative observations | bounded latency samples, token counts, latency/cost breach counts, unavailable evidence |

No raw customer content, phone number, email, address, provider ID, queue job ID, WhatsApp JID,
Telegram ID, prompt, model output, token, secret, or database URL is accepted by the monitoring
contract. Metric labels are a small fixed set of low-cardinality values such as environment, workflow,
locale, channel, outcome, and error category.

WhatsApp health is observed only when the connector supplies a normalized observation. P8-T07 does not
call WAHA or any provider solely to collect monitoring data.

## Recorder and snapshots

`createOnlineMonitoringService` provides bounded counter, gauge, and duration recording. Duration
samples are capped and expose a deterministic p95 projection. Metric entries, alert state, event history,
and dropped-event counters are bounded by `ONLINE_MONITORING_*` configuration. Snapshots are read-only
and can be consumed by a future internal AI Operations boundary without exposing the detailed projection
through the existing public health routes.

The runtime adds the service under `runtime.services.onlineMonitoring` and includes a minimal monitoring
self-health summary in the internal runtime health object. `/api/health` and public readiness continue to
return their existing minimal projections.

## Alert rules

The deterministic rules are:

- WhatsApp outage beyond the configured duration: critical.
- Outbox pending/oldest-age backlog threshold: warning.
- Booking tool error rate above threshold after the minimum sample count: critical.
- Critical evaluator failure: critical.
- PII-redaction evaluator failure: critical.
- Telegram notification failure or excessive delay: warning.
- Duplicate-booking prevention surge: warning.
- LangSmith degraded telemetry: warning; disabled/unconfigured telemetry is an informational
  `unconfigured` event.

Thresholds are bounded process configuration. Defaults are five minutes for a connector outage, 100
pending Outbox records, 15 minutes for oldest Outbox age, a 25% booking-tool error rate after ten
samples, one critical evaluator failure, 15 minutes for Telegram delay, one Telegram failure, five
duplicate-prevention events, and a 50% LangSmith failure-rate setting reserved for later aggregation. P8-T08
adds only bounded `agent.local_run_latency_ms`, `agent.customer_response_latency_ms`,
`outbox.delivery_latency_ms`, token-count, breach-count, and unavailable-evidence metrics. It does not add
an alert rule or alter any existing threshold.

## Alert lifecycle

Each rule uses a stable key of `rule:component:environment`. At most one active state exists for a key.
The first observation emits `active` (or `unconfigured`) once; repeated observations update the last-seen
state without an alert storm. A healthy observation emits one `resolved` event. `suppressed` is used if
the bounded active-alert capacity is exhausted. Alert delivery is `unconfigured` unless an explicitly
injected internal test sink is present, `disabled` when monitoring or the sink is disabled, and `failed`
only when that injected sink rejects synchronously. No external alert provider is configured by this task.

The lifecycle is event/health-driven and has no new periodic timer. Existing queue, Outbox, conversation,
media, and escalation workers retain their own lifecycle and scheduling responsibilities. Alert
evaluation is safe to repeat and has no business side effects.

## Health and failure isolation

Component health observations are mapped to the existing health vocabulary. Monitoring degradation does
not change persistence readiness, queue ownership, booking authority, message delivery, escalation state,
or LangSmith behavior. Monitoring callbacks are best effort; the Outbox delivery outcome hook protects
the delivery path from recorder failures.

LangSmith remains optional observability. A LangSmith outage or disabled configuration is represented as
degraded/unconfigured telemetry and does not block customer service. The tracing adapter remains the only
owner of provider export and retry behavior.

## Configuration

The centralized resolver is `server/config/onlineMonitoring.js`. Monitoring is enabled by default with an
internal, non-external sink that records safe process-local events. It can be disabled with
`ONLINE_MONITORING_ENABLED=false`; no secret or production `.env` file is changed by this task. P8-T08
budget collection is separately disabled by default through `server/config/costLatencyBudgets.js` and
`COST_LATENCY_BUDGETS_ENABLED=false`. All
thresholds, capacities, and sample bounds reject malformed, negative, non-finite, or unbounded values.

## Deferred boundaries

- P8-T09 now owns release-gate enforcement in CI; deployment promotion and external operations remain deferred.
- P8-T08 owns pure cost and latency policy evaluation, but not release or deployment decisions.
- A later operations task may select an external alert sink, retention model, dashboard, permissions,
  and durable monitoring history.
- WhatsApp provider probing, synthetic journeys, incident routing, and production on-call policy remain
  operational work.

## Evidence

- [Online monitoring contract](../../shared/contracts/onlineMonitoring.js)
- [Online monitoring configuration](../../server/config/onlineMonitoring.js)
- [Online monitoring service](../../server/services/onlineMonitoring.js)
- [Focused monitoring tests](../../server/tests/online-monitoring.test.js)
- [Cost and latency budget contract and service](../../docs/architecture/cost-latency-budgets.md)
- [Focused budget tests](../../server/tests/cost-latency-budgets.test.js)
- [Health status contract](contracts/CONTRACT-007-health-status.md)
- [P8-T06 deterministic evaluators](deterministic-evaluators.md)
