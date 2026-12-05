# Rollout, Rollback, and Incident Plan

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define future rollout stages, rollback rules, kill switches, website fallback behavior, and incident
classes. P8-T09 now verifies that a trusted release profile names an immutable prior rollback target;
this document still does not create runbooks, monitoring, feature flags, on-call rotations, deployment,
or rollback execution.

## Rollout Stages

```text
local verification
CI validation
staging deployment
staging smoke test
internal users
canary users
limited production traffic
gradual expansion
full production
```

## Production Rollout Rules

1. Use a dedicated WhatsApp number.
2. Website booking and tracking remain available.
3. Agent can be disabled globally.
4. WhatsApp intake can be disabled separately.
5. Outbound WhatsApp can be paused.
6. Telegram escalation can be disabled independently.
7. Human takeover must remain available when Agent automation is enabled.
8. Rollout begins with limited users.
9. Error, latency, duplicate, queue, and connector metrics are reviewed.
10. Expansion requires explicit acceptance gates.
11. No traffic increase during unresolved Critical incidents.
12. Rollout must stop if duplicate bookings or data leakage occur.

## Rollout Flow

```mermaid
flowchart TD
  Local["Local verification"] --> CI["CI validation"]
  CI --> Staging["Staging deployment"]
  Staging --> Smoke["Staging smoke tests"]
  Smoke --> Internal["Internal users"]
  Internal --> Canary["Canary users"]
  Canary --> Metrics{"Metrics and gates pass?"}
  Metrics -- "yes" --> Limited["Limited production traffic"]
  Limited --> Expand{"Expansion gates pass?"}
  Expand -- "yes" --> Full["Full production"]
  Metrics -- "no" --> Stop["Stop rollout and roll back or disable feature"]
  Expand -- "no" --> Stop
```

## Kill Switches and Pauses

Required future controls:

- Global Agent kill switch.
- WhatsApp intake enable/disable.
- Outbound WhatsApp pause.
- Telegram escalation enable/disable.
- LangSmith tracing enable/disable.
- Voice-note processing enable/disable.
- Media processing enable/disable.
- Human takeover enablement when Agent is enabled.
- Production mock fallback permanently disabled.

Disabling Agent automation must not disable website booking or customer tracking.

## Rollback Strategy

| Area | Rollback direction | Required cautions |
| --- | --- | --- |
| Frontend | Re-deploy previous static artifact. | Ensure API compatibility and production tracking URLs remain correct. |
| Core API | Re-deploy previous service artifact. | Do not roll back across incompatible schema blindly. |
| Agent | Disable globally or re-deploy previous Agent artifact/graph. | Preserve local audit and pending outbox records. |
| Workers | Pause or re-deploy previous worker artifact. | Preserve idempotency keys and claimed work safety. |
| WAHA connector | Disable intake/outbound or revert connector version after staging session validation. | Preserve pending outbox records; validate session. |
| Telegram integration | Disable Telegram escalation or revert bot/webhook artifact. | Preserve durable tickets; do not lose admin replies. |
| Configuration | Restore prior approved config version. | Never expose secrets in rollback logs. |
| Prompt/model/graph versions | Revert to prior recorded versions. | Run evaluation/smoke gates when possible. |
| Database migrations | Prefer forward recovery or compatible rollback. | Use backups/recovery instructions; destructive rollback needs approval. |

Rollback rules:

- Keep previous deployable artifact.
- A P8-T09 release profile must identify an immutable prior commit, release tag, or artifact digest before
  production promotion; the CI gate does not execute the rollback.
- Maintain backward-compatible migrations where possible.
- Do not roll back application code across an incompatible schema blindly.
- Have a documented database recovery path.
- Disabling Agent must not disable website booking.
- Disabling WAHA must preserve pending outbox records.
- LangSmith outage must not require service rollback.
- Connector rollback requires session validation.
- Rollback authority must be explicit.
- Rollback actions must be audited.

## Incident Classes

| Incident class | Detection | Immediate containment | Owner | Communication | Recovery | Evidence preservation | Threat-model update trigger |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Security incident | Auth alerts, unauthorized access, suspicious staff/service activity. | Disable affected credentials, restrict routes, preserve logs. | Security/Auth/Platform | Maintainers and approved incident owner. | Rotate secrets, patch control, verify access. | Logs, release SHA, auth events, config version. | Always. |
| Privacy incident | PII in logs, traces, Telegram, public endpoint, or wrong customer context. | Stop affected export/channel, disable Agent if needed. | Product/Legal/Core API/Agent | Policy/legal owner decides external notices. | Remove exposure path, rotate secrets if needed, verify redaction. | Sanitized evidence only. | Always. |
| Data-integrity incident | Duplicate bookings, wrong price/status/reference, lost update, corrupt records. | Stop rollout, disable affected writer, preserve DB state. | Core API/Data | Maintainers, support, and affected owner. | Reconcile records, use idempotency/recovery, verify smoke tests. | DB snapshot, audit events, job IDs. | Always. |
| Availability incident | Health/readiness failures, high error rate, site/API outage. | Roll back or disable affected component. | Platform/Core API | Status updates to maintainers/support. | Restore service, replay durable work. | Metrics, logs, deployment events. | If control gap found. |
| Connector incident | WAHA stopped/failed/QR required, Telegram webhook failure, delivery backlog. | Pause intake/outbound as needed; website fallback remains. | Messaging/Platform | Support and AI Ops. | Reconnect, restore session if safe, replay outbox. | Connector health, outbox records, release version. | If connector risk or control changes. |
| Agent-behavior incident | Unsafe response, hallucinated business data, stuck loop, policy failure. | Disable Agent globally or route to human takeover. | Agent/Product/AI Ops | Support and maintainers. | Revert prompt/graph/model, run evaluations, replay safely. | Local audit, sanitized traces, versions. | Always for material behavior. |
| Deployment incident | Failed gate, bad artifact, bad config, migration failure. | Stop promotion, roll back artifact/config, preserve logs. | CI/CD/Platform | Maintainers and release approver. | Redeploy approved artifact or recover database. | CI logs, release metadata, migration logs. | If process/control gap found. |
| Database incident | Migration failure, connectivity loss, backup failure, restore failure. | Stop writes if needed, fail readiness, initiate recovery path. | Data/Platform/Core API | Maintainers and incident owner. | Restore/recover, verify integrity and smoke tests. | Backup identifiers, migration version, DB logs. | Always. |
| Queue incident | Redis outage, backlog, dead-letter surge, duplicate side effects. | Pause intake/workers if needed, preserve DB authority. | Platform/Messaging/Agent | AI Ops and maintainers. | Reconcile from PostgreSQL inbox/outbox, replay idempotently. | Queue metrics, job IDs, idempotency keys. | If ordering/idempotency control changes. |
| Secret-exposure incident | Secret scan, leaked logs, exposed files, unexpected public token. | Revoke/rotate secret, disable affected integration. | Platform/Security | Maintainers and policy/legal owner. | Rotate, redeploy, audit access. | Redacted evidence, rotation timestamps. | Always. |

Legal notification rules are policy/legal decisions and are not defined by this document.

## Incident Ownership

Accepted delivery direction:

- Every production environment must have an assigned incident owner.
- Every runbook must name an owner.
- Rollback authority must be explicit before production launch.
- Product/Legal owns external notification policy, consent wording, retention, and WAHA pilot risk
  acceptance.
- Platform/Operations owns infrastructure, secrets, backups, monitoring, and deployment incidents.
- Core API owns business data integrity.
- Agent/AI Ops owns Agent behavior, graph, prompt, model, queue, LangSmith, and human-takeover controls.

## Open Rollout and Incident Decisions

- Incident severity model.
- On-call or incident-response rotation.
- Customer communication channels.
- Legal notification requirements.
- Production approval roles.
- Canary percentage.
- Rollback authority.
- Maintenance windows.
- Human takeover staffing.
- SLA and business hours.
- Connector recovery ownership.
- Runbook storage location.
