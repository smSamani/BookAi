# PostgreSQL runtime cutover runbook

This runbook describes the P2-T06 runtime boundary and the operator sequence for a future production
cutover. It does not authorize a production import or provide production credentials. The verification in
this repository uses isolated PostgreSQL schemas and fictional fixtures only.

## Runtime modes

The backend selects persistence at the composition root with `PERSISTENCE_DRIVER`:

- `postgres` selects the PostgreSQL repository bundle and requires a valid `DATABASE_URL` outside the
  isolated test path.
- `json` selects the existing JSON compatibility adapters. It is explicit development/test/rollback
  compatibility, not a production persistence mode.
- In development, an omitted driver defaults to `json` for local compatibility. The presence of
  `DATABASE_URL` alone never selects PostgreSQL.
- In production-like environments (`production`, `staging`, `preview`, and equivalent configured values),
  the driver must be explicitly `postgres`; JSON mode is rejected.
- Tests use an explicit safe `TEST_DATABASE_URL` and a generated schema. They never use `DATABASE_URL` as a
  fallback and never target the active JSON storage.

There is no dual write and no JSON fallback after a PostgreSQL error. A PostgreSQL outage produces a
controlled persistence error or an unhealthy readiness response.

## Startup sequence

1. Load process configuration without logging URLs, passwords, API keys, tokens, or customer data. Provider
   secrets are injected from the environment/platform and are not read from JSON or admin settings.
2. Resolve `PERSISTENCE_DRIVER` and reject invalid or unsafe environment combinations.
3. Create the PostgreSQL pool when `postgres` is selected.
4. Verify a database connection with a harmless query.
5. Verify the complete migration history, including migration names and SHA-256 checksums. Readiness must
   fail when `schema_migrations` is missing, a migration is pending, or a checksum/name does not match.
6. Construct the repository bundle and service adapters.
7. Start the HTTP server only after the readiness gate succeeds.

PostgreSQL mode now also constructs the scoped service-identity repository and authentication service from
the same verified migration history. JSON mode remains deliberately unable to authenticate service
principals. Service credentials must be provisioned separately with the controlled service-identity CLI;
startup never creates an identity or token and never logs credential material.

Normal startup never runs migrations. Run `npm run db:migrate` as a separately reviewed deployment step,
then repeat the readiness check before allowing traffic. The liveness endpoint only indicates that the
process can answer; the readiness endpoint represents the persistence gate.

## Import and cutover sequence

The following sequence is required for a real-data cutover and must be executed in a controlled environment:

1. Freeze writes to the JSON source or otherwise establish a documented write boundary.
2. Record source file checksums and create a backup outside the repository.
3. Run `npm run db:import-json:dry-run` against the frozen source and review validation, duplicate, and
   conflict findings.
4. Apply migrations with the deployment-controlled migration command. Do not rely on application startup
   to create schema state.
5. Run the guarded import apply operation against an explicitly approved PostgreSQL target.
6. Reconcile counts and representative records for customers, bookings, status history, messages, settings,
   and idempotency records.
7. Verify a PostgreSQL backup and a restore into an isolated target before accepting the cutover.
8. Start the API with `PERSISTENCE_DRIVER=postgres` and the approved database configuration.
9. Verify liveness, readiness, public tracking, staff views, status/history, Repair Chat, settings, booking
   creation, idempotent replay, and controlled outage behavior. In PostgreSQL mode, create only a fictional
   test staff account through the explicit bootstrap path and verify staff views with its session cookie;
   staff routes do not accept the former shared token or anonymous access. If a future internal Agent route
   is enabled, provision its dedicated service identity and credential separately, verify its scopes and
   rotation/revocation behavior, and inject the plaintext token only through the approved environment/platform
   path described in [`../security/SECRETS.md`](../security/SECRETS.md).
10. Keep the JSON source read-only and archived after cutover. PostgreSQL is the only writable authority.

The import tool is one-time and operator-controlled. It must not be run against a production target from a
developer workstation, and this task did not run it against real data.

## Verification checklist

The isolated verification suites cover:

- API composition in PostgreSQL mode for booking creation, tracking, staff views, status/history, messages,
  settings, idempotency, staff login, session validation, RBAC, and service identity authentication.
- Concurrent distinct bookings and concurrent same-key replay/conflict behavior.
- Transaction rollback when booking creation or idempotency completion fails.
- Pool-backed runtime restart with data and idempotent replay preserved.
- Import-to-runtime rehearsal from fictional JSON fixtures, including a rerun with no duplicate rows.
- PostgreSQL backup/restore reconciliation when `pg_dump` and `psql` are available.
- Byte and SHA-256 protection of repository JSON storage during all test execution.

Run the focused PostgreSQL verification with an explicit safe test URL:

```bash
TEST_DATABASE_URL="postgresql://.../ifixnow_test" DATABASE_SSL=disable npm run test:api:postgres-runtime
TEST_DATABASE_URL="postgresql://.../ifixnow_test" DATABASE_SSL=disable npm run test:db:cutover
```

Use `REQUIRE_POSTGRES_TESTS=true` in CI or a release gate when a missing safe PostgreSQL target must fail
instead of skip. Do not use `npm run test:server` with a live storage directory; the repository's current
test harness redirects JSON writes and verifies checksums, but the test-safety rules still apply.

## Health contract

- `GET /api/health/live` is process liveness and does not require PostgreSQL.
- `GET /api/health` preserves the legacy health shape and returns `503` when runtime readiness is false.
- `GET /api/health/ready` (also `/api/health/readiness` and `/api/ready`) checks connectivity and migration
  readiness and returns `503` when the runtime cannot safely serve requests.
- Health responses expose only the driver and sanitized status. Connection strings, SQL diagnostics,
  credentials, and customer data stay private.

HTTP transport is enforced by the Core API boundary before these health routes execute. Health and
readiness retain security headers, host/proxy validation, and production HTTPS policy, while they are
excluded from disruptive category rate limits so infrastructure can continue to observe readiness.

## Graceful shutdown and outage behavior

On `SIGTERM` or `SIGINT`, stop accepting new HTTP connections, wait for the server close callback, close the
owned PostgreSQL pool, and exit with a failure code if the bounded shutdown timer expires. A pool is owned
by the runtime only when the runtime created it.

If PostgreSQL becomes unavailable after startup:

- readiness becomes unhealthy on the next check;
- persistence operations return sanitized `503` errors where the request cannot be completed;
- the API does not switch to JSON, write a second copy, or claim booking success;
- operators repair connectivity and verify readiness before restoring traffic.

## Rollback decision tree

1. **Before any PostgreSQL write:** stop the rollout, keep the source frozen, correct configuration or
   migrations, and restart only after readiness passes.
2. **After PostgreSQL writes but before customer traffic:** prefer forward recovery in PostgreSQL. Reconcile
   the import report, restore from the verified backup only when the incident owner approves it, and rerun
   readiness and smoke checks. Do not silently switch to a stale writable JSON copy.
3. **After customer traffic or booking writes:** keep PostgreSQL as the authority, stop or drain traffic if
   integrity is uncertain, preserve logs and database evidence, and use the incident/restore procedure.
   A temporary JSON read-only compatibility mode may support local inspection, but it must not receive
   production writes.
4. **If PostgreSQL is unavailable:** keep the API out of ready state or return controlled persistence
   failures. Restore the database or use an explicitly approved recovery target; never enable JSON fallback
   by merely leaving `DATABASE_URL` present.

Rollback is a recovery decision, not an automatic runtime behavior. The production owner, backup retention,
restore point, traffic drain, and customer communication policy remain deployment decisions outside this
repository change.

## Current verification boundary

P2-T06 implements the runtime composition, P3-T01 adds PostgreSQL staff authentication/RBAC verification,
and P3-T02 adds PostgreSQL service identity lifecycle/authentication verification; the cutover path is tested against isolated local PostgreSQL
schemas, fictional import fixtures, and non-production backup/restore targets. No production database was
contacted, no real customer data was imported, and no production cutover is claimed complete.
