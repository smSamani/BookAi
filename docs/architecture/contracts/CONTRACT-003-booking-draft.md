# CONTRACT-003: Booking Draft

- Status: Accepted conceptual contract
- Implementation: P6-T03 durable persistence foundation implemented; booking-flow integration pending
- Date: 2026-08-02
- Owners: Core API booking-draft domain
- Consumers: Agent runtime, Core API booking creation, frontend preview flows, staff/audit views
- Related ADRs:
  - [ADR-001: PostgreSQL durable persistence](../decisions/ADR-001-postgresql-durable-persistence.md)
  - [ADR-002: Core API source of truth](../decisions/ADR-002-core-api-source-of-truth.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-01, R-04, R-06, R-08, R-09, R-10, R-12, R-15, R-18, R-21, R-23, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; P6-T03 -- durable draft persistence

## Purpose

Define the conceptual state for a booking-in-progress before a production booking is created. P6-T03 now
implements a strict `booking-draft-v1` persistence foundation and additive PostgreSQL `booking_drafts`
table. Production graph wiring and booking creation integration remain pending.

The runtime foundation stores the validated P5-T04 workflow state plus bounded field, authority, review,
and confirmation projections. It deliberately does not implement correction/recalculation, explicit
cancel/restart/pause controls, multiple-booking switching, language routing, or customer-facing delivery.

## Ownership and authority

The Core API booking-draft domain owns this contract. The Agent may help collect and propose fields, but
the Core API validates device, repair issue, service area, estimate, confirmation, and booking creation.
The draft ID is not a booking ID, and the booking ID is not the customer-visible reference.

## Trust boundary

Customer-provided and Agent-extracted values are untrusted until validated by Core API contracts.
Estimate and service-area snapshots are derived from the Core API. Confirmation must be bound to a
specific draft revision before booking creation.

## Contract shape

```ts
interface BookingDraftV1 {
  version: 1;
  id: string;
  revision: number;
  conversationId: string;
  customerId: string;
  state: "collecting" | "awaiting_confirmation" | "submitted" | "cancelled" | "expired";
  customer: {
    name?: string;
    phone?: string;
    email?: string;
  };
  device: {
    deviceId?: string;
    category?: string;
    brand?: string;
    model?: string;
    customDescription?: string;
  };
  repair: {
    issueIds: string[];
    issueDescriptions?: string[];
    customerDescription?: string;
  };
  service: {
    method?: "pickup" | "technician" | "dropoff" | "post";
    postcode?: string;
    addressProtectedReference?: string;
    appointmentDate?: string;
    appointmentTimeSlot?: string;
  };
  consent: {
    contactConsentAccepted?: boolean;
    termsAccepted?: boolean;
  };
  validation: {
    missingFields: string[];
    invalidFields: Array<{ field: string; code: string }>;
    lastValidatedAt?: string;
  };
  estimateSnapshot?: {
    currency: string;
    minPrice: number;
    maxPrice: number;
    generatedAt: string;
    source: "core_api";
  };
  serviceAreaSnapshot?: {
    serviceable: boolean;
    reasonCode?: string;
    generatedAt: string;
    source: "core_api";
  };
  confirmation?: {
    confirmedRevision: number;
    confirmedAt: string;
    confirmationMessageId: string;
  };
  submittedBookingId?: string;
  submittedBookingReference?: string;
  createdAt: string;
  updatedAt: string;
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `id` | Server-generated | Server-generated trusted | internal | Draft ID only, not booking ID. |
| `revision` | Required | Server-generated trusted | internal | Increments on material changes. |
| `conversationId` | Required | Server-generated trusted | internal | Opaque internal conversation ID. |
| `customerId` | Required | Server-generated trusted | internal | Customer identity, not channel ID. |
| `state` | Required | Server-generated trusted | internal | Draft lifecycle state. |
| `customer` | Conditionally required | Customer-provided untrusted until validated | personal | Required fields remain product decisions. |
| `device` | Conditionally required | Customer/Agent untrusted until Core API validates | customer-safe | `deviceId` is preferred when known. |
| `repair` | Conditionally required | Customer/Agent untrusted until Core API validates | personal | Issue IDs must map to authoritative taxonomy. |
| `service` | Conditionally required | Customer/Agent untrusted until Core API validates | personal | Address text is stored via protected reference. |
| `consent` | Conditionally required | Customer-provided untrusted until recorded | sensitive | Final copy and requirements deferred. |
| `validation` | Required | Derived by Core API | internal | Drives missing-field prompts. |
| `estimateSnapshot` | Optional until calculated | Derived from Core API | customer-safe | Snapshot, not frontend authority. |
| `serviceAreaSnapshot` | Optional until calculated | Derived from Core API | customer-safe | Snapshot of eligibility decision. |
| `confirmation` | Conditionally required before submit | Server-generated trusted | internal | Binds customer confirmation to a revision. |
| `submittedBookingId` | Server-generated after submit | Server-generated trusted | internal | Booking ID only. |
| `submittedBookingReference` | Server-generated after submit | Server-generated trusted | customer-safe | Customer-visible reference. |
| `createdAt` / `updatedAt` | Server-generated | Server-generated trusted | internal | ISO 8601 UTC timestamps. |

## Required validation

- Validate customer fields server-side.
- Validate repair issues against the authoritative Core API taxonomy.
- Validate device identifiers and ad-hoc device policy.
- Validate service method, postcode/address, appointment fields, and consent requirements.
- Treat frontend, Agent, and model values as drafts until Core API validation.
- Require a current confirmation before creating a booking.
- Reject stale confirmation when the draft revision changed.

## Lifecycle and state rules

Drafts start in `collecting`, move to `awaiting_confirmation` only after required validation passes, and
move to `submitted` only after confirmation and idempotent booking creation. `cancelled` and `expired`
are terminal unless an explicit reopen/copy operation is later defined. A confirmed draft revision may
create at most one booking.

## Privacy and data classification

Customer name, phone, email, address, descriptions, and issue narratives are `personal`; consent flags
are `sensitive`. Estimate and service-area snapshots shown to the customer are `customer-safe`. Draft
IDs, validation metadata, and revision numbers are `internal`.

## Idempotency and correlation

Booking creation uses a stable key such as `create-booking:{booking_draft_id}:{confirmed_version}`.
Draft ID, revision, booking ID, customer-visible reference, conversation ID, Agent run ID, and queue job
ID remain distinct.

## Compatibility and versioning

This contract is `version: 1`. Adding optional draft fields is compatible. Changing state semantics,
confirmation revision rules, or draft/booking/reference separation is breaking.

## Invalid examples

- A booking is created from draft revision 4 after the customer confirmed revision 3.
- `id` is reused as the customer-visible booking reference.
- Agent-extracted issue text is stored as authoritative issue taxonomy without Core API validation.
- A browser preview estimate is treated as the authoritative estimate.

## Valid example

```json
{
  "version": 1,
  "id": "draft_01K0EXAMPLE0001",
  "revision": 3,
  "conversationId": "conv_01K0EXAMPLE0001",
  "customerId": "cus_01K0EXAMPLE0001",
  "state": "awaiting_confirmation",
  "customer": {
    "name": "Fictional Customer",
    "phone": "+90 555 000 0000"
  },
  "device": {
    "deviceId": "device_iphone_14",
    "brand": "Apple",
    "model": "iPhone 14"
  },
  "repair": {
    "issueIds": ["screen"],
    "customerDescription": "The display is cracked."
  },
  "service": {
    "method": "pickup",
    "postcode": "34000"
  },
  "consent": {
    "contactConsentAccepted": true
  },
  "validation": {
    "missingFields": [],
    "invalidFields": [],
    "lastValidatedAt": "2026-08-02T00:20:00Z"
  },
  "estimateSnapshot": {
    "currency": "TRY",
    "minPrice": 1200,
    "maxPrice": 1800,
    "generatedAt": "2026-08-02T00:20:00Z",
    "source": "core_api"
  },
  "createdAt": "2026-08-02T00:15:00Z",
  "updatedAt": "2026-08-02T00:20:00Z"
}
```

## Failure behavior

Invalid drafts remain collectable with stable field errors. Stale confirmations are rejected without
creating bookings. Uncertain booking-write outcomes use the error-envelope pattern and reconciliation
before retrying side effects.

## Deferred decisions

- Whether email is mandatory.
- Final consent wording and required consent fields.
- Final service-mode enum.
- Address schema and protected-address storage.
- Draft expiry duration.
- Unsupported/ad-hoc device policy.
- Final customer-visible currency.
- Appointment-slot policy.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- P1-T06 -- Idempotent booking API design.
- P5-T04 -- Booking confirmation gate.
- Phase 6 multi-turn slot filling.
- Core API booking-draft persistence and validation.
- P6-T03 -- durable PostgreSQL draft persistence and resume foundation.

## Evidence

- [ADR-002](../decisions/ADR-002-core-api-source-of-truth.md) requires the Core API to own booking
  creation, estimates, references, and customer-safe projections.
- [ADR-007](../decisions/ADR-007-explicit-langgraph-stategraph.md) requires confirmation gates and draft
  version checks.
- [P0-T01 audit](../current-system-baseline-audit.md) records current client-side estimate drift and no
  booking-draft runtime.
- [P6-T03 draft persistence](../booking-draft-persistence.md) records the implemented PostgreSQL draft
  boundary, expiry policy, ownership, idempotency, and deferred workflow integration.
