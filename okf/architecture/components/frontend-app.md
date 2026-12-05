---
type: Application
title: Frontend App Shell
description: The React SPA's entry point, view switching, and the three state contexts that drive it.
resource: ../../../src/
tags: [architecture, frontend, react]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:05:00Z
sources:
  - id: app-tsx
    resource: ../../../src/App.tsx
    title: App shell, provider nesting, view switch
  - id: navigation-context
    resource: ../../../src/context/NavigationContext.tsx
    title: History-backed SPA router
  - id: locale-context
    resource: ../../../src/context/LocaleContext.tsx
    title: EN/TR i18n and offline currency presentation
  - id: booking-context
    resource: ../../../src/context/BookingContext.tsx
    title: Booking wizard state (see booking-flow.md)
  - id: booking-idempotency-client
    resource: ../../../src/api/idempotency.ts
    title: Opaque booking key generation and draft signature
  - id: api-client
    resource: ../../../src/api/client.ts
    title: Core API catalog, repair-issue, and estimate client
  - id: http-security-docs
    resource: ../../../server/security/HTTP_SECURITY.md
    title: Core API transport, CSP, CORS, and rate-limit contract
  - id: http-security-test
    resource: ../../../server/tests/http-security.test.js
    title: Focused frontend-facing HTTP compatibility tests
  - id: booking-submission-test
    resource: ../../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: step1
    resource: ../../../src/components/Step1DeviceIssue.tsx
    title: API-driven device and repair-issue picker
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-types
    resource: ../../../shared/contracts/index.d.ts
    title: Shared API contract type declarations
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
---

## What it is

The single React entry point for all four user-facing surfaces (landing, booking, tracking, dashboard).
No routing library is used — [`NavigationContext`](/src/context/NavigationContext.tsx) implements a
minimal history-backed router by hand.

## Provider nesting (`App.tsx`)

```
LocaleProvider
  BookingProvider
    NavigationProvider
      AppShell  →  switches on NavigationContext.view
```

`NavigationProvider` is nested *inside* `BookingProvider` because it reads/drives `BookingContext`'s step
state to restore the wizard step on browser Back — see
[`NavigationContext.tsx:37`](/src/context/NavigationContext.tsx:37).

## NavigationContext — the SPA router

- `view: 'landing' | 'booking' | 'tracking' | 'dashboard'`, plus a `dashboardTab: 'admin' | 'technician'`.
- `navigate(view, opts?)` pushes a `history.pushState` entry and updates state — this is how all forward
  navigation happens (no `<a href>` / real URLs).
- A single `popstate` listener (registered once, empty dependency array) restores `view`, `dashboardTab`,
  and — if returning into `booking` — the wizard `step`, so the hardware/browser Back button steps
  backward through the app instead of leaving the site. See
  [`NavigationContext.tsx:52`](/src/context/NavigationContext.tsx:52) for the invariant this depends on.
- **Invariant:** do not add new `view` values without also handling them in the `popstate` restore logic
  and in `AppShell`'s switch in `App.tsx`.

## LocaleContext — i18n and currency

- Two languages (`en`, `tr`) via a flat string dictionary (`STRINGS`), persisted to `localStorage`
  (`bookai_language`). Add new UI strings to **both** language blocks in
  [`LocaleContext.tsx`](/src/context/LocaleContext.tsx) — `t()` falls back to English if a key is missing
  in `tr`, so a missing Turkish string fails silently in TR mode.
- UI currency is TRY regardless of language, consistent with authoritative Core API estimates.
- Legacy staff USD fields use a labeled synthetic offline ratio for development. No exchange-rate refresh
  or external call is made in the isolated demo.

## BookingContext

Owns the booking wizard's state and requests the authoritative estimate through the existing Core API
adapter. It loads the active repair-issue taxonomy for the selected device category, tracks taxonomy and
estimate loading/error state, and gates submit until the current estimate is ready. It does not own a
production repair-issue list. Booking submission stays on the current step after a controlled API failure,
preserves customer-entered form data for retry, and enters the success view only after a valid backend
reference; details are documented separately in [booking-flow.md](booking-flow.md).

The API client parses covered success and error JSON with the shared Zod contracts in
[`shared/contracts/index.js`](../../../shared/contracts/index.js) and derives its public API types from
the companion declarations. UI-specific `RepairEstimate` and booking form types remain display/input
adapters around the Core API shapes. Booking submission now sends a secure opaque `Idempotency-Key`; the
context retains it for retry after uncertain transport failures, invalidates it when the materially relevant
draft signature changes, and clears it after a validated response. The browser only holds this key in memory;
refresh recovery and production persistence remain pending. This boundary is **Implemented** and **Verified**;
it does not add a frontend catalog, booking fallback, or production authentication.

The API client uses `credentials: 'include'` only for staff/admin/technician paths that need the opaque
session cookie; public catalog, estimate, booking, tracking, chat, and voice calls omit browser credentials.
It parses bounded `Retry-After` metadata from `429` responses while preserving the existing safe booking
retry/idempotency behavior. The server-side exact-origin CORS policy, preflight contract, body limits, and
CSP are documented in [HTTP_SECURITY.md](../../../server/security/HTTP_SECURITY.md); these are transport
boundaries rather than frontend-owned business logic.

## Common mistakes to avoid

- Don't add a new page/view without updating `NavigationContext`'s `View` type, `popstate` handler, and
  `AppShell`'s switch together — they must stay in sync or Back navigation breaks silently.
- Don't hardcode English strings in new components — route them through `useLocale().t()` and add both
  language entries.
- Don't bypass `BookingContext`/`NavigationContext` state with local component state for anything that
  needs to survive a step change or browser Back — these contexts are the source of truth.

## BookAi offline demo

Customer prices display the authoritative TRY currency regardless of UI language. The legacy staff USD conversion fields use a clearly labeled synthetic offline ratio; there is no external exchange-rate or webfont request, nor a live contact link. Google Maps remains explicitly credential-gated and must not be configured in the isolated demo.
