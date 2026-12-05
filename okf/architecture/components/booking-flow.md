---
type: Module
title: Booking Wizard (Booking Flow)
description: The 3-step device-repair booking form, its Core API estimate request, and submission.
resource: ../../../src/components/
tags: [architecture, frontend, booking]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-07T21:48:03Z
sources:
  - id: booking-context
    resource: ../../../src/context/BookingContext.tsx
    title: Wizard state, API estimate request, submit/validate
  - id: step1
    resource: ../../../src/components/Step1DeviceIssue.tsx
    title: Step 1 — device type/brand/model + issue description (incl. voice)
  - id: step2
    resource: ../../../src/components/Step2RepairDetails.tsx
    title: Step 2 — service method + postcode/location availability check
  - id: step3
    resource: ../../../src/components/Step3ReviewSubmit.tsx
    title: Step 3 — review, customer details, submit
  - id: success-screen
    resource: ../../../src/components/SuccessScreen.tsx
    title: Post-submit confirmation screen
  - id: booking-types
    resource: ../../../src/types/booking.ts
    title: BookingData and RepairEstimate types
  - id: catalog-client
    resource: ../../../src/api/client.ts
    title: Frontend Core API client and catalog response types
  - id: mock-api
    resource: ../../../src/api/mockApi.ts
    title: Booking payload adapter and API-driven issue loading; no booking fallback
  - id: booking-submission-test
    resource: ../../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: booking-idempotency-client
    resource: ../../../src/api/idempotency.ts
    title: Opaque booking key generation and draft signature
  - id: idempotency-test
    resource: ../../../server/tests/idempotency.test.js
    title: Isolated booking idempotency integration tests
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Customer-safe taxonomy projection and selection resolution
  - id: repair-issue-test
    resource: ../../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract tests
  - id: catalog-test
    resource: ../../../server/tests/catalog.test.js
    title: Safe catalog contract tests
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: Authoritative backend estimate response
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe estimate and authority contract tests
  - id: adr-002
    resource: ../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md
    title: Accepted direction for Core API authority and mock fallback policy
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted direction for explicit LangGraph StateGraph orchestration
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: contract-003
    resource: ../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md
    title: Accepted booking-draft contract and P6-T03 persistence foundation
  - id: booking-draft-persistence
    resource: ../../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 separate PostgreSQL draft persistence and resume foundation
  - id: threat-model
    resource: ../../../docs/security/threat-model/system-threat-model.md
    title: P0-T04 system threat model
  - id: delivery-readiness
    resource: ../../../docs/delivery/operational-readiness-checklist.md
    title: Accepted delivery baseline for production readiness gates
  - id: delivery-rollout
    resource: ../../../docs/delivery/rollout-rollback-and-incident-plan.md
    title: Accepted delivery baseline for rollout and website fallback
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-types
    resource: ../../../shared/contracts/index.d.ts
    title: Shared API contract type declarations
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: http-security-docs
    resource: ../../../server/security/HTTP_SECURITY.md
    title: Booking request limits, CORS, and rate-limit contract
  - id: http-security-test
    resource: ../../../server/tests/http-security.test.js
    title: Focused booking body/rate-limit transport tests
---

## Steps

`App.tsx` renders one of `Step1DeviceIssue | Step2RepairDetails | Step3ReviewSubmit | SuccessScreen`
based on `BookingContext.step` (`1 | 2 | 3 | 'success'`), inside a `View Transitions API`-animated
container (falls back silently if unsupported).

1. **Step 1 — Device & issue**: device type/brand/model picker loaded from
   `GET /api/devices?category=all` through [`src/api/client.ts`](/src/api/client.ts), plus active repair
   issues loaded from `GET /api/repair-issues?deviceCategory=...`. The wizard stores backend-owned stable
   issue IDs, renders the returned EN/TR translations, and keeps bounded free-text or **voice** context
   separate from the taxonomy. Known selections store the backend `deviceId`; `Other` stores bounded custom
   text without a known ID. Voice recording posts audio to `POST /api/voice/summarize` (see
   [gemini-voice.md](../integrations/gemini-voice.md)) and writes the returned summary + detected issues
   back into the form.
2. **Step 2 — Service details**: service method (`pickup | technician | dropoff | post`) and a
   postcode/address/location availability check via `BookingContext.checkPostcode` /
   `checkCurrentLocation`, which call `POST /api/service-areas/validate` through
   [`mockApi.ts`](/src/api/mockApi.ts). Continuing to Step 3 is gated on
   `postcodeChecked && postcodeValid` (unless `brand === 'Other'`, which submits directly from Step 2).
3. **Step 3 — Review & submit**: customer name/phone/email with inline validation
   (`BookingContext.validateField`), then `triggerSubmit()`.
4. **Success**: shows the booking reference (`confirmation.reference`) once `submitBooking` resolves;
   renders a loading state (`isSubmitting`) in between.

## Core API estimate (TRY)

`BookingContext` requests the current estimate from `POST /api/estimates` through the existing API
client whenever device, repair issue, or service-method inputs change. The response supplies numeric
TRY `minPrice`/`maxPrice`, `estimatedMinutes`, parts availability, assumptions, warnings, a pricing
version, `validUntil`, and the custom-device manual-assessment flag. The wizard renders the returned
currency and shows loading/error states; it does not calculate a production price locally. Issue IDs are
loaded from the Core API taxonomy, and server validation rejects unknown, inactive, or device-incompatible
selections.

[ADR-002](../../../docs/architecture/decisions/ADR-002-core-api-source-of-truth.md) changes the accepted
direction: production booking creation uses server-side authoritative calculation, and frontend values
must be treated as previews, drafts, cached values, or historical snapshots rather than the source of
truth. `POST /api/bookings` recomputes the estimate from the validated device, issue IDs, service method,
and current settings; client-provided price fields are not sent by the frontend and are not authoritative.

## Submission (`triggerSubmit` → `submitBooking`)

`api.submitBooking()` in [`mockApi.ts`](/src/api/mockApi.ts) includes the selected backend `deviceId` when
known and sends one booking request through the Core API client with an opaque `Idempotency-Key`. The
client maps network, HTTP, invalid JSON, and invalid-shape failures to a controlled booking-submission
error. `BookingContext` keeps the same key for an unchanged retry, invalidates it after a material draft
change, preserves the entered form data, disables the submit action while pending, and opens the success
screen only after a non-empty backend reference is validated. No local booking store or browser-generated
reference remains.

[ADR-007](../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md) and
[ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md) define future Agent
booking rules: multi-turn booking must use typed graph state, explicit confirmation, draft-version
checks, outbox delivery, and idempotent booking creation. Implementation is pending and the current
website wizard has not changed.

[CONTRACT-003](../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md) defines the accepted
booking-draft shape. P6-T03 now implements the strict shared contract and separate PostgreSQL persistence
foundation with restart/delayed-return resume, ownership, idempotency, versioning, and expiry. The
multi-turn Agent wizard/API integration remains implementation pending. Product decisions such as mandatory
email, consent wording, draft retention, address schema, and final quote/legal wording remain deferred.

[P0-T04](../../../docs/security/threat-model/system-threat-model.md) documents booking-flow risks:
legacy/client-side estimate manipulation (the booking boundary now recomputes server-side), historical
false production success from mock fallback, public endpoint abuse, and destructive-test/storage hazards.
P1-T04 removes the false-success path; P1-T06 implements same-process key reservation, canonical
fingerprinting, replay, conflict handling, and uncertain-outcome retry in JSON compatibility mode. P2-T06
adds PostgreSQL transaction-bound reservation/completion, concurrent replay/conflict behavior, and controlled
database-failure responses. P3-T04 adds bounded booking request bodies, exact-origin transport handling,
and a category rate limit with retry metadata. Distributed channel safety, shared counters, deployed TLS,
and remaining runtime controls remain pending.

[P0-T05 delivery readiness](../../../docs/delivery/operational-readiness-checklist.md) makes production
mock disablement, website fallback, tracking-domain correctness, no localhost/staging URL emission, and
booking/idempotency gates explicit production-readiness requirements. P1-T04 verifies that the current
booking path has no mock fallback; delivery-level deployment and idempotency gates remain pending.

## Catalog loading and failure behavior

Step 1 loads the complete active device catalog and the applicable active repair-issue taxonomy through the
Core API. The staff Pricing panel uses the same device endpoint rather than synthesizing missing storefront
models. If either request fails, the picker shows a visible error and offers retry; the issue grid does not
silently restore a local production list. The explicit unlisted-device path remains available for catalog
failure. Backend estimate and booking boundaries validate known IDs, issue applicability, and labels, while
custom text remains bounded and untrusted.

This catalog migration is **Implemented** and **Verified** by the safe catalog test suite and frontend
build. The authoritative estimate path is **Implemented** and **Verified** by the safe pricing test suite
and frontend build. The repair-issue taxonomy path is **Implemented** and **Verified** by the safe taxonomy
contract suite and frontend build. P1-T04 booking fallback removal is **Implemented** and **Verified** by
the safe frontend boundary checks and frontend build.

## Common mistakes to avoid

- Don't add a new `BookingData` field without updating `defaultBookingData` in `BookingContext.tsx` and
  the payload built in `mockApi.ts`'s `submitBooking` — otherwise it's silently dropped before reaching
  the API.
- Don't gate Step 2→3 progression on anything other than `postcodeChecked && postcodeValid` (or the
  `brand === 'Other'` bypass) without also updating the disabled-button logic in `App.tsx`.
- Issue ids used by the wizard come from `GET /api/repair-issues` and are submitted unchanged as stable
  backend IDs. `diagnostics` is the canonical ID for the legacy `other` label; only the narrow server
  compatibility adapter resolves old labels. Do not add a second production taxonomy in `src/`.
