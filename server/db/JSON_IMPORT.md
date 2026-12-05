# JSON to PostgreSQL import

P2-T04 provides a one-time, reviewable import path from the prototype JSON stores to the PostgreSQL
repositories. It does not select the runtime repository, change `server/app.js`, or cut over any live
traffic. The JSON stores remain the active runtime source until a later migration and cutover task.

## Commands

Dry-run is the default and performs no database connection, backup write, or source write:

```bash
npm run db:import-json:dry-run
```

The default dry-run reads `server/storage`. A safer review of another source directory is explicit:

```bash
node scripts/db/import-json.js --dry-run --source-dir /path/to/json-source --report /tmp/ifixnow-import.report.json
```

Apply mode requires all of the following:

- `--apply`
- an explicit `--source-dir`
- `IMPORT_DATABASE_URL` (the command never falls back to `DATABASE_URL`)
- an empty, explicit `--backup-dir`
- `--confirm-backup`
- `--confirm-production-import` when the database name is not clearly a test database

```bash
IMPORT_DATABASE_URL='postgresql://.../ifixnow_test' \
npm run db:import-json -- \
  --source-dir /path/to/json-source \
  --backup-dir /tmp/ifixnow-json-backup-001 \
  --confirm-backup
```

Credentials and complete connection URLs are never printed. The shell history and process environment
remain the operator's responsibility.

## Source contract and backup

The source directory is read-only. `bookings.json` is required. `booking-idempotency.json` and
`admin-settings.json` are optional and missing optional files are reported as warnings. Only these fixed
filenames are read; no path supplied by JSON can select a file.

Before apply, every existing source file is copied to the explicit backup destination. The destination
must be outside the source directory and empty. A manifest records file sizes and SHA-256 checksums, and
the copied bytes are verified before PostgreSQL is contacted. The import has no reset, drop, delete, or
source-rewrite operation.

## Validation and reports

All records are parsed and validated before apply. Findings use the categories `valid`, `warning`,
`skipped`, `duplicate`, `conflict`, `invalid`, and `blocked`. Conflicts, invalid records, unsafe settings,
unresolved completed idempotency records, and source-shape errors block apply. Exact duplicate records
are retained once and reported.

Every run writes a machine-readable report. If `--report` is omitted, the CLI uses a temporary operating
system directory. Reports include a batch id, mode, timestamps, source file sizes/checksums, safe counts,
finding codes, planned/actual/existing counts, backup metadata, and reconciliation results. They do not
include customer names, phones, emails, message bodies, full idempotency keys, secrets, or full database
URLs. Report paths must be outside the source directory.

## Booking and customer policy

Valid customer-visible booking references and valid internal UUIDs are preserved. A supplied malformed
UUID, reference, status, timestamp, device snapshot, issue snapshot, service method, or estimate blocks
that record; the importer does not invent business values. Missing legacy status history creates exactly
one `import` entry at `createdAt` and is reported. Existing status history is ordered by source order,
validated, and exact duplicate entries are removed.

Customer records are not merged by name. A normalized email-plus-phone match is reported as a potential
duplicate, but source bookings remain separate unless a later, explicit identity policy says otherwise.
Existing bookings are matched by customer-visible reference first and internal id second. An identical
target record is reported as existing; a materially different target record is a conflict and is never
overwritten.

## Messages and idempotency

Embedded JSON Repair Chat messages are imported as `website` messages. Their valid UUIDs are preserved and
`json-import-message:<uuid>` is the deterministic deduplication key. WhatsApp and Telegram semantics are
not inferred from these records. Malformed message records are reported and do not become fabricated
channel events.

Only completed idempotency records with an authoritative booking relationship are eligible. Keys and
fingerprints are validated, completed responses remain replay payloads, and orphan completed records block
apply. Processing records, including stale locks, and failed prototype reservations are skipped so the
import cannot preserve an indefinite lock. An existing identical record is safe to rerun; a differing
record is a conflict.

## Settings policy

Only selected non-secret configuration is imported through the PostgreSQL settings repository. Plaintext
provider keys and other secret-looking values are skipped and reported. An explicit secret reference may
be preserved as an empty value plus reference name. A plaintext value is never converted into a secret
reference. Repository validation remains the final settings safety check.

## Transaction and reconciliation

Apply runs migrations and verifies the required schema before using the P2-T03 repository interfaces.
Current small datasets are imported in one PostgreSQL transaction in dependency order: bookings/customers,
status history, website messages, safe settings, and completed idempotency records. A failure rolls back
the transaction. Redis, queues, runtime cutover, dual writes, and application behavior are outside this
tool.

The report reconciles source and target booking references, customer rows touched, history and message
counts, settings and idempotency counts, orphan foreign keys, estimate currency, and status-history
consistency. A successful rerun should report existing identical records rather than create new ones.

## Testing boundary

`npm run secrets:migrate:plan` provides a read-only, redacted plan for any legacy provider values found in
the JSON source. It never exports or removes a value. `npm run test:db:import` exercises source safety, checksum backup, validation, transformation, conflict
handling, report redaction, and apply guards. PostgreSQL integration runs only when the centralized test
safety helper accepts an explicit `TEST_DATABASE_URL` targeting a clearly named test database; it uses a
verified generated schema and removes only that schema. Runtime JSON is not used as a PostgreSQL fixture,
and the full server suite protects active JSON storage by redirecting API test writes to temporary files.
See [`TEST_DATABASE.md`](TEST_DATABASE.md) for the target, schema, destructive-operation, and recovery
rules.
