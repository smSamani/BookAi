---
type: Data Model
title: Booking Data Model
description: The booking/repair shapes used across the wizard, the backend API, and the inactive Postgres persistence boundary — three related but distinct representations.
resource: ../../../
tags: [interfaces, data-model, booking]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-02T20:22:51Z
sources:
  - id: booking-types
    resource: ../../../src/types/booking.ts
    title: Frontend wizard-local types (BookingData, RepairEstimate, BookingConfirmation)
  - id: client-ts
    resource: ../../../src/api/client.ts
    title: Frontend mirror of backend response shapes (BackendBooking, BackendEstimate)
  - id: booking-store
    resource: ../../../server/services/bookingStore.js
    title: Actual backend booking object shape (implicit, from createBooking payload)
  - id: schema-sql
    resource: ../../../server/db/schema.sql
    title: Legacy pointer to the versioned Postgres migrations
  - id: database-readme
    resource: ../../../server/db/README.md
    title: Implemented PostgreSQL migration and schema boundary
  - id: booking-migration
    resource: ../../../server/db/migrations/0002_create_core_booking_schema.sql
    title: Implemented core booking/status/idempotency schema
  - id: repository-readme
    resource: ../../../server/repositories/README.md
    title: Repository interfaces and persistence mapping boundary
  - id: booking-mapper
    resource: ../../../server/repositories/postgres/mappers/bookingMapper.js
    title: Booking domain-to-row and row-to-domain mapping
  - id: repository-test
    resource: ../../../server/tests/db-repositories.test.js
    title: Repository mapping and PostgreSQL safety tests
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted direction for explicit LangGraph StateGraph orchestration
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: contract-003
    resource: ../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md
    title: Accepted conceptual contract for booking drafts
  - id: catalog-client
    resource: ../../../src/api/client.ts
    title: Backend catalog response and booking API mirrors
  - id: catalog-app
    resource: ../../../server/app.js
    title: Device ID and custom-device validation at booking creation
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: Authoritative estimate response and booking recomputation
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe estimate and booking-authority tests
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy and pricing relationships
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Stable-ID selection resolution and canonical booking issue summaries
  - id: repair-issue-test
    resource: ../../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy and selection contract tests
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/bookings.js
    title: Shared Zod booking runtime schemas and projections
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: booking-idempotency-store
    resource: ../../../server/services/bookingIdempotencyStore.js
    title: Booking idempotency record shape and replay persistence
  - id: booking-fingerprint
    resource: ../../../server/services/bookingFingerprint.js
    title: Canonical booking request fingerprint fields
  - id: runtime-persistence
    resource: ../../../server/services/runtimePersistence.js
    title: PostgreSQL and JSON booking persistence facade
---

There are **three** related-but-distinct representations of "a booking" in this codebase. Know which one
you're in before changing a field.

Accepted architectural direction is implementation pending: [ADR-007](../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md)
adds a future typed Agent graph state and booking-draft concept, and [ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
adds future inbox/outbox/idempotency concepts. These do not exist in the running backend or frontend
types today.

[CONTRACT-003](../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md) now defines the
accepted conceptual booking-draft shape for future shared runtime schemas. P1-T05 implements current
booking request/response, public tracking/chat, and explicit staff projection schemas, but the conceptual
booking-draft schema, database table, API route, and multi-turn Agent state remain implementation pending.
P1-T06 adds the current booking-creation idempotency header and an internal record containing the key,
canonical-input fingerprint, booking ID/reference, completion status, and stored public response. P2-T06
uses the same conceptual record through the PostgreSQL repository and booking transaction in PostgreSQL
mode; the explicit JSON compatibility path remains limited by file persistence.

## 1. `BookingData` (frontend wizard input, `src/types/booking.ts`)

The in-progress form state while a customer is filling out the wizard (`BookingContext.bookingData`).
Fields: `deviceType`, `brand`, `model`, `deviceId`, `customModel`, `issueIds[]`, `customDescription`, `hasVoiceNote`,
`serviceMethod`, `postcode` + service-area check results, `appointmentDate/TimeSlot`, `photos[]`
(base64), `customerName/Phone/Email`. This never leaves the browser as-is — the frontend API adapter's
`submitBooking()` transforms it into the `POST /api/bookings` payload. `deviceId` is the backend-owned
catalog identifier for a known device and is empty for an explicitly custom/unlisted device. `issueIds[]`
comes from the active Core API repair-issue taxonomy; `customDescription` is bounded untrusted intake text,
not a new taxonomy record. Custom brand/model text also remains untrusted input.

## 2. `BackendBooking` (API response shape, `src/api/client.ts`)

What the backend actually returns from booking endpoints — the frontend's shared-contract-derived view of
server truth:
`id`, `reference`, `status`, `statusHistory[]`, `device`, `issues[]`, `serviceMethod`, `serviceArea`,
`appointment`, `estimate`, `assignedTechnician`, `messages[]`, `customer` (staff-only),
`intake` (staff-only), `createdAt`/`updatedAt`. The backend derives `issues[]` as canonical `{ id, name,
description }` summaries from the selected taxonomy records rather than persisting arbitrary client labels.
This is the shape to extend when adding a field the backend should return.

P1-T05 validates booking requests at the Core API boundary, strips the legacy client `estimate` input, and
recomputes the authoritative estimate server-side. `projectPublicBooking()` explicitly allow-lists the
customer-safe tracking/chat projection; `projectStaffBooking()` adds only the staff-scoped customer and
intake fields. Internal storage fields, provider keys, and pricing metadata are not public API fields.

### Authoritative estimate

The `BackendEstimate` nested in a booking response mirrors the Core API pricing contract: numeric
`minPrice`/`maxPrice` in `currency` (currently TRY), `estimatedMinutes`, `partsAvailability`, public
`issues[]`, `warnings[]`, customer-safe `assumptions[]`, a pricing `version`, a bounded `validUntil`,
and `manualAssessmentRequired`. The booking route recomputes this object from validated device, issue,
and service-method inputs; a client-provided estimate is not authoritative and is not persisted.

The frontend `RepairEstimate` normalizes the response for display. This display normalization does not
calculate a price, and P1-T04 requires a valid backend reference before the normalized estimate can appear
on the success screen.

### Repair-issue selection

Known issue selections use backend-owned stable IDs. The Core API resolves those IDs, rejects unknown,
inactive, and device-incompatible records, and accepts only a narrow legacy label adapter for older clients;
`diagnostics` is canonical for the legacy `other` label. Existing stored booking issue summaries remain
readable without a historical migration.

## 3. `server/db/schema.sql` (legacy pointer)

The file now points readers to the authoritative, versioned SQL migrations under
`server/db/migrations/`. **The running backend does not use this schema yet** — `bookingStore.js` still
stores one flat JSON object per booking, denormalized (e.g. `device` and `issues` are embedded, not
foreign keys). The migration runner, initial relational schema, booking mapper, PostgreSQL repository,
and JSON compatibility adapter are implemented, but repository wiring, JSON import, and runtime cutover
remain pending. See [project/open-questions.md](../../project/open-questions.md).

## Booking confirmation boundary

`api.createBooking()` validates that the response contains a booking object, a non-empty backend
reference, required identifiers, and a finite estimate range. `BookingContext` does not enter the success
state until this validation succeeds. Network failures, HTTP errors, invalid JSON, and invalid success
shapes remain customer-visible retryable errors; the same idempotency key is retained for an unchanged
retry, and no local booking record is created.

## Common mistakes to avoid

- Don't add a field to `BookingData` and assume it reaches the backend automatically — it must be added
  to the payload built in the frontend API adapter's `submitBooking()` and handled in `server/app.js`'s
  `POST /api/bookings`.
- Don't write code against `server/db/schema.sql`'s normalized shape expecting it to match live API
  responses — use `BackendBooking` instead.
- Don't trust a client issue label or description as taxonomy data. Send stable `issueIds`; bounded
  `description` is only customer intake context and the server recomputes pricing and issue summaries.
