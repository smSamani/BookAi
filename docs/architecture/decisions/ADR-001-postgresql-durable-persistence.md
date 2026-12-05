# ADR-001: PostgreSQL as Durable Production Persistence

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-01, R-02, R-15, R-18, R-23, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [OKF booking store](../../../okf/architecture/components/booking-store.md)
  - [OKF backend API server](../../../okf/architecture/components/backend-api-server.md)
  - [OKF booking data model](../../../okf/interfaces/schemas/booking-data-model.md)
  - [OKF testing workflow](../../../okf/workflows/testing.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow currently persists runtime state to JSON files under `server/storage/`. Bookings are stored by
`server/services/bookingStore.js` in `server/storage/bookings.json`; admin settings, pricing overrides,
coverage settings, custom devices, and admin-entered AI provider keys are stored by
`server/services/adminSettingsStore.js` in `server/storage/admin-settings.json`.

The P0-T01 audit confirmed that booking writes read and rewrite the full JSON array, with no database
transaction support, no reliable concurrent-write protection, and no migration lifecycle. The backend
test suite deletes `server/storage/bookings.json` before and after `npm run test:server`, which is unsafe
against any environment holding real booking data. The audit also confirmed that `server/db/schema.sql`
exists, but the running backend does not use it as the source of truth.

The Master Plan requires durable production persistence before agent work because the future Agent,
staff UI, and customer UI must all agree on booking references, booking status, catalog data, and
customer-safe booking records. JSON files can support prototype and local compatibility, but they are not
an acceptable production persistence mechanism for transactional application data.

## Decision drivers

- Production bookings and customer references need durable, recoverable storage.
- Booking creation, status updates, messages, assignments, and future outbox records need transactional
  integrity.
- Concurrent writes must not silently lose data.
- Schema changes need a versioned migration lifecycle.
- Tests must not be able to delete production data by accident.
- Secrets and provider credentials must not be stored in ordinary plaintext application files.
- Future LangGraph checkpoints must not be confused with authoritative business records.
- The current `server/db/schema.sql` is useful evidence of intended relational modeling, but it is not
  the runtime source of truth.

## Decision

PostgreSQL will become the durable production source of truth for transactional iFixNow application data.
Current JSON storage is temporary prototype persistence and must not remain the production persistence
mechanism.

This ADR does not implement PostgreSQL, add dependencies, create migrations, or select a database-access
technology.

## Detailed rules

1. PostgreSQL is the intended production persistence layer for transactional application data.
2. JSON files may remain temporarily for prototype/local compatibility only until migration.
3. New production-grade persistent features must not add additional JSON-file stores.
4. All schema changes must use versioned migrations.
5. Related writes must use explicit transactions.
6. Data integrity must be protected with database constraints where appropriate.
7. Customer-visible references and internal primary keys remain separate concepts.
8. Timestamps must be stored consistently in UTC with timezone-aware database types.
9. Production secrets must not be stored in ordinary application tables or plaintext files.
10. Test execution must use isolated test persistence and must never target production data.
11. Migration from JSON must include validation, dry-run capability, backup, duplicate handling, cutover,
    and rollback or recovery instructions.
12. Backup and restore must be tested before production cutover.
13. PostgreSQL will be authoritative after cutover; JSON must not remain a parallel writable source.
14. LangGraph checkpoints may later use PostgreSQL, but checkpoints must remain separate from
    authoritative business records.
15. Database-access technology is not selected by this ADR.

## Alternatives considered

### Continue using JSON files

Rejected for production. JSON files are already implemented and simple for prototypes, but the current
read/modify/write approach has no transaction boundary, no constraints, no concurrency control, no
migration lifecycle, and destructive test behavior tied to a fixed storage file.

### Use SQLite

Rejected as the production target. SQLite would improve local relational modeling and transactions over
JSON, but it is a weaker fit for the expected multi-process API, worker, queue, and migration direction.
It may still be useful for isolated local experiments if explicitly scoped outside production.

### Use PostgreSQL

Selected. PostgreSQL supports relational integrity, transactional writes, constraints, indexes,
timezone-aware timestamps, JSONB where appropriate, migrations, backup/restore tooling, and future
co-location of carefully separated Agent checkpoint data.

### Use a managed document database

Rejected for this decision. A document database could persist flexible records, but the current domain
has strong relational boundaries: customers, bookings, booking issues, status events, service areas,
catalog entries, and future outbox records. PostgreSQL better matches the integrity requirements.

### Introduce an ORM immediately as part of this decision

Rejected as premature. An ORM, query builder, or direct `pg` access may be selected later, but this ADR
only chooses the production persistence layer and rules.

## Consequences

### Positive consequences

- Booking data can be protected with transactions and constraints.
- Future staff, customer, and Agent workflows can share one durable data source.
- Migration and rollback become explicit implementation work.
- Backup and restore can be verified before production cutover.
- Business persistence can remain separate from Agent checkpoint persistence.

### Negative consequences

- Local development and deployment become more complex.
- Migration work is required before production cutover.
- Tests need isolated database configuration and safety checks.
- The team must choose and maintain a migration and data-access approach.

### Risks

- JSON-to-PostgreSQL migration may reveal invalid, duplicate, or incomplete prototype records.
- Cutover could create drift if JSON remains writable in parallel.
- A poorly scoped Agent checkpoint design could mix conversational state with authoritative records.
- Secrets could remain in JSON if the admin-settings migration is incomplete.

### Mitigations

- Require dry-run import, validation, backup, duplicate handling, cutover, and recovery instructions.
- Disable parallel writable JSON persistence after PostgreSQL cutover.
- Keep checkpoints and authoritative business tables separate.
- Require isolated test persistence before running destructive integration tests.
- Treat secrets storage as a security design task, not an ordinary table migration.

## Implementation implications

Future implementation must introduce versioned migrations, repository or persistence interfaces, JSON
import tooling, isolated test persistence, and backup/restore procedures before production cutover.
Existing `server/db/schema.sql` may inform the work, but it must not be treated as an already-applied
runtime schema.

## Validation and enforcement

- Code review must reject new production JSON-file stores.
- Migration changes must include versioned migration files and documented rollback or recovery steps.
- Tests must prove they cannot target production persistence.
- Backup and restore must be tested before production cutover.
- OKF must continue to describe current implementation separately from accepted direction until the code
  is migrated.

## Deferred decisions

- Direct `pg` versus a query builder versus an ORM.
- Migration tool and migration directory layout.
- Exact production schema and indexes.
- Exact secret-management mechanism for provider keys.
- Backup provider, retention, and restore runbook.
- Test database provisioning strategy.
- Whether LangGraph checkpoints use PostgreSQL or another checkpoint store.

## Follow-up tasks

- P2-T01 -- Select DB access approach.
- P2-T02 -- Core schema migrations.
- P2-T03 -- Repository interfaces.
- P2-T04 -- JSON import script.
- P2-T05 -- Test database safety.

## Evidence

- `server/services/bookingStore.js` reads and rewrites `server/storage/bookings.json` for booking create,
  lookup, listing, status update, assignment, and messages.
- `server/services/adminSettingsStore.js` reads and writes `server/storage/admin-settings.json`,
  including admin-entered AI provider keys when present.
- `server/tests/api.test.js` deletes `server/storage/bookings.json` before and after the backend test
  suite.
- `server/db/schema.sql` defines relational tables and constraints, but no runtime code imports or
  executes it.
- The P0-T01 audit records JSON persistence, destructive test behavior, missing migrations, and the
  unused schema as current implementation facts.
