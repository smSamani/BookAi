# Operational Readiness Checklist

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define future readiness gates for staging and production. This checklist is not evidence that the system
is ready today. Do not mark items complete unless verified by implementation, tests, deployment evidence,
or an approved operational record.

P3-T04 implements and verifies the application-side HTTP controls in isolated tests. The production gates
below remain incomplete until staging/production proxy, TLS, edge-limit, monitoring, and smoke-test evidence
exists.

## Status Vocabulary

Use these statuses conceptually:

```text
Not started
In progress
Blocked
Ready for staging
Ready for production
Not applicable
```

## Checklist

| Area | Gate | Required for | Current status |
| --- | --- | --- | --- |
| Architecture | ADR-001 through ADR-010 are accepted and consistent with runtime plan. | Staging | In progress |
| Architecture | Runtime boundaries match Core API, Agent, worker, connector, and persistence decisions. | Production | Not started |
| Architecture | Shared contracts are implemented as runtime validation schemas. | Production | Not started |
| Security | Threat-model Critical risks are addressed or explicitly accepted. | Production | Not started |
| Security | Public rate limits exist for booking, tracking, chat, voice, and webhooks. | Production | Not started |
| Security | CORS is restricted to approved origins. | Production | Not started |
| Security | TLS is active for all customer and staff public routes. | Staging, production | Not started |
| Authentication | Staff routes fail closed. | Production | Not started |
| Authentication | Individual staff authentication exists. | Production | Not started |
| Authentication | Server-side RBAC exists. | Production | Not started |
| Authentication | Agent service identity exists. | Production | Not started |
| Authentication | Telegram admin allow-list works. | Production | Not started |
| Secrets | Secrets are not stored in JSON. | Production | Not started |
| Secrets | Platform secret injection exists. | Staging, production | Not started |
| Secrets | Secret rotation and revocation are supported. | Production | Not started |
| Secrets | CI/CD masks secrets. | Staging, production | Not started |
| Database | PostgreSQL is authoritative. | Production | Not started |
| Database | JSON production writes are disabled after cutover. | Production | Not started |
| Database | Versioned migrations exist. | Staging, production | Not started |
| Database | Migration status is observable. | Staging, production | Not started |
| Database | JSON import dry run, validation, backup, duplicate handling, cutover, and recovery are documented. | Production | Not started |
| Queue | Redis and BullMQ are configured as operational queues only. | Staging, production | Not started |
| Queue | Queue retry/dead-letter behavior is tested. | Production | Not started |
| Queue | Conversation ordering is tested. | Production | Not started |
| Queue | Database-backed idempotency prevents duplicate side effects. | Production | Not started |
| Messaging | Webhook authentication exists. | Production | Not started |
| Messaging | Inbox/outbox exists. | Production | Not started |
| Messaging | Outbox retry and reconciliation are tested. | Production | Not started |
| Messaging | WAHA is private. | Staging, production | Not started |
| Messaging | Dedicated WhatsApp number is used. | Production | Not started |
| Messaging | Connector health states are visible. | Production | Not started |
| Agent | Agent runs as a separate process/service. | Staging, production | Not started |
| Agent | Agent tools are scoped to customer-safe Core API operations. | Production | Not started |
| Agent | Booking confirmation gate works. | Production | Not started |
| Agent | Cross-customer isolation tests pass. | Production | Not started |
| Agent | Agent kill switch works. | Production | Not started |
| Agent | Human takeover remains available when Agent automation is enabled. | Production | Not started |
| Observability | Structured logs include request IDs, environment identity, and release SHA. | Staging, production | Not started |
| Observability | Health/readiness endpoints exist. | Staging, production | Not started |
| Observability | Public health exposes minimal information. | Production | Not started |
| Observability | Detailed health requires staff authorization. | Production | Not started |
| Observability | LangSmith redaction tests pass. | Production | Not started |
| Observability | Local audit records exist. | Production | Not started |
| Observability | A LangSmith outage does not block customer service. | Production | Not started |
| Observability | Monitoring and alerts exist. | Production | In progress |
| Backups | Automated PostgreSQL backups succeed. | Production | Not started |
| Backups | Backup failure alerts exist. | Production | Not started |
| Backups | Restore test succeeds. | Production | Not started |
| Backups | RPO and RTO are approved. | Production | Blocked |
| CI/CD | Lockfile install, lint, tests, OKF validation, docs links, and scans run in CI. | Staging, production | In progress |
| CI/CD | P8-T09 release gate blocks required failed/unavailable evidence and retains a safe manifest. | Staging, production | In progress |
| CI/CD | Immutable artifacts are built and retained. | Staging, production | Not started |
| CI/CD | Manual production approval is recorded. | Production | Not started |
| Domains and TLS | Production tracking domain is correct. | Production | Not started |
| Domains and TLS | No localhost or staging URLs are emitted in production messages. | Production | Not started |
| Domains and TLS | Customer-facing URLs never expose internal service names. | Production | Not started |
| Testing | Test storage is isolated. | Staging, production | Not started |
| Testing | Contract tests pass. | Production | Not started |
| Testing | Idempotency tests pass. | Production | Not started |
| Testing | Worker restart tests pass. | Production | Not started |
| Testing | Staging smoke tests pass over HTTPS. | Production | Not started |
| Incident response | Runbooks have owners. | Production | Not started |
| Incident response | On-call or incident owner is assigned. | Production | Blocked |
| Incident response | Incident severity model is approved. | Production | Blocked |
| Rollback | Previous deployable artifact is retained. | Staging, production | Not started |
| Rollback | Rollback exercise succeeds. | Production | Not started |
| Rollback | Database recovery path is documented and tested. | Production | Not started |
| Ownership | Platform, Core API, Agent, Product/Legal, and CI/CD owners are named for release gates. | Production | Not started |
| Documentation | Delivery docs, OKF, ADRs, contracts, and threat model remain linked and current. | Staging, production | In progress |

## Required Production Gates

The following gates must be met before production launch unless an explicit owner accepts the residual
risk in a documented release decision:

- Staff routes fail closed.
- Individual staff authentication exists.
- Agent service identity exists.
- Secrets are not stored in JSON.
- PostgreSQL is authoritative.
- JSON production writes are disabled.
- Test storage is isolated.
- CORS is restricted.
- TLS is active.
- Public rate limits exist.
- Webhook authentication exists.
- Inbox/outbox exists.
- Idempotency tests pass.
- Queue retry/dead-letter behavior is tested.
- Conversation ordering is tested.
- WAHA is private.
- Dedicated WhatsApp number is used.
- Telegram allow-list works.
- Agent tools are scoped.
- Booking confirmation gate works.
- Cross-customer isolation tests pass.
- LangSmith redaction tests pass.
- Local audit records exist.
- Health/readiness endpoints exist.
- Monitoring and alerts exist.
- P8-T07 now provides a bounded process-local metrics and alert foundation; external sink delivery,
  durable retention, deployment monitoring, and on-call operations remain pending.
- Backups succeed.
- Restore test succeeds.
- Rollback exercise succeeds.
- Agent kill switch works.
- Website fallback works.
- Production tracking domain is correct.
- No localhost/staging URLs are emitted.
- Threat-model Critical risks are addressed or explicitly accepted.
- Runbooks have owners.
- On-call or incident owner is assigned.

## Open Readiness Decisions

- Which owner can mark production gates as accepted.
- Evidence format for readiness approval.
- Incident owner and on-call model.
- Exact staging and production domains.
- Backup RPO and RTO.
- Monitoring and alerting tools.
- Release cadence and maintenance windows.
- Legal/product acceptance for WAHA pilot, retention, consent, SLA, and customer notices.
