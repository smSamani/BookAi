# iFixNow Threat Model

Status: Accepted baseline threat model
Control implementation: Pending unless explicitly verified

## Purpose

This directory records the baseline security threat model for iFixNow. It covers the verified current
prototype and the accepted future production architecture from ADR-001 through ADR-012 and
CONTRACT-001 through CONTRACT-007.

## Scope

In scope: customer website, staff dashboard, Core API, JSON persistence, future PostgreSQL, public
booking/tracking/chat endpoints, staff authentication, future service identities, future Agent runtime,
LangGraph, Tool Gateway, LangSmith, Redis/BullMQ, inbox/outbox, WAHA, Telegram escalation, webhook
ingress, AI Operations, deployment, backups, CI/CD, and secrets.

Out of scope: penetration testing, legal compliance approval, runtime control implementation, code
changes, dependency changes, infrastructure changes, and active security testing.

## Method

The model combines asset analysis, actor analysis, entry-point analysis, trust-boundary analysis,
data-flow analysis, STRIDE, privacy risks, AI/LLM abuse cases, business-integrity risks, operational
availability risks, qualitative likelihood/impact scoring, mitigation ownership, and phase/task mapping.

## Relationship to ADRs

ADRs define accepted architectural direction. This threat model uses those decisions as planned
mitigations only where implementation is explicitly pending. An accepted ADR is not treated as a
verified current control.

## Relationship to Contracts

Contracts define accepted conceptual data boundaries. This model references them for future control
requirements, but no Zod schemas, database tables, queues, adapters, or Agent tools are implemented yet.

## Accepted Mitigation Versus Implemented Control

- Verified current control: observed in source or configuration.
- Current vulnerability or limitation: observed current behavior that creates risk.
- Accepted architectural direction: selected by ADR/contract/Master Plan.
- Implementation pending: not present in current runtime.
- Residual risk: risk remaining after the planned control or because policy is unresolved.
- Product/legal decision pending: requires owner approval and is not decided here.

## Risk Rating

Likelihood: Low, Medium, High.

Impact: Low, Medium, High, Critical.

Severity: Low, Medium, High, Critical.

This is qualitative engineering prioritization, not a formal compliance score.

## Ownership

Security ownership is shared across Project Maintainers, Core API owners, Frontend owners, Agent owners,
Platform/Operations, Staff/Admin owners, Product/Legal, and CI/CD owners. Each threat and control names
the most likely implementation owner.

## Review Expectations

Review this model before implementing any production-facing security control, public endpoint,
messaging connector, Agent tool, data store, deployment environment, observability export, or staff
permission.

## Update Triggers

- New public endpoint.
- New staff permission.
- New service identity.
- New connector.
- New webhook.
- New Agent tool.
- New model provider.
- New database table containing sensitive data.
- New deployment environment.
- Major dependency upgrade.
- Security incident.
- Material architecture change.
- New media handling.
- Change to tracking verification.
- Change to data retention.

## File Index

| File | Purpose |
| --- | --- |
| [system-threat-model.md](system-threat-model.md) | End-to-end system posture, actors, boundaries, top risks, assumptions, and phase mapping. |
| [assets-and-data-classification.md](assets-and-data-classification.md) | Assets, owners, classifications, and confidentiality/integrity/availability impact. |
| [trust-boundaries-and-data-flows.md](trust-boundaries-and-data-flows.md) | Current and target trust boundaries plus Mermaid data-flow diagrams. |
| [threat-register.md](threat-register.md) | Stable threat IDs, STRIDE/AI/privacy categories, risk ratings, mitigations, owners, and phase mapping. |
| [abuse-cases.md](abuse-cases.md) | Stable abuse-case narratives and expected secure behavior. |
| [whatsapp-identity-linking.md](whatsapp-identity-linking.md) | Focused risks and planned controls for unlinked WhatsApp identities, customer linking, and group-chat isolation. |
| [security-control-roadmap.md](security-control-roadmap.md) | Stable control IDs, statuses, owners, verification, and phase/task mapping. |

## Evidence

- [P0-T01 current system baseline audit](../../architecture/current-system-baseline-audit.md)
- [Architecture Decision Records](../../architecture/decisions/README.md)
- [ADR-012 WhatsApp customer identity and conversation bootstrap](../../architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
- [Shared architecture contracts](../../architecture/contracts/README.md)
- [OKF security conventions](../../../okf/conventions/security.md)
- [Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
