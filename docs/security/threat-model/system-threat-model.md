# iFixNow System Threat Model

## Status and scope

Status: Accepted baseline threat model.

Control implementation: Pending unless explicitly verified.

This document covers the current iFixNow prototype and the accepted future production architecture.
It does not claim formal certification, penetration testing, legal compliance approval, or any
implemented control that was not observed in source or configuration.

## System overview

The verified current system is a Vite React SPA in `src/` and a raw Node `http` Core API in `server/`.
The API persists bookings and admin settings to gitignored JSON files under `server/storage/`. Staff
routes use an optional shared `STAFF_TOKEN`; when absent, staff/admin routes are open. Public endpoints
allow booking creation, tracking by reference, Repair Chat messages, catalog reads, estimates,
service-area validation, and voice/transcript summarization.

The accepted target architecture adds PostgreSQL, Redis/BullMQ, durable inbox/outbox, a separate Agent
runtime, LangGraph, typed Tool Gateway, LangSmith with redaction, WAHA behind an adapter, Telegram
escalation tickets, individual staff auth/RBAC, service identities, AI Operations, deployment hardening,
and backup/recovery. Those capabilities are implementation pending.

## Current-state security posture

Verified current controls:

- Request bodies are capped at 15 MB in `server/app.js`.
- Staff routes can require a bearer token if `STAFF_TOKEN` is set.
- API responses mask configured AI provider keys.
- `.env*` and `server/storage/*.json` are gitignored.
- Public booking responses omit `customer` and `intake` fields.
- Backend tests use deterministic local voice summarization when provider calls are unavailable.

Current vulnerabilities or limitations:

- Staff/admin routes are open when `STAFF_TOKEN` is absent.
- One shared staff token prevents individual attribution and revocation.
- CORS defaults to `*`.
- Public tracking and Repair Chat rely on booking reference possession.
- There are no rate limits.
- Booking creation has no idempotency key.
- Booking writes read and rewrite a JSON file without transactions or reliable concurrent-write safety.
- Admin-entered provider keys can be stored in plaintext JSON.
- The backend trusts client-submitted estimates.
- The frontend mock fallback can show a browser-only `REP-26-*` success reference.
- `npm run test:server` deletes `server/storage/bookings.json`.
- Current storage may contain customer data and admin AI key fields; this model does not copy values.

## Accepted target architecture

Accepted architectural direction:

- PostgreSQL becomes authoritative durable persistence.
- Core API becomes authoritative for catalog, pricing, estimates, service areas, booking references,
  repair status, and customer-safe projections.
- The Agent runs as a separate service with a narrow service identity.
- Redis/BullMQ provide operational queues; PostgreSQL remains business authority.
- WAHA Core/WEBJS is pilot-only behind a replaceable adapter.
- Telegram escalation uses durable tickets; Telegram is non-authoritative.
- LangGraph uses explicit StateGraph and deterministic gates.
- LangSmith receives only redacted observability data; local audit remains authoritative.
- Staff auth moves to individual identities, RBAC, revocation, and separate service identities.
- Durable inbox/outbox and database idempotency prevent duplicate side effects.
- Shared contracts define normalized messages, booking drafts, tool calls, errors, escalation state, and
  health status.

Implementation pending: all target controls above.

## Security objectives

1. Prevent unauthorized staff access.
2. Prevent unauthorized service access.
3. Prevent cross-customer data disclosure.
4. Prevent false or duplicate bookings.
5. Prevent customer manipulation of authoritative prices.
6. Prevent fabrication of booking references.
7. Prevent fabrication of repair status.
8. Prevent fabrication of service-area eligibility.
9. Prevent Agent privilege escalation.
10. Prevent webhook spoofing and replay.
11. Prevent message duplication and loss.
12. Prevent connector payloads bypassing validation.
13. Prevent secrets entering source, JSON storage, logs, traces, prompts, or dashboards.
14. Protect booking and messaging integrity.
15. Preserve service availability during dependency failures.
16. Preserve auditability without storing private chain-of-thought.
17. Prevent unauthorized Telegram administration.
18. Prevent production mock behavior representing false success.
19. Prevent destructive tests from accessing real storage.
20. Prevent conversation or checkpoint mixing across customers.
21. Prevent staff actions without attribution.
22. Prevent sensitive information leakage through public tracking or Repair Chat.
23. Prevent a model or prompt from bypassing server-side authorization.
24. Ensure production can fail safely when critical configuration is missing.

## Actors

| Actor | Intended capabilities | Authentication state | Trust level | Sensitive access | Potential abuse |
| --- | --- | --- | --- | --- | --- |
| Anonymous website visitor | Browse, begin booking, read public catalog | None | Untrusted | Public data only | Spam, enumerate references, oversized requests |
| Legitimate customer | Book, track own repair, chat about own repair | Reference possession today | Partially trusted | Own booking if verified | Mistyped reference exposes another record |
| Malicious customer | Same entry points as customer | None/reference possession | Untrusted | Public endpoint data | Price tampering, chat spam, prompt injection |
| Authenticated staff user | Staff operations | Shared token today, individual later | Trusted for role only | Staff booking data | Overreach, export, accidental disclosure |
| Compromised staff account | Staff operations | Compromised credential | Hostile | Staff data | Status tampering, takeover, secret changes |
| Administrator | Settings, pricing, assignment | Shared token today, RBAC later | High privilege | Staff/admin data and settings | Modify pricing/secrets/coverage |
| Technician | Repair queue and status | Shared token today, RBAC later | Role-limited | Assigned jobs | Unauthorized status changes |
| Support operator | Customer support | Future RBAC | Role-limited | Customer-safe support data | View unrelated customers |
| AI Operations viewer | Observe AI health/runs | Future RBAC | Role-limited | Sanitized run summaries | Trace overexposure |
| AI Operations operator | Pause/replay/manage AI ops | Future RBAC | Privileged for ops | Queues, runs, health | Unsafe replay or takeover |
| Agent service identity | Customer-safe Core API tools | Future service credential | Machine, least privilege | Customer-scoped data | Privilege escalation |
| Core API service | Authoritative business operations | Internal service | Trusted component | Business data | Bug exposes or corrupts data |
| WhatsApp connector | Channel ingress/egress | Future private API/key/HMAC | Semi-trusted adapter | Channel IDs/session data | Forged or replayed payloads |
| Telegram bot | Admin escalation channel | Future bot token/secret | Semi-trusted adapter | Ticket notifications | Wrong-ticket answer |
| Authorized Telegram administrator | Answer escalations | Telegram allow-list plus staff mapping later | Role-limited | Minimal escalation context | Reply ambiguity or over-disclosure |
| Unauthorized Telegram user | None | Untrusted | Untrusted | None | Spoof admin answer |
| External AI provider | Voice/LLM processing | API key | External dependency | Submitted prompt/audio/text | Data retention, outage, unsafe output |
| LangSmith | Observability/evaluation | API key | External observability | Redacted trace data only | Overbroad trace access |
| Infrastructure operator | Operate hosts/secrets/backups | Platform access | Privileged insider | All hosted data | Direct storage access |
| CI/CD service | Build/deploy | CI identity | Privileged automation | Source/secrets/artifacts | Secret leakage, unauthorized deploy |
| Dependency/package maintainer | Publishes packages | External | Not trusted by default | Build/runtime code path | Supply-chain compromise |
| Automated attacker | Scans public services | None | Hostile | Public endpoints | DoS, enumeration, injection |
| Insider with filesystem access | Reads local/server files | OS/filesystem access | Privileged insider | JSON storage/env/secrets | Data exfiltration or direct tampering |

## Assets

See [assets-and-data-classification.md](assets-and-data-classification.md). Highest-impact assets are
customer contact data, booking records, chat messages, provider keys, staff/session credentials, service
identities, WAHA session data, Telegram bot token, LangSmith traces, audit events, backups, and CI/CD
credentials.

## Entry Points

- Public SPA routes and forms.
- `GET /api/health`.
- `GET /api/devices`, `GET /api/devices/:id`, `GET /api/repair-issues`.
- `POST /api/estimates`, `POST /api/service-areas/validate`, `POST /api/voice/summarize`.
- `POST /api/bookings`.
- `GET /api/bookings/:reference/status`.
- `POST /api/bookings/:reference/messages`.
- Staff/admin `/api/admin/*` and `/api/technician/*`.
- Future WhatsApp and Telegram webhooks.
- Future Tool Gateway.
- Future outbox dispatcher, queue worker, AI Operations, LangSmith export, CI/CD, backup/restore.

## Trust Boundaries

See [trust-boundaries-and-data-flows.md](trust-boundaries-and-data-flows.md). Most important boundaries:
public internet to Core API, staff browser to staff endpoints, webhook ingress to application records,
Agent worker to Tool Gateway, Tool Gateway to Core API, application to external AI/LangSmith, operators
to production infrastructure, and production to backup storage.

## Data Flows

Current flows are website booking, service-area validation, voice summarization, public tracking,
Repair Chat, and staff status/settings updates. Target flows add WhatsApp inbound/outbound, Telegram
escalation, Agent tool calls, LangSmith trace export, queue processing, and backup/restore.

## Threat Categories

This model uses Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of
Privilege, AI / LLM manipulation, Privacy and data protection, Supply-chain risk, Operational and
availability risk, Business-integrity risk, and Unofficial connector risk.

## Critical and high-risk scenarios

- Open staff/admin routes in production.
- Plaintext provider-key storage and filesystem exposure.
- Public tracking/chat by reference only.
- Client-submitted estimate manipulation.
- JSON lost updates, corruption, and destructive tests.
- Mock fallback representing false production success.
- Future webhook forgery/replay and duplicate side effects.
- Agent prompt injection or over-privileged tools.
- Cross-customer conversation/checkpoint/message mixing.
- PII/secrets sent to LangSmith, logs, Telegram, or dashboards.
- WAHA session theft or public WAHA exposure.
- Backup, CI/CD, and deployment secret exposure.

## Existing controls

Verified current control only:

- 15 MB request body limit.
- Optional shared staff bearer-token check when configured.
- API key previews are masked in API responses.
- `.env*` and storage JSON files are gitignored.
- Public booking projection omits `customer` and `intake`.
- Deterministic local voice fallback avoids blocking booking when AI provider calls fail.

## Missing controls

Missing current controls include fail-closed auth, individual accounts, RBAC, session revocation,
service identities, rate limits, CSRF/origin policy, TLS/headers/deployment config, PostgreSQL,
transactions, idempotency keys, queue/inbox/outbox, webhook verification, per-conversation ordering,
secret management, redaction, local Agent audit, backup/restore tests, dependency/secret scanning,
retention/deletion policy, and incident runbooks.

## Accepted mitigations

Accepted but unimplemented mitigations are mapped in
[security-control-roadmap.md](security-control-roadmap.md). They include ADR-001 through ADR-010,
CONTRACT-001 through CONTRACT-007, and Master Plan tasks P1 through P10.

## Residual risks

Documentation does not reduce runtime exposure. WAHA remains an unofficial connector even behind an
adapter. Public tracking and Repair Chat need product/security policy. AI providers and LangSmith remain
external services. Backups, retention, deletion, and regional/legal requirements require owner approval.

## Security assumptions

- TLS terminates at a reverse proxy in production.
- Production is not exposed until Phase 3 controls pass.
- PostgreSQL exists before messaging production rollout.
- WAHA is private-network only.
- A dedicated business number is used.
- Agent service receives only customer-safe scopes.
- Staff identities exist before human takeover is enabled.
- Product owner defines consent and retention.
- Deployment platform supports secret injection.
- Backups are encrypted and access-controlled.
- Staging does not use production customer data.
- Public tracking policy is approved before sensitive actions are exposed.

These are assumptions, not current controls.

## Out-of-scope items

Exploit development, active probing, authentication bypass attempts, package installation, infrastructure
creation, migrations, tests, code changes, and legal conclusions.

## Ownership and review

Project Maintainers own this baseline. Core API owners own API/data controls. Platform/Operations owns
deployment, secrets, backups, queues, health, and CI/CD controls. Agent owners own Agent, LangGraph,
Tool Gateway, and LangSmith controls. Product/Legal owns consent, retention, privacy notices, WAHA pilot
risk acceptance, tracking verification policy, and customer deletion policy.

## Delivery-phase mapping

| Phase | Security focus |
| --- | --- |
| Phase 1 | Core API authority, pricing/catalog unification, production mock restriction, shared schemas, booking idempotency design. |
| Phase 2 | PostgreSQL, migrations, transactions, JSON import safety, isolated test persistence. |
| Phase 3 | Staff RBAC, service identity, secret migration, CORS/TLS/headers/rate limits, environment/CI baseline. |
| Phase 4 | Redis/BullMQ, messaging tables, WAHA adapter, webhook verification, inbox/outbox, Telegram skeleton, ordering. |
| Phase 5 | LangGraph, Tool Gateway, confirmation gates, status flow, Repair Chat policy. |
| Phase 6 | Draft persistence, correction/resume, cross-customer isolation, language behavior. |
| Phase 7 | Escalation tickets, Telegram allow-list/reply correlation, pending follow-up, expiry. |
| Phase 8 | Local audit, LangSmith redaction/tracing/evaluation, monitoring and release gates. |
| Phase 9 | AI Operations access, health, queue/dead-letter views, human takeover controls. |
| Phase 10 | Production infrastructure, backups, rollout, rollback, incident response. |

## Evidence

- `server/app.js`: optional staff token, CORS default, 15 MB body cap, public endpoints, public/staff
  projections.
- `server/services/bookingStore.js`: JSON booking persistence and reference generation.
- `server/services/adminSettingsStore.js`: plaintext admin-entered provider key storage with masked API
  responses.
- `server/tests/api.test.js`: destructive deletion of `server/storage/bookings.json`.
- `src/api/mockApi.ts`: browser-memory fallback references and frontend USD estimates.
- [P0-T01 audit](../../architecture/current-system-baseline-audit.md).
- [ADR index](../../architecture/decisions/README.md).
- [Contract index](../../architecture/contracts/README.md).
