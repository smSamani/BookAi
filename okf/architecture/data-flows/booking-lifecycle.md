---
type: Data Flow
title: Booking Lifecycle
description: A booking's journey from wizard submission through the 12-status repair pipeline to completion.
resource: ../../../
tags: [architecture, data-flow, booking]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-07T21:48:03Z
sources:
  - id: server-app
    resource: ../../../server/app.js
    title: allowedStatuses set and booking endpoints
  - id: client-ts
    resource: ../../../src/api/client.ts
    title: WORKFLOW_ORDER, BOOKING_STATUS_META, canonicalTimeline
  - id: booking-store
    resource: ../../../server/services/bookingStore.js
    title: statusHistory append-only log
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: Server-side estimate recomputation at booking boundary
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe booking-price authority checks
  - id: booking-submission-test
    resource: ../../../server/tests/booking-submission.test.js
    title: Safe frontend booking-submission boundary checks
  - id: booking-idempotency-store
    resource: ../../../server/services/bookingIdempotencyStore.js
    title: Same-process booking idempotency reservation and replay store
  - id: booking-fingerprint
    resource: ../../../server/services/bookingFingerprint.js
    title: Canonical booking request fingerprinting
  - id: idempotency-test
    resource: ../../../server/tests/idempotency.test.js
    title: Isolated booking idempotency integration tests
  - id: adr-004
    resource: ../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md
    title: Accepted direction for Redis/BullMQ asynchronous processing
  - id: adr-006
    resource: ../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted direction for Telegram escalation tickets
  - id: adr-007
    resource: ../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md
    title: Accepted direction for explicit LangGraph StateGraph orchestration
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: adr-011
    resource: ../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md
    title: Accepted direction for PostgreSQL access and migrations
  - id: database-migration
    resource: ../../../server/db/migrations/0002_create_core_booking_schema.sql
    title: Implemented core booking and status-history schema migration
  - id: json-import
    resource: ../../../server/db/JSON_IMPORT.md
    title: Guarded booking import and reconciliation contract
  - id: repository-readme
    resource: ../../../server/repositories/README.md
    title: Repository interfaces and transaction boundary
  - id: booking-repository
    resource: ../../../server/repositories/postgres/postgresBookingRepository.js
    title: Direct PostgreSQL booking lifecycle repository
  - id: transaction-helper
    resource: ../../../server/db/transaction.js
    title: Explicit PostgreSQL transaction helper
  - id: contract-002
    resource: ../../../docs/architecture/contracts/CONTRACT-002-normalized-outbound-message.md
    title: Accepted conceptual contract for normalized outbound messages
  - id: contract-003
    resource: ../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md
    title: Accepted conceptual contract for booking drafts
  - id: booking-draft-persistence
    resource: ../../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 PostgreSQL booking draft persistence and resume foundation
  - id: contract-006
    resource: ../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md
    title: Accepted conceptual contract for escalation ticket state
  - id: threat-flows
    resource: ../../../docs/security/threat-model/trust-boundaries-and-data-flows.md
    title: P0-T04 trust boundaries and data flows
  - id: delivery-rollout
    resource: ../../../docs/delivery/rollout-rollback-and-incident-plan.md
    title: Accepted delivery baseline for rollout, rollback, and incidents
---

## Status set

The backend accepts any of 12 statuses (`server/app.js` `allowedStatuses`):

```
submitted → confirmed → assigned → collected → diagnosing → awaiting_parts
  → repairing → quality_check → ready → out_for_delivery → completed
(+ cancelled, reachable from anywhere)
```

`WORKFLOW_ORDER` in [`src/api/client.ts`](/src/api/client.ts) is the forward order used to render
progress; `cancelled` is appended separately in `StatusControl` since it's a terminal side-branch, not a
pipeline stage.

**Note:** P1-T04 removed the old client-only mock lifecycle and its 7-status frontend type definitions.
Real, backend-tracked bookings use the 12-status set; do not reintroduce a second frontend status model
or treat a local browser state as a booking record.

## Flow

```mermaid
sequenceDiagram
  participant Wizard as Booking wizard (Step3)
  participant Client as api/client.ts
  participant Server as server/app.js
  participant Store as bookingStore.js

  Wizard->>Client: submitBooking(bookingData, authoritativeEstimate)
  Client->>Server: POST /api/bookings
  Server->>Server: resolveDevice() or syntheticDevice()
  Server->>Server: recompute authoritative estimate from validated inputs
  Server->>Server: validateServiceArea() (does NOT block)
  Server->>Store: createBooking({..., status: "submitted"})
  Store-->>Server: booking (reference: ATA-YYYYMMDD-XXXXXX)
  Server-->>Client: 201 { booking, nextActions }
  Client-->>Wizard: confirmation.reference

  Note over Server,Store: Staff review (admin/technician dashboard)
  Server->>Store: updateBookingStatus() / assignBooking()
  Store-->>Server: booking with appended statusHistory entry

  Note over Wizard,Server: Customer tracking (any time)
  Wizard->>Server: GET /api/bookings/:reference/status
  Server-->>Wizard: publicBooking() (no customer/intake fields)
```

## Key rules

- **Out-of-area does not block submission.** `validateServiceArea()` is always computed and stored on the
  booking, but an unserviceable area does not stop `createBooking` — the booking enters the queue at
  `submitted` so an admin can approve (`confirmed`) or reject (`cancelled`) it manually.
- **Server pricing wins.** The wizard fetches the Core API estimate for display, but the booking route
  recomputes the TRY estimate from the validated device, issue IDs, service method, and current settings.
  Client-provided price fields are ignored and are not persisted. The estimate includes a pricing version,
  bounded validity, assumptions, and explicit manual assessment for unsupported devices.
- **`statusHistory` is append-only.** Every status change and assignment appends a new entry
  (`{ status, note, at, actor }`); nothing is ever mutated or removed. `BookingTimeline`
  (frontend) collapses this into a display list; `canonicalTimeline()` in `client.ts` further collapses it
  into "first time each `WORKFLOW_ORDER` stage was reached" for a clean customer-facing progress view —
  moving a booking backward and forward does not spam the customer's tracking view, but does show fully
  in the staff `BookingTimeline`.
- **`publicBooking()` vs `technicianBooking()`.** The public tracking endpoint
  (`GET /api/bookings/:ref/status`) strips `customer` and `intake` fields; staff endpoints
  (`GET /api/technician/bookings*`) include them. Do not add PII to the fields `publicBooking()` returns.
- **Backend references are the only booking references.** Real backend bookings get
  `ATA-YYYYMMDD-XXXXXX` (`bookingStore.js`). P1-T04 removed the frontend local-fallback store and
  `REP-26-XXXX` reference generation; a booking reference must come from the Core API.
- **Booking creation is idempotent within current JSON limits.** `POST /api/bookings` validates an opaque
  `Idempotency-Key`, fingerprints canonical business input, reserves before the booking write, replays the
  stored public result for the same key/fingerprint, and returns a sanitized `409` conflict for changed
  input. The frontend reuses the key for unchanged uncertain retries. Same-process key serialization and
  temporary isolated tests prevent duplicate same-key writes; JSON files do not provide distributed locking,
  transactional cross-file atomicity, or exactly-once semantics.
- **Accepted future messaging direction, implementation pending.** [ADR-004](../../../docs/architecture/decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
  requires future messaging and Agent workflows to persist customer messages before queueing, serialize
  processing per conversation, and use database idempotency for side effects. [ADR-006](../../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md)
  requires unknown/non-authoritative Agent questions to create durable escalation tickets instead of
  blocking a graph run. The current website booking lifecycle does not yet include these messaging
  tables, queues, or tickets.
- **Future Agent booking direction, implementation pending.** [ADR-007](../../../docs/architecture/decisions/ADR-007-explicit-langgraph-stategraph.md)
  requires booking creation through the Agent to pass deterministic validation, explicit confirmation,
  and draft-version checks. [ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
  requires confirmed draft versions, logical Agent responses, escalations, and admin answers to use
  database-enforced idempotency.
- **P2-T02/P2-T03/P2-T06 persistence boundary implemented; production cutover pending.** [ADR-011](../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md)
  selects direct `pg` repositories, SQL-first versioned migrations, and explicit transaction boundaries
  for booking, status, idempotency, and future outbox writes. P2-T06 adds an explicit runtime composition
  root: PostgreSQL mode uses repository-backed booking/tracking/staff/status/history/Repair Chat/settings
  paths and one transaction for booking plus idempotency; JSON mode remains explicit compatibility. P2-T04
  implements a separate validated import and reconciliation operation. Production import/cutover remains
  operator-controlled and has not been executed.
- **Accepted contracts, with runtime implementation status mixed.** [CONTRACT-003](../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md)
  defines the booking draft and confirmation-revision shape, and P6-T03 implements its separate
  PostgreSQL persistence foundation. [CONTRACT-002](../../../docs/architecture/contracts/CONTRACT-002-normalized-outbound-message.md)
  defines future outbox-owned customer messages, and [CONTRACT-006](../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md)
  defines future unknown-answer escalation states. The draft foundation does not change the current
  website booking lifecycle or activate production Agent routing.
- **Threat model accepted, runtime controls pending.** [P0-T04 data flows](../../../docs/security/threat-model/trust-boundaries-and-data-flows.md)
  document current website booking, public tracking, and future WhatsApp, Telegram, Agent tool, outbox,
  and LangSmith flows with their trust boundaries and required future controls.
- **Delivery baseline accepted, implementation pending.** [P0-T05 rollout plan](../../../docs/delivery/rollout-rollback-and-incident-plan.md)
  requires staged rollout, canary gates, Agent and channel kill switches, website booking/tracking
  fallback, rollback authority, incident ownership, and a stop condition for duplicate bookings or data
  leakage before future Agent/WhatsApp flows reach production.

## Common mistakes to avoid

- Don't assume statuses only move forward — `StatusControl` and the backend both allow jumping to any
  status, including backward, for correcting mistakes.
- Don't add a new status without updating `allowedStatuses` (`server/app.js`), `WORKFLOW_ORDER` /
  `BOOKING_STATUS_META` (`src/api/client.ts`), and this document together.
