# ADR-009: Individual Staff Authentication and Scoped Service Identities

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-01, R-02, R-15, R-18, R-20, R-21, R-22, R-23, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [ADR-008: LangSmith observability with privacy and PII redaction](ADR-008-langsmith-privacy-redaction.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
  - [OKF staff dashboard](../../../okf/architecture/components/staff-dashboard.md)
- Supersedes: None
- Superseded by: None

## Context

The current production-sensitive staff boundary is prototype-grade. `server/app.js` uses `requireStaff()`
with an optional shared `STAFF_TOKEN`. If `STAFF_TOKEN` is absent, `/api/technician/*` and `/api/admin/*`
routes are open. If present, one shared bearer token gates all staff operations. This cannot attribute
actions to individual users and does not provide roles, lockout, session revocation, account disablement,
or reliable audit attribution.

The future Agent requires narrowly scoped Core API access that is separate from staff privileges. Current
admin settings can also persist provider keys in plaintext JSON when entered through the admin UI.

## Decision drivers

- Production staff routes must not be open by configuration omission.
- Staff actions need individual accountability.
- Staff, support, technicians, AI Operations users, and services need different permissions.
- The future Agent must not inherit staff privileges.
- Secrets need rotation, revocation, and platform-managed injection.
- Authorization must be enforced server-side in the Core API.

## Decision

Production staff access will use individual authenticated accounts with role-based authorization.
Internal services, including the future Agent, will use separate revocable service identities with
least-privilege scopes. The current optional shared `STAFF_TOKEN` is temporary prototype behavior and is
not acceptable for production.

This ADR does not add authentication code, users, roles, sessions, service credentials, secret storage,
configuration, migrations, or API changes. Implementation is pending.

## Detailed rules

1. Production staff routes must never be open because a token is missing.
2. Production startup must fail safely when critical auth configuration is absent.
3. Staff must authenticate using individual identities.
4. Shared staff bearer tokens must not be the long-term production model.
5. Role-based authorization must be enforced server-side.
6. Initial role direction should include Admin, Technician, Support, AI Operations viewer, and AI
   Operations operator.
7. Permissions must be action-based, not only page-based.
8. Staff identity must be attached to audit events.
9. Sessions or tokens must be revocable.
10. Account disablement must take effect.
11. Credential lifecycle, password policy, or external identity-provider rules must be defined later.
12. Service identities must be separate from staff identities.
13. The Agent service must use a dedicated service credential.
14. The Agent service must have customer-safe scopes only.
15. The Agent service must not change repair status, assign technicians, modify pricing, read unrelated
    customer data, access full admin overview, or change provider keys.
16. Service credentials must support rotation and revocation.
17. Secrets must be injected through environment/platform secret management.
18. Production secrets must not be stored in JSON files.
19. Credentials must not be logged.
20. Authorization must be enforced in the Core API, not trusted to frontend hiding.
21. Public customer endpoints remain separate from staff endpoints.
22. Rate limits and verification rules for public endpoints remain required.
23. Human takeover actions must be attributed to a staff identity.
24. Telegram administrator IDs are channel allow-list identities, not replacements for staff
    authentication.
25. Authentication technology is not selected by this ADR.
26. The current raw Node HTTP server may remain during incremental migration.

Conceptual role matrix:

| Capability | Admin | Technician | Support | AI Ops Viewer | AI Ops Operator | Agent Service |
| --- | --- | --- | --- | --- | --- | --- |
| View assigned repair | Yes | Yes | Limited | No | No | Customer-safe only |
| Change repair status | Yes | Yes | Limited/No | No | No | No |
| Assign technician | Yes | No | No | No | No | No |
| View AI run summaries | Yes | No | Limited | Yes | Yes | No |
| Pause automation | Yes | No | Yes | No | Yes | No |
| Modify pricing | Yes | No | No | No | No | No |
| Create customer booking | Yes | Limited | Yes | No | No | Yes, customer-safe |
| Read unrelated customers | Restricted by role | No | Restricted | No | No | No |

This matrix is conceptual and subject to refinement.

## Alternatives considered

### Keep optional `STAFF_TOKEN`

Rejected. Open staff routes when a token is missing are unacceptable for production.

### Require one shared production token

Rejected. A required shared token would be better than open routes, but still lacks individual
accountability, roles, revocation per user, and durable audit attribution.

### Individual local accounts

Viable but not selected as the exact technology. Local accounts may be appropriate if implemented with
secure password/session lifecycle, role management, and recovery controls.

### External identity provider immediately

Viable but not selected as the exact technology. An external provider may reduce credential-management
burden, but the decision belongs to implementation/infrastructure planning.

### Individual staff accounts plus separate service identities

Selected. This separates human accountability from machine access and supports least-privilege service
authorization.

### Agent using staff credentials

Rejected. Agent access must be narrower than staff access and independently revocable/auditable.

## Consequences

### Positive consequences

- Accountability.
- Least privilege.
- Revocation.
- Safer Agent access.
- Better auditability.
- Clear staff roles.

### Negative consequences

- More implementation complexity.
- User-management requirements.
- Session/token management.
- Migration from shared token.
- Recovery and lockout processes.
- Additional tests.

### Risks

- Poor role design could over-grant access.
- Auth misconfiguration could block legitimate staff or expose routes.
- Service credentials could leak if not managed by a proper secret mechanism.
- Telegram allow-lists may be mistaken for staff authentication if not clearly separated.

### Mitigations

- Enforce authorization in Core API handlers/services.
- Attach staff/service identity to audit events.
- Require production startup checks for auth and secret configuration.
- Support credential rotation and revocation.
- Add tests for each role and Agent service scope.
- Keep Telegram admin allow-lists as channel controls only.

## Implementation implications

Future implementation must introduce staff identity storage or provider integration, session/token
validation, server-side RBAC, audit attribution, service credentials, production startup validation,
secret migration, rate limiting, and verification rules for public endpoints.

## Validation and enforcement

- Production-mode startup tests must fail if critical auth configuration is absent.
- Authorization tests must cover staff roles and service scopes.
- Agent service tests must prove staff-only operations are unavailable.
- Audit tests must attach staff/service identity to sensitive actions.
- Secret tests must prove credentials are not logged or stored in plaintext JSON.

## Deferred decisions

- Local accounts versus external identity provider.
- Password versus magic-link versus OAuth.
- MFA policy.
- Session technology.
- Token format.
- Refresh-token strategy.
- Password reset.
- Lockout thresholds.
- Invite workflow.
- Role matrix details.
- Service credential mechanism.
- Secret-management platform.
- Audit retention.
- Public tracking verification.

## Follow-up tasks

- P3-T01 -- Staff users and RBAC.
- P3-T02 -- Agent service identity.
- P3-T03 -- Secret migration.
- Public endpoint rate limits and verification.
- Human takeover authorization.
- AI Operations permissions.

## Evidence

- `server/app.js` `requireStaff()` returns true when `STAFF_TOKEN` is missing and otherwise accepts one
  shared bearer token.
- `src/api/client.ts` stores one staff token in localStorage under `ata_staff_token`.
- P0-T01 records no individual accounts, roles, lockout, session revocation, or staff audit attribution.
- `adminSettingsStore.js` can persist admin-entered AI provider keys in plaintext JSON.
- ADR-003 requires the future Agent to use a narrowly scoped service identity rather than staff
  privileges.
