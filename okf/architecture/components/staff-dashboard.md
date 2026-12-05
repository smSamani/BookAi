---
type: Module
title: Staff Dashboard (Admin, Technician and AI Operations)
description: Unified staff workspace with permission-filtered admin, technician and fixture AI Operations tabs.
resource: ../../../src/components/dashboard/
tags: [architecture, frontend, dashboard, staff]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T11:08:00Z
sources:
  - id: dashboard-page
    resource: ../../../src/pages/DashboardPage.tsx
    title: Tab shell (sidebar desktop / segmented tabs mobile)
  - id: admin-panel
    resource: ../../../src/components/dashboard/AdminPanel.tsx
    title: Admin panel — queue, AI, coverage, pricing sections
  - id: ai-operations
    resource: ../../../src/components/dashboard/AiOperationsPanel.tsx
    title: Sanitized AI operations and human oversight
  - id: ai-operations-service
    resource: ../../../server/services/aiOperationsService.js
    title: Strict staff operational projection and audited generation controls
  - id: ai-operations-migration
    resource: ../../../server/db/migrations/0027_bookai_automation_takeover.sql
    title: Conversation automation generation and staff event persistence
  - id: synthetic-lab
    resource: ../../../server/services/bookAiRouteLab.js
    title: Fixed synthetic SDK routing checks without writes
  - id: technician-panel
    resource: ../../../src/components/dashboard/TechnicianPanel.tsx
    title: Technician panel — active job queue
  - id: admin-control-panel
    resource: ../../../src/components/dashboard/AdminControlPanel.tsx
    title: AI provider / service coverage map / device pricing settings UI
  - id: status-control
    resource: ../../../src/components/dashboard/StatusControl.tsx
    title: Bidirectional repair-status control shared by both panels
  - id: booking-timeline
    resource: ../../../src/components/dashboard/BookingTimeline.tsx
    title: Status-history activity log display
  - id: repair-chat
    resource: ../../../src/components/RepairChat.tsx
    title: Customer/staff messaging thread on a booking
  - id: adr-008
    resource: ../../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted direction for LangSmith observability and redaction
  - id: adr-009
    resource: ../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted direction for staff auth and service identities
  - id: contract-006
    resource: ../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md
    title: Accepted conceptual contract for escalation ticket state
  - id: contract-007
    resource: ../../../docs/architecture/contracts/CONTRACT-007-health-status.md
    title: Accepted conceptual contract for health status
  - id: threat-model
    resource: ../../../docs/security/threat-model/system-threat-model.md
    title: P0-T04 system threat model
  - id: delivery-readiness
    resource: ../../../docs/delivery/operational-readiness-checklist.md
    title: Accepted delivery baseline for operational readiness gates
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: staff-auth-context
    resource: ../../../src/context/StaffAuthContext.tsx
    title: Frontend staff session and permission context
  - id: staff-login
    resource: ../../../src/pages/StaffLoginPage.tsx
    title: Staff login screen
  - id: staff-auth-docs
    resource: ../../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-auth-test
    resource: ../../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC tests
  - id: secret-docs
    resource: ../../../server/security/SECRETS.md
    title: Provider-secret settings and redaction boundary
  - id: secret-test
    resource: ../../../server/tests/secrets.test.js
    title: Safe settings metadata and plaintext-secret tests
  - id: http-security-config
    resource: ../../../server/config/httpSecurity.js
    title: Staff-origin, cookie, body, and rate-limit transport policy
  - id: http-security-docs
    resource: ../../../server/security/HTTP_SECURITY.md
    title: HTTP transport security and abuse-control contract
  - id: http-security-test
    resource: ../../../server/tests/http-security.test.js
    title: Focused staff-facing HTTP security tests
---

## What it is

`DashboardPage` is a single view (`NavigationContext.view === 'dashboard'`) with a `dashboardTab` switch
between `AdminPanel` and `TechnicianPanel` — replacing what were previously two separate pages. Both
panels talk to the backend exclusively through `src/api/client.ts`'s staff endpoints
(`/api/technician/*`, `/api/admin/*`). P3-T01 adds `StaffAuthContext` and `StaffLoginPage`; the dashboard
loads the PostgreSQL-backed principal, filters tabs by effective permissions, and sends the session cookie
with each request.

The individual staff identity and server-side RBAC portion of [ADR-009](../../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
is **Implemented** and **Verified** for the PostgreSQL runtime by P3-T01. P3-T02 adds scoped service
identities, and P3-T03 adds the application provider-secret injection boundary.
[ADR-008](../../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md)
requires future AI Operations trace links and run summaries to respect staff permissions and privacy
redaction. [CONTRACT-006](../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md)
defines future escalation ticket state and [CONTRACT-007](../../../docs/architecture/contracts/CONTRACT-007-health-status.md)
defines normalized health states for future operations views. No AI Operations dashboard, escalation
ticket UI, or health dashboard exists yet; AI Operations permissions exist in the registry but no AI
Operations feature is exposed.

[P0-T04](../../../docs/security/threat-model/system-threat-model.md) documents staff-dashboard risks:
open staff routes, shared-token leakage, missing attribution/RBAC, overbroad AI Operations access, excessive
customer data exposure, and unauthorized human takeover. P3-T01 addresses individual sessions, RBAC,
permission-filtered navigation, authenticated actor attribution, and JSON fail-closed behavior. P3-T02
addresses service identities; P3-T03 addresses provider-secret injection and redacted diagnostics. MFA and
broader operational controls remain pending.

P1-T05 adds explicit staff/admin response schemas at the Core API boundary. Staff projections include only
the internal customer/intake fields currently required by staff views, while provider values are never
returned; settings expose configured/source/reference metadata only. This is **Implemented** and
**Verified** by the shared contract and secret-boundary tests. P3-T01 adds the PostgreSQL staff-user/session
schema, role/permission enforcement, protected route middleware, and frontend login/session state. P3-T02
and P3-T03 implement service identities and provider-secret handling; AI Operations, escalation queues,
and other future staff surfaces remain pending.

P3-T04 tightens the transport boundary around these routes. Staff/admin cookie requests receive credentials
only for approved exact origins; production-like state-changing requests require an approved `Origin` unless
the explicit safe `Referer` fallback is enabled. Login and administration categories have separate bounded
limits, request headers/bodies are bounded before parsing, and the client surfaces generic retryable `429`
responses without exposing limiter keys or internal details. Trusted proxy/HTTPS configuration, deployed
TLS, distributed counters, and edge enforcement remain operational work.

[P0-T05 operational readiness](../../../docs/delivery/operational-readiness-checklist.md) records future
staff-facing production gates for individual staff auth, RBAC, AI Operations access, health/readiness,
monitoring, human takeover, incident ownership, and runbook ownership. BookAi now has a role-protected fixture AI Operations tab with safe recent conversations/runs, component health, turn/Outbox/escalation counts, read-only separate all-channel ticket queue, and human takeover. Production readiness and live provider integration remain pending.

## AdminPanel

Four sections (local `AdminSection` state, not routed):

| Section | Purpose | Backend calls |
|---|---|---|
| Queue (`operations`) | Approve/reject pending bookings, filter by status, expand for detail + chat | `GET /api/admin/overview`, `GET /api/technician/bookings`, `PATCH .../status`, `.../assign` |
| AI | Configure Gemini/OpenAI provider, model, and safe secret references | `GET /api/admin/settings`, `PATCH /api/admin/settings/ai` |
| Coverage | Service-area map (province + Istanbul district level), capacity per method | `PATCH /api/admin/settings/coverage` |
| Pricing | Repair-issue base prices, per-device price overrides, custom devices | `PATCH /api/admin/settings/pricing` |

`AdminControlPanel.tsx` implements the AI/coverage/pricing sections and is the largest single component
in the repo (~1200 lines) — it owns the Google Maps-based coverage editor
(see [google-maps.md](../integrations/google-maps.md)) and Istanbul district polygon data from
[`src/data/istanbulDistrictBoundaries.ts`](/src/data/istanbulDistrictBoundaries.ts).

## TechnicianPanel

A filtered job queue (`active | mine | closed | all`) over `GET /api/technician/bookings`, with per-job
expand for status change (`StatusControl`), history (`BookingTimeline`), and chat (`RepairChat`).

## Shared building blocks

- **`StatusControl`** — lets staff move a booking forward, backward, or jump to any of the 12 allowed
  statuses (including `cancelled`), with an optional note. The backend does not enforce forward-only
  transitions; the frontend intentionally exposes bidirectional control here.
- **`BookingTimeline`** — renders `statusHistory` newest-first, capped with a "show all" toggle so a
  booking bounced between statuses many times doesn't flood the panel.
- **`RepairChat`** — shared by customer tracking and staff panels; posts to `POST
  /api/bookings/:ref/messages` (customer) or `POST /api/technician/bookings/:ref/messages` (staff,
  `role: 'technician' | 'admin'`).

## Common mistakes to avoid

- The 12-status lifecycle is defined once, in `WORKFLOW_ORDER` / `BOOKING_STATUS_META` in
  [`src/api/client.ts`](/src/api/client.ts) — do not hardcode status lists or labels elsewhere; both
  panels and `StatusControl` import from there.
- Currency display in the dashboard always converts through `usdTryRate` from `LocaleContext` — don't
  format backend TRY amounts with a hardcoded rate.
- `AdminControlPanel`'s pricing/coverage saves are full-section `PATCH`es (send the whole array back), not
  per-item patches — partial updates will silently drop unmodified entries.


## BookAi AI Operations (fixture mode)

The dashboard filters tabs on the staff principal's actual permissions. The server independently enforces `ai_operations.read` for overview/escalations and `ai_operations.operate` for takeover/release and fixed synthetic routing lab. Staff session cookies and existing mutation-origin checks apply. No raw contents, target IDs, tokens, customer contact, checkpoint JSON, chain-of-thought or provider error payloads are projected. M7 adds bounded latest 50 read-only failure rows across Telegram turns, Outbox, media, escalation and operator notification failures (even if the ticket remains pending), using fixed coarse categories (including ambiguous submission and human booking review), plus recorded route and classification source on response runs. No raw error or replay command. The node path is the recorded local run path, visualized as a small accessible sequence, not a reconstructed hidden model trace. The lab accepts a fixed scenario enum, executes the real SDK with a mock model and writes no booking, conversation, queue or provider state.

Migration 0027 records every human-control operation by authenticated staff UUID and expected automation generation. The PostgreSQL trigger increments the generation on any conversation status change. The staff command compares both expected status and generation while locking the consent and conversation rows; exact operation replay returns historical evidence without repeating a transition, stale releases cannot undo a newer takeover. Turns, workflow checkpoints, queued automated/answer responses and booking review proof must match the same current automation generation and consent epoch. Release does not grant consent or replay old queued work, and fresh customer input is required. Consent notices are a narrowly scoped control-message exception: only the exact pending consent notice may send in an active conversation. A provider submission already started cannot be recalled. Migration 0033 replaces the earlier blanket acknowledgment: unresolved reservations follow channel identity across conversation rollover. Only an actor with both current ai_operations.operate and booking.staff.read permissions may record one exact source-turn outcome while paused at the expected generation, using retained fixture Core evidence. Created requires matching Core reference; ambiguous processing/reference-only evidence cannot clear a hold. Release is separate and refuses all remaining unresolved holds; re-consent alone cannot clear one. No roles are expanded.

M10 introduces a read-only latest 50 booking checkpoint summary (opaque workflow/conversation IDs, status, scope comparison and inactivity deadline; no state or authority). The failure table includes a review stamp; `POST /api/staff/ai/failures/review` requires `ai_operations.operate`, valid staff session and isolated fixture enabled. It binds a single failure kind/ID and exact observed revision (UTC timestamp including microseconds, state and fixed category) to an authenticated actor and operation ID. A locked Telegram source, revision check, unique ledger and exact request replay guard prevent stale or duplicate acknowledgment. Same revision represents the same observable snapshot, not a monotonic event identity. Later changed revisions must be reviewed separately. Review does not replay, resolve, retry, cancel, send, change consent/takeover, or release an unresolved booking hold. It never hides failures or edits the separate operator ticket. Production permissions/incident workflow remain pending.

Consent v3 notice upgrades mark previous pending/granted versions as renewal required; the draft scope comparison in the staff overview includes the current notice version.

The overview's Telegram fixture indicator is configuration, not live reachability. The escalation queue retains its inherited all-channel read-only projection. Production LangSmith links, full interactive graph explorer, manual dead-letter changes, resolution/reassignment controls and a production staging lab are deferred — no replay controls for real bookings are exposed.

## M13 explicit human takeover reply

Only isolated fixture staff with existing AI operations and repair-chat read permission can view at most 30 sanitized text messages in the exact paused current consent/generation. Sending also requires existing reply permission. No roles are expanded. Explicit operation ID and durable message/Outbox/staff audit in 0034; canonical delivery state in transcript. Dispatcher requires exact audit plus current paused grant for manual marker; no marker fallback, no old automated response release, no send after consent withdrawal or generation changes. Existing operator answer workflow remains separate. Transaction-local bounded 12s lock wait fails closed. No raw provider identifiers, credentials or production activation.

## M14 durable negative Core evidence

Migration 0035 makes an explicit reviewed noncreation outcome require a permanent Core idempotency fence. Absence is never evidence: Core inserts the terminal fenced key within the same transaction as review, waiting for competing uncommitted key creation or failing closed on contention. Existing completed/ambiguous records cannot become a fence; later reservations on a fenced key conflict. Historical noncreation without the new evidence remains audit history but reopens the hold. Current paused text view is one authorized consent/generation statement snapshot with no write locks; busy staff mutations return retryable dependency error. No expanded conversation history or permissions.
