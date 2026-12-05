# CONTRACT-007: Health Status

- Status: Accepted contract with P8-T07 internal runtime integration
- Implementation: Internal health projections and monitoring self-health implemented; public detailed health remains pending
- Date: 2026-08-02
- Owners: Platform health and operations boundary
- Consumers: Core API, Agent runtime, queue workers, WhatsApp connector, Telegram bot, staff/AI Operations views
- Related ADRs:
  - [ADR-003: Agent runtime boundary](../decisions/ADR-003-agent-runtime-boundary.md)
  - [ADR-004: Redis and BullMQ asynchronous processing](../decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-005: WAHA WhatsApp adapter pilot](../decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-008: LangSmith privacy and redaction](../decisions/ADR-008-langsmith-privacy-redaction.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-03, R-14, R-15, R-16, R-18, R-19, R-21, R-22, R-23, R-24, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; health/readiness and AI Operations work

## Purpose

Define a common health representation for infrastructure, services, connectors, workers, and future AI
Operations views. The runtime now reports the existing component projections to the process-local P8-T07
monitoring service; a staff-facing detailed health surface remains pending.

## Ownership and authority

The platform health and operations boundary owns this contract. Each component reports local checks; an
operations view may aggregate them, but aggregation does not alter authoritative component state.

## Trust boundary

Health endpoints are operational interfaces and must not expose secrets, raw customer data, provider
payloads, or unrestricted diagnostics. Public endpoints expose minimal information; detailed health
requires staff authorization.

## Contract shape

```ts
interface HealthStatusV1 {
  version: 1;
  component: {
    name: string;
    type:
      | "frontend"
      | "core_api"
      | "database"
      | "redis"
      | "queue"
      | "worker"
      | "agent"
      | "whatsapp_connector"
      | "telegram_bot"
      | "langsmith"
      | "external_dependency";
    instanceId?: string;
    releaseVersion?: string;
  };
  status: "healthy" | "degraded" | "unhealthy" | "unknown" | "disabled";
  checks: Array<{
    name: string;
    status: "pass" | "warn" | "fail" | "unknown";
    observedAt: string;
    latencyMs?: number;
    code?: string;
    safeMessage?: string;
  }>;
  observedAt: string;
  capabilities?: Record<string, boolean>;
  metrics?: {
    queueDepth?: number;
    oldestPendingAgeSeconds?: number;
    failureCount?: number;
  };
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `component` | Required | Component-generated trusted | internal | Identifies component without secrets. |
| `status` | Required | Component-derived trusted | public/internal | Machine-readable aggregate status. |
| `checks` | Required | Component-derived trusted | internal/customer-safe | Detailed checks may require staff auth. |
| `observedAt` | Required | Component-generated trusted | public/internal | ISO 8601 UTC timestamp; stale data is not current. |
| `capabilities` | Optional | Component-derived trusted | internal/customer-safe | Represent unsupported receipts/features honestly. |
| `metrics` | Optional | Operational metadata | internal | Queue/backlog metrics, not customer data. |

## Required validation

- Require `component.name`, `component.type`, `status`, `checks`, and `observedAt`.
- Validate check statuses and component types against the enum.
- Ensure public health responses remove sensitive check details.
- Require stable machine codes for alerting.
- Reject health reports that include secrets, customer PII, raw provider payloads, or raw connector
  session data.

## Lifecycle and state rules

Health observations are point-in-time records. Stale health data must not be treated as current. A
process can be alive but not ready. Dependency health may degrade a component without making the whole
journey unavailable. Component health and end-to-end synthetic journey health are separate.

## Privacy and data classification

Public liveness may be `public`. Detailed checks, instance IDs, release versions, queue metrics, and
dependency codes are `internal`. Secrets and customer data are prohibited.

## Idempotency and correlation

Health checks are read-only and do not require business idempotency. If health data is stored, each
observation should have its own operational record and not be confused with Agent run, queue job, inbox,
outbox, booking, or ticket IDs.

## Compatibility and versioning

This contract is `version: 1`. Adding component types, capabilities, or metrics requires consumer review.
Changing status meanings or forcing consumers to parse `safeMessage` is breaking.

## Invalid examples

- A public health response includes API keys, customer names, phone numbers, or raw connector session
  payloads.
- `status: "healthy"` is returned for an Agent disabled by kill switch.
- LangSmith outage is treated as loss of authoritative audit data.
- Queue backlog and Redis outage are collapsed into one ambiguous string.

## Valid example

```json
{
  "version": 1,
  "component": {
    "name": "agent-worker",
    "type": "agent",
    "instanceId": "agent-local-fictional"
  },
  "status": "degraded",
  "checks": [
    {
      "name": "database_readiness",
      "status": "pass",
      "observedAt": "2026-08-02T00:50:00Z",
      "latencyMs": 12,
      "code": "DATABASE_READY"
    },
    {
      "name": "langsmith_export",
      "status": "warn",
      "observedAt": "2026-08-02T00:50:00Z",
      "code": "OBSERVABILITY_DEGRADED",
      "safeMessage": "Tracing export is temporarily unavailable."
    }
  ],
  "observedAt": "2026-08-02T00:50:00Z",
  "capabilities": {
    "customerMessaging": true,
    "traceExport": false
  }
}
```

## Failure behavior

Database unavailability is critical for durable operations. Redis outage must not corrupt authoritative
data. LangSmith outage normally degrades observability, not customer service. WhatsApp disconnected or
QR-required must be visible. Agent disabled by kill switch is `disabled`, not falsely healthy.

## Deferred decisions

- Exact liveness/readiness endpoint expansion.
- External alert sink and retention policy. P8-T07 defines bounded deterministic rules and internal event
  delivery status, but does not select a production alert provider.
- Staff-visible diagnostic detail.
- Queue metrics names.
- Synthetic journey definitions.
- Durable health aggregation and retention.
- Connector-specific mapping tables.
- Dashboard layout and permissions.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- Health and readiness endpoints.
- P4 queue monitoring.
- WAHA session monitoring.
- Telegram bot health.
- P8/P9 AI Operations monitoring.
- P8-T07 -- Online monitoring and alerts (implemented process-local metrics, alert lifecycle, and health
  integration; external operations binding remains pending).

## Evidence

- [ADR-003](../decisions/ADR-003-agent-runtime-boundary.md) requires independently restartable services
  with health/readiness boundaries.
- [ADR-004](../decisions/ADR-004-redis-bullmq-asynchronous-processing.md) requires queue metrics and
  health later.
- [ADR-008](../decisions/ADR-008-langsmith-privacy-redaction.md) states LangSmith is observability, not
  system of record.

## Health distinctions

- `liveness`: whether the process is running.
- `readiness`: whether the process can safely serve or process work.
- `dependency health`: status of required or optional dependencies.
- `operational health`: backlog, retries, dead letters, connector sessions, and kill switches.
- `end-to-end synthetic health`: test journeys that prove a complete customer/admin path is working.
