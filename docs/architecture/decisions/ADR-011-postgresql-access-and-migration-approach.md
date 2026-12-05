# ADR-011: PostgreSQL Access and Migration Approach

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-01, R-02, R-15, R-18, R-23, R-26; P2-T01
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-001: PostgreSQL as durable production persistence](ADR-001-postgresql-durable-persistence.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-004: Redis and BullMQ for durable asynchronous processing](ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-009: Individual staff authentication and scoped service identities](ADR-009-staff-auth-service-identities.md)
  - [ADR-010: Durable inbox, outbox, and idempotency model](ADR-010-inbox-outbox-idempotency.md)
  - [Database migration and backup plan](../../delivery/database-migration-and-backup-plan.md)
  - [OKF booking store](../../../okf/architecture/components/booking-store.md)
  - [OKF testing workflow](../../../okf/workflows/testing.md)
- Supersedes: None
- Superseded by: None

## Context

ADR-001 selects PostgreSQL as the future durable production source of truth, but intentionally leaves
the database-access technology open. P2-T01 resolves that implementation-direction question before
schema migrations and repository work begin.

iFixNow currently has a small ESM JavaScript backend built on Node's native HTTP server. The route layer
in `server/app.js` calls service modules directly. `server/services/bookingStore.js` reads and rewrites
the complete `server/storage/bookings.json` array for booking creation, lookup, status changes,
assignments, and messages. `server/services/adminSettingsStore.js` synchronously reads and rewrites
`server/storage/admin-settings.json` for pricing, coverage, custom-device, and AI settings. The separate
`server/services/bookingIdempotencyStore.js` is a narrow JSON-limited reservation/replay mechanism added
for same-process booking retries; it is not a transaction with the booking store.

`server/db/schema.sql` contains an initial relational sketch for devices, repair issues, service areas,
customers, bookings, booking issues, and status events, but the running application does not load or
apply it. There is no migration directory, PostgreSQL client, repository abstraction, transaction helper,
database configuration, or database test harness. The package is ESM (`"type": "module"`) and currently
contains React/Vite, Zod, and UI dependencies only. The backend has no ORM, query builder, or framework
that would impose a persistence model.

The next implementation work must support bookings, status history, messages, conversations, channel
identities, inbound events, outbox records, idempotency records, escalation tickets, staff users, roles,
permissions, audit events, and admin settings. These records need relational constraints, explicit
transactions, operationally visible SQL, safe migrations, and isolated test databases without coupling
the frontend or future Agent directly to PostgreSQL.

## Current constraints

- The current backend is ESM JavaScript, not a TypeScript server.
- The current HTTP server is a raw Node implementation; this ADR does not authorize a framework migration.
- JSON stores use read/modify/write operations over whole files and have no database transaction boundary.
- Booking and idempotency writes are separate, so P1-T06 is not distributed or exactly-once.
- There are no repository interfaces or dependency-injection seams for persistence.
- `server/db/schema.sql` is evidence of intended relational modeling, not a runtime schema source.
- `node:test` suites use ephemeral ports and, where needed, injectable temporary JSON paths. The broad
  `npm run test:server` suite still deletes the fixed booking file and is unsafe against live data.
- `package.json` and `package-lock.json` contain no PostgreSQL driver, query builder, ORM, or migration
  runner. Dependency installation is outside this task.
- The Core API remains the business-data authority. The frontend and future Agent must use Core API or
  repository-backed service boundaries and must never connect to PostgreSQL directly.
- Redis and BullMQ remain operational infrastructure only; they must not become a second business-data
  store.

## Decision drivers

- Make SQL shape, constraints, and transaction boundaries visible during review and incident response.
- Support PostgreSQL foreign keys, unique constraints, indexes, row locking, and predictable concurrency.
- Introduce durable persistence incrementally without a broad backend framework rewrite.
- Keep service logic independent from PostgreSQL-specific query details through repository interfaces.
- Make JSON import, migration testing, rollback, and backup/restore operationally inspectable.
- Support future inbox/outbox and idempotency records without application-only duplicate checks.
- Keep test databases isolated from development, staging, and production.
- Avoid generated-client or model-layer complexity that the current small JavaScript backend does not need.
- Preserve an exit path if the access layer is replaced later.

## Options considered

### Option A - Direct `pg`

Use the standard PostgreSQL client package (`pg`) for pooled connections and parameterized queries. Keep
SQL in repository modules and migration files, with a small explicit transaction helper that checks out
one client for `BEGIN`, repository work, `COMMIT`, or `ROLLBACK`.

This provides maximum SQL visibility and direct access to PostgreSQL constraints, locking, `INSERT ... ON
CONFLICT`, `SELECT ... FOR UPDATE`, CTEs, JSONB, and database diagnostics. It requires deliberate manual
mapping between rows and domain objects, parameter discipline, query organization, and a separate
SQL-first migration runner. Those costs are acceptable because the repository is small, the current
backend is already explicit JavaScript, and the next work benefits from learning the database boundary
directly.

### Option B - SQL query builder

Use a JavaScript/TypeScript query builder that emits PostgreSQL SQL and usually supplies transaction and
migration helpers. This can reduce repetitive query construction and may improve compile-time query
shape checks, depending on the selected library. SQL remains more visible than with an ORM, but the
builder's expression model, migration conventions, generated types, and CommonJS/ESM behavior become
additional project dependencies. Complex PostgreSQL features still require raw SQL escape hatches, and
the exact behavior must be verified before installation.

This remains a viable future alternative if repository implementation demonstrates meaningful repetitive
query construction or type-generation value. It is not selected as the initial access layer because the
current repository has no query-building code and the first migration work should keep database behavior
as transparent as possible.

### Option C - ORM

Use an ORM with schema models, generated clients, relation handling, and a migration workflow. An ORM can
provide strong application-facing types and convenient CRUD operations, but it introduces the largest
toolchain and schema-model surface for this repository. Generated client lifecycle, schema drift,
implicit relation loading, hidden query shape, N+1 behavior, raw SQL escape hatches, and ESM/runtime
compatibility would all need operational controls. PostgreSQL constraints and explicit transactions would
still require careful review; an ORM would not remove those responsibilities.

An ORM may be appropriate for a different product shape or a later bounded subsystem, but it is not
selected for the first persistence migration of this small raw Node backend.

## Comparison

The following is a qualitative fit assessment for this repository, not a benchmark or a claim about every
library in a category. `5` is the strongest fit for the stated criterion, `3` is workable with material
trade-offs, and `1` is a poor fit. The narrative and guardrails are part of the decision; the scores are a
compact review aid.

| Criterion | Direct `pg` | SQL query builder | ORM |
| --- | ---: | ---: | ---: |
| 1. Current JavaScript backend compatibility | 5 | 4 | 3 |
| 2. Frontend TypeScript decoupling | 5 | 4 | 3 |
| 3. SQL transparency | 5 | 4 | 2 |
| 4. Transaction control | 5 | 5 | 4 |
| 5. Migration clarity | 4 | 4 | 3 |
| 6. Repository-interface fit | 5 | 4 | 3 |
| 7. Test database isolation | 5 | 4 | 4 |
| 8. JSON import support | 5 | 4 | 4 |
| 9. Idempotency constraints | 5 | 5 | 4 |
| 10. Inbox/outbox support | 5 | 5 | 4 |
| 11. Concurrency safety | 5 | 5 | 4 |
| 12. Unique constraints | 5 | 5 | 4 |
| 13. Foreign-key support | 5 | 5 | 5 |
| 14. Operational debugging | 5 | 4 | 3 |
| 15. Performance predictability | 5 | 4 | 3 |
| 16. Dependency complexity | 5 | 4 | 2 |
| 17. Toolchain complexity | 4 | 4 | 2 |
| 18. Type safety | 3 | 4 | 5 |
| 19. Learning and maintenance burden | 4 | 4 | 3 |
| 20. Future staff/auth schema support | 5 | 5 | 4 |
| 21. Future message/conversation schema support | 5 | 5 | 4 |
| 22. Backup/restore compatibility | 5 | 5 | 5 |
| 23. CI migration testing | 5 | 4 | 3 |
| 24. Rollback strategy | 5 | 4 | 3 |
| 25. Low risk of hidden N+1 behavior | 5 | 4 | 2 |
| 26. Targeted raw SQL | 5 | 4 | 4 |
| 27. Fit with current repository size | 5 | 4 | 3 |
| 28. Incremental JSON migration | 5 | 4 | 4 |
| 29. Long-term maintainability | 4 | 4 | 3 |
| 30. Exit cost if replaced later | 5 | 4 | 2 |

Direct `pg` has a lower application-level type-safety score than an ORM and may require more manual
mapping. That trade-off is intentional: the project already has Zod at HTTP boundaries, and repository
interfaces plus explicit row mappers can keep database types from leaking to the frontend. SQL visibility,
transaction control, migration inspectability, and low toolchain complexity are higher priorities for the
first PostgreSQL implementation.

## Decision

Select **direct `pg` access behind repository interfaces**, with **SQL-first versioned migrations** and an
**explicit transaction helper/unit-of-work direction**.

The selected shape is:

```text
Core API route
  -> application/service layer
  -> repository interface
  -> PostgreSQL repository implementation using parameterized pg queries
  -> explicit transaction context when a use case spans repositories
```

This is an architectural direction, not an implementation. It does not install `pg`, add a connection
pool, create a migration, create a repository, or change the current JSON runtime. Exact package version,
connection configuration, migration runner, and hosting topology remain implementation-time decisions.

### Database access ownership

1. HTTP routes must not contain raw persistence logic or SQL.
2. Services own business validation, authorization decisions, use-case orchestration, and public/staff
   projection decisions.
3. Repository implementations own SQL, row mapping, database-specific constraints, and query shape.
4. Repository interfaces expose domain/use-case operations rather than generic unrestricted table access.
5. A service may use multiple repositories through an explicit transaction context or unit-of-work object.
6. Transaction-aware repository methods must use the same checked-out database client supplied by that
   context; they must not silently open a separate connection.
7. The frontend never accesses PostgreSQL directly.
8. The future Agent never imports database repositories or accesses PostgreSQL directly; it uses the
   authenticated Core API/tool boundary defined by ADR-002 and ADR-003.
9. The current raw Node HTTP server may remain during this incremental migration.

## Selected migration approach

Migrations will be **SQL-first, versioned, deterministic, and explicitly invoked**.

- Future files belong under `server/db/migrations/`. This target directory is not created by this ADR.
- Each migration is an ordered SQL file with a stable numeric/version prefix and descriptive name, for
  example `0001_core_schema.sql`; exact naming details are implementation-time conventions.
- A PostgreSQL metadata table such as `schema_migrations` will record applied versions and checksums or
  equivalent integrity metadata. The exact metadata shape is part of P2-T02.
- A dedicated migration command or controlled deployment step applies pending migrations in order. The
  application must not run migrations on every request or silently mutate production schema during normal
  startup.
- Migrations run in development, CI, and staging against isolated databases before production approval.
- A failed migration fails the migration command and blocks deployment. The application artifact must not
  be promoted as if the migration succeeded.
- Backward-compatible expand-and-contract changes are preferred when old and new application versions
  may overlap during deployment.
- Automatic down-migration is not assumed to be a production rollback. Recovery uses a tested backup or
  restore path, or a reviewed forward-fix migration; destructive changes require an explicit recovery
  plan.
- Migration status, database version, and release SHA must become observable to operators without
  exposing secrets or customer data.
- The exact migration runner package, package version, managed/self-hosted PostgreSQL choice, and
  deployment command are deferred until implementation-time verification. No current-version claim is
  made here.

The existing `server/db/schema.sql` is a source of schema intent for P2-T02, not an applied migration and
not a reason to modify it in P2-T01.

## Transaction model

Transactions are explicit at the application use-case boundary. A future transaction helper will check
out one `pg` client, issue `BEGIN`, execute all participating repository operations with that client,
then `COMMIT` or `ROLLBACK` in a `finally`-safe path. Repository methods must not use a pool-level query
inside an active transaction.

Future transaction boundaries include:

- Booking creation: idempotency reservation/conflict check, customer upsert or creation, booking row,
  booking-issue links, initial status history, and completed idempotency result.
- Booking status change: booking update and status-history event, with audit attribution where required.
- Booking messages: message persistence and any related audit/outbox record.
- Idempotency: unique key/fingerprint enforcement, reservation, booking association, and completion or
  reconciliation state.
- Inbox acceptance: inbound event deduplication, normalized message persistence, conversation linkage,
  and any durable enqueue/outbox intent required by the use case.
- Outbox creation: business state transition and outbox record in the same transaction; external channel
  delivery remains outside the database transaction and is reconciled through delivery state.
- Escalation tickets: ticket creation or transition, deduplication, and audit event together where the
  use case requires atomicity.
- Staff and audit updates: protected business change plus attribution/audit record where required.

Transactions must not remain open while waiting for model calls, HTTP requests, WhatsApp, Telegram,
Redis, or other external systems. Database constraints, unique indexes, row locks, and explicit retry or
reconciliation behavior must protect uncertain outcomes. Exact isolation levels, lock ordering,
deadlock-retry policy, pool limits, and statement timeouts remain open implementation decisions.

## Repository model

Future repository interfaces should be introduced under the Core API ownership boundary, with concrete
PostgreSQL implementations kept separate from services. The initial conceptual set is:

- `BookingRepository`: bookings, customer-safe lookup, status changes, assignments, and booking relations.
- `MessageRepository`: customer/staff messages and conversation-linked message reads.
- `SettingsRepository`: non-secret admin settings, pricing, coverage, and catalog configuration.
- `IdempotencyRepository`: key reservation, fingerprint conflict checks, completion, and reconciliation.
- `EscalationRepository`: ticket lifecycle, deduplication, answers, and delivery correlation.
- `StaffRepository`: staff users, roles, permissions, and identity status.
- `AuditRepository`: durable attribution and security-sensitive audit events.

These interfaces must not become generic CRUD wrappers that expose arbitrary SQL to routes. Services should
depend on the smallest interface needed by a use case. Transaction-aware methods should accept the
explicit context/unit-of-work supplied by the service. Repository interfaces and implementations are
planned under `server/repositories/` and related database modules; no directory or code is created here.

## Testing model

Once PostgreSQL is implemented, tests must use an isolated database boundary:

- CI and local integration runs use a unique temporary PostgreSQL database, schema, or equivalent
  hard-isolated namespace. The chosen mechanism must be proven not to point at production.
- A test harness applies the versioned migrations before database-backed tests run and verifies the
  resulting migration version.
- Environment guards must fail the test run when a production URL, production environment identity, or
  unapproved credential is detected.
- Transaction rollback may isolate tests that do not test commit behavior. Tests for migrations, unique
  constraints, locks, restart recovery, backup/restore, and transaction behavior must exercise real
  committed state and clean up the isolated database explicitly.
- Tests must cover schema constraints, foreign keys, unique booking references, idempotency conflicts,
  concurrent writes, deadlock/retry behavior where applicable, inbox/outbox uniqueness, and repository
  mapping.
- Migration tests must cover a fresh database, upgrade from the prior version, failed migration handling,
  and the release compatibility window for expand-and-contract changes.
- JSON import tests must run against disposable databases and fixture copies, never `server/storage` in a
  shared environment.
- Backup/restore tests must restore into a non-production target and verify row counts, references,
  constraints, application smoke paths, and migration version.
- The existing destructive `npm run test:server` behavior remains a documented safety risk until P2-T05
  introduces an isolated database/storage guard. This ADR does not change that script.

## JSON import implications

The JSON-to-PostgreSQL import is a controlled migration, not a live dual-write feature.

1. Read source files from a protected backup copy and produce a dry-run report before writing.
2. Validate each record against the target schema and report invalid rows without silently dropping them.
3. Preserve valid customer-visible booking references while assigning separate internal primary keys.
4. Detect duplicate booking references, duplicate customers according to an explicitly approved matching
   policy, duplicate messages/events, invalid foreign-key references, and conflicting idempotency records.
5. Reconcile source row counts, imported row counts, rejected rows, and relation counts.
6. Do not copy provider API keys or other secrets from `admin-settings.json` into ordinary business tables.
   Secret migration is a separate P3 concern.
7. Back up JSON sources and target database state before cutover, and retain the import report and recovery
   instructions.
8. Cut over reads and writes in a controlled deployment step. PostgreSQL becomes authoritative after
   cutover; JSON must not remain a parallel writable source.
9. Keep a defined rollback or recovery window. If application rollback is required after the database has
   advanced, use backward-compatible schema support, restore, or a reviewed forward fix rather than
   silently resuming JSON writes.
10. Verify tracking, staff views, booking references, status history, messages, settings behavior, and
    integrity constraints after cutover.

P2-T04 owns the import implementation. This ADR defines its safety boundary but does not create a script
or modify storage data.

## Idempotency implications

P1-T06's current JSON mechanism remains a compatibility bridge until PostgreSQL cutover. The future
database model must enforce idempotency with constraints, not only application checks:

- A booking creation idempotency key must be unique within its operation/scope.
- A request fingerprint conflict must be detected without exposing the fingerprint publicly.
- Reservation, booking persistence, booking association, and successful replay result must share an
  explicit transaction where the business use case requires it.
- A persisted booking must be recoverable from the idempotency record after an uncertain application
  outcome.
- Failed or abandoned reservations must have a defined retry/reconciliation policy and remain auditable.
- Database constraints must prevent duplicate side effects even when requests race across processes.

These rules complement ADR-010's future inbox/outbox idempotency model. They do not claim that current JSON
storage has these guarantees.

## Future messaging implications

ADR-004 keeps Redis/BullMQ operational and ADR-010 makes PostgreSQL authoritative for inbox/outbox data.
The selected direct SQL approach must therefore support:

- Inbound event and external-message uniqueness constraints.
- Outbox records created transactionally with the business event that requires delivery.
- Delivery-attempt and receipt state separate from booking/message business state.
- Safe worker claiming, lease/ownership state, and retry reconciliation.
- Escalation-ticket and admin-answer deduplication.
- Conversation ordering and channel identity foreign keys.

Queue jobs should contain durable record references, not the only copy of business data. The Agent and
channel adapters remain Core API clients and must not bypass repositories.

## Consequences

### Positive

- SQL, constraints, indexes, and query plans remain visible to reviewers and operators.
- Transaction boundaries are explicit and can be tested against PostgreSQL behavior directly.
- The migration path matches the existing raw Node backend without a framework rewrite.
- Repository interfaces can isolate services from database details and support focused tests.
- JSON import, idempotency, inbox/outbox, staff, and audit records can share one authoritative relational
  integrity model.
- Raw PostgreSQL features remain available when a repository genuinely needs them.
- Replacing the repository implementation later does not require changing the frontend or Core API
  contract.

### Negative

- Developers must write and review SQL, row mappers, constraints, and query tests.
- Application-facing types are not generated automatically by the access layer.
- Migration runner, transaction helper, pool configuration, and repository conventions need deliberate
  implementation.
- More boilerplate may be required than with an ORM for simple CRUD.
- SQL portability is intentionally limited in favor of PostgreSQL correctness.

### Risks

- Manual SQL or mapping errors could bypass intended constraints or leak internal fields.
- Poor query organization could produce duplicated SQL or inconsistent transaction use.
- A homegrown migration runner could be incomplete or unsafe if not reviewed.
- Connection-pool misuse could exhaust PostgreSQL or break transaction isolation.
- Direct SQL expertise may be uneven across contributors.
- Future schema complexity may make a query builder or ORM attractive later.

## Rejected alternatives

- **SQL query builder as the initial access layer:** viable, but not selected because the current code has
  no query-builder surface and the first migration benefits from maximum SQL and transaction visibility.
- **ORM as the initial access layer:** rejected for now because generated clients, model schema, hidden
  query behavior, raw SQL escape hatches, and toolchain complexity are disproportionate to this small
  backend.
- **Continue JSON persistence:** rejected by ADR-001 and inconsistent with relational constraints,
  backups, transactions, and multi-process safety.
- **SQLite or a document database:** rejected as the Phase 2 production authority; they do not match the
  selected PostgreSQL requirement and future relational integrity needs.
- **Database access from routes or frontend/Agent:** rejected because it collapses ownership boundaries,
  makes authorization and projections harder to enforce, and bypasses Core API authority.
- **Automatic application-startup migrations:** rejected because deployment must control schema mutation,
  observe migration status, and stop safely on failure.

## Implementation guardrails

1. Use parameterized values for all dynamic data; never interpolate customer input into SQL.
2. Keep SQL in repository or migration modules, not HTTP route handlers.
3. Do not expose database rows directly as public or staff API responses; use explicit projections.
4. Do not use `pool.query` for a statement that belongs to an active multi-repository transaction.
5. Require a transaction context for use cases that write related records.
6. Add database constraints for references, idempotency, foreign keys, status relationships, and audit
   attribution where appropriate; do not rely only on application checks.
7. Review query plans and indexes for staff lists, tracking, inbox/outbox dispatch, and idempotency lookup.
8. Keep migrations deterministic, reviewed, observable, and separate from ordinary application startup.
9. Make test configuration fail closed against production and use disposable PostgreSQL state.
10. Keep JSON import one-time and controlled; never introduce long-term JSON/PostgreSQL dual-write
    authority.
11. Keep database credentials in environment/platform secret management and out of JSON/application tables.
12. Do not add a query builder or ORM later as an incidental dependency. A material change to the selected
    access model requires a superseding ADR.

## Open follow-up decisions

- Exact `pg` package version and supported Node runtime at implementation time.
- Exact SQL migration runner implementation or package, including checksum and lock behavior.
- Final migration file naming and `schema_migrations` metadata shape.
- PostgreSQL hosting topology, provider, region, and environment configuration.
- Connection pool size, timeouts, SSL, retry policy, and credential rotation.
- Default transaction isolation, lock ordering, deadlock handling, and statement timeouts.
- Final schema, indexes, retention, partitioning, and JSONB usage.
- Exact repository method signatures and transaction-context type.
- Type-generation or validation strategy between SQL rows and JavaScript/TypeScript boundaries.
- JSON duplicate matching policy and import approval evidence.
- Temporary PostgreSQL test harness topology and CI service provisioning.
- Backup provider, retention, RPO, RTO, and restore-test cadence.
- Secret migration and admin-settings storage policy.
- Whether LangGraph checkpoints use the same database or a separate schema/database.

## Related ADRs

- [ADR-001](ADR-001-postgresql-durable-persistence.md) selects PostgreSQL as durable production persistence.
- [ADR-002](ADR-002-core-api-source-of-truth.md) keeps the Core API authoritative for business data.
- [ADR-004](ADR-004-redis-bullmq-asynchronous-processing.md) keeps Redis/BullMQ operational and non-authoritative.
- [ADR-009](ADR-009-staff-auth-service-identities.md) requires future staff and service-identity integrity.
- [ADR-010](ADR-010-inbox-outbox-idempotency.md) requires database-enforced inbox/outbox idempotency.

## Related Phase 2 tasks

- **P2-T02 - Core schema migrations:** create the baseline SQL migrations, constraints, and migration
  status mechanism.
- **P2-T03 - Repository interfaces:** implement the interfaces and direct-`pg` repository boundary.
- **P2-T04 - JSON import script:** implement dry-run validation, import, reconciliation, and cutover support.
- **P2-T05 - Test database safety:** implement isolated PostgreSQL test setup and destructive-test guards.
- Future P3 staff/auth tasks will use the repository and transaction boundaries for users, roles, and audit.
- Future P4 messaging tasks will use the same database boundary for inbox, outbox, idempotency, and
  escalation records.

## Evidence

- `package.json` declares `"type": "module"`, a raw Node server entry point, and no PostgreSQL, query
  builder, ORM, or migration dependency.
- `server/app.js` owns HTTP routing and calls service modules directly; it is not a persistence abstraction.
- `server/services/bookingStore.js` performs full-file JSON read/modify/write operations for bookings,
  status history, messages, and assignments.
- `server/services/adminSettingsStore.js` performs synchronous JSON reads/writes for settings, pricing,
  coverage, custom devices, and provider-key fields.
- `server/services/bookingIdempotencyStore.js` uses a separate ignored JSON file and same-process locks;
  booking and idempotency writes are not one transaction.
- `server/db/schema.sql` is a relational sketch that is not applied by `server/index.js` or `server/app.js`.
- `server/tests/idempotency.test.js` injects temporary JSON paths with `mkdtemp`; `server/tests/api.test.js`
  deletes the fixed booking file and is explicitly documented as destructive.
- The delivery migration plan requires versioned migrations, explicit deployment execution, temporary
  database tests, dry-run JSON import, backup, duplicate handling, cutover, and recovery instructions.
- ADR-001, ADR-004, ADR-009, and ADR-010 establish PostgreSQL authority, queue non-authority, staff/auth
  integrity, and database-enforced inbox/outbox idempotency as future requirements.
