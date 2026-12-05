# PostgreSQL database foundation

The implemented PostgreSQL schema is maintained by the immutable SQL migrations in
`server/db/migrations/`. Direct-`pg` repository implementations, an explicit transaction helper, guarded
JSON import, and the runtime composition boundary are now present. The Core API selects its persistence
driver explicitly with `PERSISTENCE_DRIVER`; PostgreSQL mode is the durable runtime path, while JSON mode
is retained only for explicit development, test, or rollback compatibility. See
[`JSON_IMPORT.md`](JSON_IMPORT.md) for the import contract and [`RUNTIME_CUTOVER.md`](RUNTIME_CUTOVER.md)
for startup, verification, and rollback rules.

## Configuration

Migration commands require `DATABASE_URL`. The value must be a PostgreSQL connection URL. In
production-like environments, `DATABASE_SSL` must be set explicitly to `require` or `verify-full`;
`disable` is local-development-only.
The URL and credentials are never printed by the runner.

Migration tests require a separate `TEST_DATABASE_URL`. It must not fall back to `DATABASE_URL`, and its
database name must clearly include a testing marker such as `test`, `testing`, `ci`, `tmp`, or `temporary`.
The centralized test-safety helper also rejects production-like environments, configured production or
staging hosts, unsafe SSL settings, and non-generated destructive targets. Each run uses a unique generated
schema, verifies the database and schema owner, sets `search_path` on every client, and removes only that
schema after a run. Set `REQUIRE_POSTGRES_TESTS=true` when an unavailable test database must fail rather
than skip.

Optional `DATABASE_POOL_MAX` is limited to 1 through 20 and defaults to 5. No production hosting or
credential provisioning is created here. Provider values are injected through the runtime environment and
are never stored in admin settings; see [`../security/SECRETS.md`](../security/SECRETS.md).

## Commands

```bash
npm run db:migrate
npm run db:migrate:status
npm run test:db:safety
npm run test:db:migrations
npm run test:db:repositories
npm run test:db:import
npm run test:db:integration
npm run test:db:backup-restore
node --test server/tests/db-messaging.test.js
```

`db:migrate` applies pending migrations in lexical version order. `db:migrate:status` reports applied and
pending files. Both commands fail when the required database configuration is missing. Normal application
startup does not run migrations. The complete isolation, destructive-operation, runtime-storage, and
backup/restore rules are documented in [`TEST_DATABASE.md`](TEST_DATABASE.md). The full
`npm run test:server` suite redirects its JSON writes to temporary fixture files and protects the
repository's active storage checksums.

## Migration rules

- Use four-digit ordered names such as `0005_service_identities.sql`.
- Keep each migration reviewable, deterministic, and safe to run once.
- Applied migration files are immutable. The runner stores a SHA-256 checksum and refuses a changed name
  or checksum for an applied version.
- Every migration runs inside an explicit PostgreSQL transaction and is recorded only after a successful
  commit.
- A PostgreSQL advisory lock prevents concurrent migration processes from applying the same history.
- Failures roll back the current migration, exit non-zero, and do not create a success record.
- Do not add reset, drop-database, or automatic production rollback commands.
- Do not put credentials, API keys, customer data, or plaintext provider secrets in SQL or seed files.

Repository writes use explicit transaction contexts when a use case spans multiple persistence domains.
`withTransaction(pool, callback)` checks out one client, runs `BEGIN`/`COMMIT` or `ROLLBACK`, and releases
the client. PostgreSQL runtime startup verifies connectivity and migration checksums/status but does not
apply migrations automatically. Migration commands and runtime startup use the same immutable migration
history without silently selecting another persistence driver.

The migration metadata table is `schema_migrations` with `version`, `name`, `checksum`, `applied_at`, and
`execution_time_ms`. `server/db/schema.sql` is retained only as a pointer for older references; the
versioned migration directory is authoritative for implemented schema state.

## Current scope

The initial schema includes customers, bookings, booking status history, booking idempotency records,
messages, staff/role foundations, PostgreSQL-backed staff password/session fields, deterministic initial
role records, non-secret admin settings, and scoped service identities/credentials. Migration 0006 adds
the messaging persistence foundation: channel identities, conversations, inbound events, outbox messages,
and additive channel-neutral fields/constraints on the existing messages table. Money uses fixed-
precision PostgreSQL `NUMERIC(12,2)` with a separate currency code. Internal UUIDs remain separate from
customer-visible booking references. The runtime composition covers booking, tracking, staff views,
status/history, website Repair Chat, admin settings, booking idempotency, staff authentication, sessions,
RBAC, and service-identity lifecycle/authentication in PostgreSQL mode. Redis/BullMQ queue infrastructure
now exists as a separate operational foundation under `server/queues/`. The P4-T02 schema and repositories
are implemented, but connectors, queue producers/consumers, outbox dispatch, Agent runtime integration,
and production hosting remain outside this task. Environment-based provider secret
injection and plaintext settings prevention are implemented, while production value transfer and external
rotation remain operator work. JSON import tooling is an explicit one-time operation and is not selected by
normal application startup.
Production data cutover has not been executed from this repository.

The P4-T02 messaging schema is additive and versioned; do not edit an applied migration or treat
`server/db/schema.sql` as its source of truth. PostgreSQL is the only persistence driver for the new
channel-neutral repositories. JSON mode keeps the existing website Repair Chat bridge but fails closed for
channel identities, conversations, channel-neutral message operations, inbound events, and outbox work.
Future queueing must persist business records before enqueueing, and future dispatch must persist outbound
content before attempting a connector call.

Migration 0014 adds the P6-T03 `booking_drafts` persistence foundation. It stores one bounded,
conversation-owned, versioned in-progress booking state per active conversation, with PostgreSQL-enforced
creation idempotency, optimistic updates, restart/delayed-return resume, and deterministic inactivity
expiry. The draft record is separate from the LangGraph checkpoint and is not yet wired into production
booking routing; later Phase 6 tasks own correction, lifecycle controls, intent switching, language, and
activation.
