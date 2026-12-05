# PostgreSQL Test Database Safety

P2-T05 implements an isolated PostgreSQL test harness. The harness is active for migration,
repository, import, concurrency, restart, and backup/restore tests. PostgreSQL runtime cutover remains
pending; normal application startup continues to use the JSON stores.

## Required target

Database tests accept only an explicit `TEST_DATABASE_URL`. They never fall back to `DATABASE_URL` or
`IMPORT_DATABASE_URL`. The URL must use PostgreSQL, include a database name with a clear test marker such
as `test`, `testing`, `ci`, `tmp`, or `temporary`, and pass the production-like environment and host
guards. Test errors redact credentials and complete connection URLs.

Example for a local disposable database:

```bash
TEST_DATABASE_URL='postgresql://user@127.0.0.1:5432/ifixnow_test' \
DATABASE_SSL=disable \
npm run test:db:integration
```

`REQUIRE_POSTGRES_TESTS=true` turns a missing or unavailable test database from an intentional skip into a
failure. CI and staging-like validation should set it. Do not commit connection values to the repository.

## Commands

The focused safety checks do not require PostgreSQL:

```bash
npm run test:db:safety
npm run test:api:postgres
```

With an explicit safe `TEST_DATABASE_URL`, run the integration groups:

```bash
npm run test:db:migrations
npm run test:db:repositories
npm run test:db:import
npm run test:db:integration
npm run test:db:backup-restore
```

`npm run test:server` is safe to run against the repository's runtime JSON files. The API suite redirects
booking, idempotency, and admin-settings writes to fictional temporary files under the operating-system
temporary directory and restores the normal paths afterward. Test-only storage setters reject paths under
`server/storage/` and reject relative paths.

## Database isolation

Each PostgreSQL integration run creates a schema named `ifixnow_test_<32 hexadecimal characters>` inside
the explicitly configured test database. The helper verifies the current database and user, confirms the
schema owner, sets `search_path` on every checked-out client, applies the immutable migrations, and drops
only that generated schema during cleanup. It cleans up on successful and failed setup paths. Public,
system, arbitrary, and non-generated schemas are rejected by the destructive-operation guard.

The database itself is never dropped by the test harness. An existing database target is acceptable only
when its name and configured environment pass the fail-closed test checks; the per-run schema is the
destructive boundary. Concurrent test processes receive distinct schema names.

## Destructive operations and runtime data

Static guards reject `DROP DATABASE`, public/system schemas, unscoped `DROP`, `TRUNCATE`, and `DELETE`
statements in test helpers. Migration tests use a generated schema and transaction rollback for failure
cases. A database job references records in that schema; it never uses runtime JSON as a test fixture.

The full server suite protects these runtime files:

- `server/storage/bookings.json`
- `server/storage/admin-settings.json`
- optional `server/storage/booking-idempotency.json`

The suite snapshots their existence, bytes, and SHA-256 checksums and fails if any protected file changes.
Temporary JSON fixtures contain only fictional, bounded data and are removed after the suite.

## Coverage

- `db-migrations.test.js`: ordered migration application, idempotent reruns, constraints, and rollback.
- `db-repositories.test.js`: repository behavior, transactions, JSONB mapping, and persistence integration.
- `db-json-import.test.js`: source checksums, dry-run/apply guards, import reconciliation, and reruns.
- `db-postgres-safety.test.js`: schema isolation, concurrent writes, database idempotency, failure
  isolation, and pool restart persistence for bookings, messages, settings, and idempotency records.
- `db-backup-restore.test.js`: plain SQL backup and restore into a different generated schema, followed
  by count reconciliation.
- `api-postgres.test.js`: explicit static boundary proving runtime selection is composition-root owned and
  cannot be implied by database environment variables.
- `api-postgres-runtime.test.js`: isolated PostgreSQL API composition covering readiness, booking/tracking,
  staff views, status history, messages, settings, idempotency, concurrency, and restart persistence.
- `db-runtime-cutover.test.js`: fictional import-to-runtime rehearsal, rerun reconciliation, and isolated
  PostgreSQL backup/restore verification.

When local `pg_dump` and `psql` are unavailable, backup/restore integration is skipped unless strict
PostgreSQL testing is enabled. The restore test never writes a dump into the repository and passes
credentials through `PGPASSWORD` without logging them.

## Migration recovery runbook

1. Stop the failed test command and retain its redacted error output and test-run identifier.
2. Confirm the target database name, environment, host allow/deny configuration, and generated schema
   from the test output or database inspection. Do not broaden the target or drop the database.
3. Check `schema_migrations` and the migration checksum against the immutable files under
   `server/db/migrations/`. A failed migration is rolled back and must not have a success record.
4. If an applied migration file differs, restore the exact committed file and investigate; never edit an
   applied migration in place. Use a new forward migration for a real schema correction.
5. Remove only the generated schema with the guarded helper after capturing the evidence required for
   diagnosis. If cleanup fails, quarantine the schema and investigate with an owner-qualified command.
6. Rerun against a newly generated schema. For a restore failure, retain the external temporary backup
   only as long as the incident or recovery drill requires, then remove it securely according to the
   environment policy.

Production migration recovery, backup retention, RPO/RTO, and runtime cutover remain separate operator
decisions. This document does not authorize production database operations.
