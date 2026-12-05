---
type: Module
title: Booking Store and Runtime Persistence
description: JSON compatibility booking store and the repository-backed runtime persistence boundary.
resource: ../../../server/services/bookingStore.js
tags: [architecture, backend, persistence]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-07T21:48:03Z
sources:
  - id: booking-store
    resource: ../../../server/services/bookingStore.js
    title: Booking CRUD over storage/bookings.json
  - id: booking-idempotency-store
    resource: ../../../server/services/bookingIdempotencyStore.js
    title: Separate booking idempotency records and same-process reservation lock
  - id: idempotency-test
    resource: ../../../server/tests/idempotency.test.js
    title: Isolated idempotency and booking persistence tests
  - id: schema-sql
    resource: ../../../server/db/schema.sql
    title: Intended (not yet implemented) Postgres schema
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: Server-authoritative estimate stored with each new booking
  - id: adr-001
    resource: ../../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md
    title: Accepted direction for PostgreSQL production persistence
  - id: adr-010
    resource: ../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: adr-011
    resource: ../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md
    title: Accepted direction for PostgreSQL access and migrations
  - id: database-readme
    resource: ../../../server/db/README.md
    title: PostgreSQL migration and cutover boundary
  - id: json-import
    resource: ../../../server/db/JSON_IMPORT.md
    title: Guarded JSON-to-PostgreSQL booking import contract
  - id: repository-readme
    resource: ../../../server/repositories/README.md
    title: Repository interfaces, implementations, and JSON compatibility boundary
  - id: runtime-persistence
    resource: ../../../server/services/runtimePersistence.js
    title: Runtime persistence facade and PostgreSQL booking transaction
  - id: runtime-composition
    resource: ../../../server/createRuntime.js
    title: Explicit runtime repository selection
  - id: runtime-cutover
    resource: ../../../server/db/RUNTIME_CUTOVER.md
    title: PostgreSQL runtime cutover and rollback runbook
  - id: test-storage
    resource: ../../../server/db/testStorage.js
    title: Protected runtime storage and temporary JSON fixture helper
  - id: test-safety
    resource: ../../../server/db/testSafety.js
    title: Test-only storage path guard
  - id: test-runbook
    resource: ../../../server/db/TEST_DATABASE.md
    title: Test persistence safety runbook
  - id: booking-repository
    resource: ../../../server/repositories/postgres/postgresBookingRepository.js
    title: Direct PostgreSQL booking repository and mapper boundary
  - id: repository-test
    resource: ../../../server/tests/db-repositories.test.js
    title: Booking repository and transaction safety tests
  - id: messaging-persistence
    resource: ../../../docs/architecture/messaging-persistence.md
    title: P4-T02 messaging persistence foundation and compatibility boundary
  - id: messaging-migration
    resource: ../../../server/db/migrations/0006_messaging_persistence.sql
    title: Additive messaging schema migration
  - id: messaging-test
    resource: ../../../server/tests/db-messaging.test.js
    title: Messaging persistence integration and rollback tests
  - id: booking-migration
    resource: ../../../server/db/migrations/0002_create_core_booking_schema.sql
    title: Implemented core booking schema migration
  - id: contract-001
    resource: ../../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted conceptual contract for normalized inbound messages
  - id: contract-002
    resource: ../../../docs/architecture/contracts/CONTRACT-002-normalized-outbound-message.md
    title: Accepted conceptual contract for normalized outbound messages
  - id: contract-003
    resource: ../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md
    title: Accepted conceptual contract for booking drafts
  - id: booking-draft-persistence
    resource: ../../../docs/architecture/booking-draft-persistence.md
    title: P6-T03 PostgreSQL booking-draft persistence foundation
  - id: contract-006
    resource: ../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md
    title: Accepted conceptual contract for escalation ticket state
  - id: threat-register
    resource: ../../../docs/security/threat-model/threat-register.md
    title: P0-T04 threat register
  - id: delivery-db-backup
    resource: ../../../docs/delivery/database-migration-and-backup-plan.md
    title: Accepted delivery baseline for database migration and backups
---

## What it is

`server/services/bookingStore.js` remains the explicit JSON compatibility implementation. It persists all
bookings as a single JSON array in `server/storage/bookings.json` (gitignored, created on first use). Every
exported function (`readBookings`/`writeBookings` internally) reads and rewrites the **entire file** — there
is no indexing, pagination, or partial write.

[ADR-001](../../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md) accepts
PostgreSQL as the durable production persistence layer. P2-T06 wires the Core API through
`server/services/runtimePersistence.js` and the explicit composition root: PostgreSQL mode uses the
PostgreSQL booking/message/idempotency repositories, while JSON mode deliberately uses this compatibility
store. Production data import and cutover execution remain pending.

## API surface

| Function | Behavior |
|---|---|
| `createBooking(payload)` | Assigns `id` (UUID), `reference` (`ATA-YYYYMMDD-XXXXXX`), `status: "submitted"`, seeds `statusHistory` with one entry, appends to the array. |
| `getBooking(idOrReference)` | Linear find by `id` or `reference`. |
| `listBookings(filters)` | Linear filter by `status` / `hubCode` / `appointment.date`, sorted newest-first by `createdAt`. |
| `updateBookingStatus(idOrReference, { status, note, actor })` | Replaces `status`, appends a `statusHistory` entry. |
| `assignBooking(idOrReference, { technician, actor, note })` | Sets `assignedTechnician`, appends a `statusHistory` entry describing the assignment. |
| `addBookingMessage(idOrReference, { role, author, body })` | Appends to `messages[]`. |

## Data shape

The booking object shape is defined implicitly by what `createBooking` is called with (from
`app.js`'s `POST /api/bookings` handler) plus the fields this module adds. The closest authoritative type
is `BackendBooking` in [`src/api/client.ts`](/src/api/client.ts), which mirrors what the API actually
returns — **not** `server/db/schema.sql`, which describes a normalized relational shape this store does
not implement (no `customers` table, no `booking_issues` join table, etc.). New booking estimates are
recomputed by `estimateService` at the API boundary and include the current TRY bounds, assumptions,
warnings, pricing version, validity timestamp, and custom-device assessment state; the store does not
accept a client estimate as authoritative.

## Invariants and risks

- **JSON mode has no database locking.** Concurrent requests that both read-modify-write can race (last
  write wins, silently dropping the other's change). JSON mode is limited to explicit development, test,
  or rollback compatibility; PostgreSQL mode uses database transactions and constraints for its runtime
  booking/idempotency path.
- **Unbounded file growth.** The whole file is read and rewritten on every mutation; this does not scale
  past a small number of bookings.
- **Test isolation is explicit.** `server/tests/api.test.js` redirects its booking, idempotency, and
  settings writes to fictional temporary files. `server/db/testStorage.js` protects the active runtime
  files with byte and SHA-256 checksums, and test-only storage setters reject paths under `server/storage/`.
  The active JSON store is not deleted by `npm run test:server`.
- **Accepted direction.** New production-grade persistent features must not add more JSON-file stores;
  migration work uses versioned PostgreSQL migrations, isolated test persistence, and validated JSON
  import/cutover steps.
- **P2-T02/P2-T03/P2-T06 database boundary implemented; production cutover pending.** [ADR-011](../../../docs/architecture/decisions/ADR-011-postgresql-access-and-migration-approach.md)
  selects direct `pg` behind repository interfaces. The versioned booking/status/idempotency schema and
  repository implementations now exist with constraints, indexes, mappers, and explicit transactions.
  P2-T04 adds the guarded import operation and P2-T06 selects the repository bundle explicitly. JSON and
  PostgreSQL are never parallel writable sources; no production data import has been executed.
- **P4-T02 messaging persistence implemented; messaging workflows pending.** Migration 0006 extends the
  existing PostgreSQL `messages` table and adds channel identities, conversations, inbound events, and
  outbox records with constraints, indexes, mappers, repositories, and explicit transaction coverage.
  The JSON bridge remains website-only and fails closed for channel-neutral messaging. WAHA, Telegram,
  Redis/BullMQ producers/workers, connector dispatch, and Agent integration are not implemented.
- **Booking idempotency is mode-specific.** P1-T06 stores the validated key, canonical
  request fingerprint, booking ID/reference, status, and public replay response in the ignored
  `server/storage/booking-idempotency.json` file. `server/app.js` reserves that record before calling
  `createBooking()` in JSON mode and serializes operations sharing a key within the current Node process.
  The booking JSON write and idempotency write are separate operations, so JSON mode is not transactional
  or exactly-once. PostgreSQL mode performs reservation, booking creation, response completion, and rollback
  in one database transaction. [ADR-010](../../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md)
  still governs future durable inbox/outbox side effects.
- **Accepted contracts, with implementation status mixed.** [CONTRACT-001](../../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md),
  [CONTRACT-002](../../../docs/architecture/contracts/CONTRACT-002-normalized-outbound-message.md),
  [CONTRACT-003](../../../docs/architecture/contracts/CONTRACT-003-booking-draft.md), and
  [CONTRACT-006](../../../docs/architecture/contracts/CONTRACT-006-escalation-ticket-state-machine.md)
  define message, outbox, draft, and escalation-ticket shapes. The JSON compatibility store does not hold
  these channel-neutral records; PostgreSQL now contains the P4-T02 messaging foundation and the P6-T03
  booking-draft foundation. Production Agent routing, connector workflows, and escalation tickets remain
  pending.
- **Threat model accepted, runtime controls are partial.** [P0-T04](../../../docs/security/threat-model/threat-register.md)
  records JSON lost-update, corruption, direct-editing, backup, migration, plaintext secret, and
  destructive-test risks. P2-T05 implements isolated PostgreSQL test schemas and runtime-storage
  protection; production PostgreSQL, backup operations, and JSON lost-update controls remain pending.
- **Delivery baseline accepted, implementation pending.** [P0-T05 migration and backup plan](../../../docs/delivery/database-migration-and-backup-plan.md)
  requires versioned migrations, reviewed migration order, temporary database tests, JSON import dry run,
  pre-migration backup, duplicate handling, cutover, recovery instructions, PostgreSQL backups, and
  restore-test evidence before production cutover.
- **P2-T04 import tooling and P2-T06 runtime composition implemented; production cutover pending.** [JSON import contract](../../../server/db/JSON_IMPORT.md)
  reads fixed JSON source files without modifying them, requires an external verified backup before apply,
  reports duplicates/conflicts without overwrite, and imports through the PostgreSQL repositories in one
  transaction. Runtime mode is selected explicitly; production import and cutover remain operator-controlled.

## Common mistakes to avoid

- Don't bypass this module to read/write `storage/bookings.json` directly from a route handler or script
  — future changes to the storage format (e.g. migrating to Postgres) should only require changing this
  file's internals, not every caller.
- Don't assume `server/db/schema.sql` reflects the current data shape when writing code against bookings
  — verify against `bookingStore.js` and `BackendBooking` instead.
