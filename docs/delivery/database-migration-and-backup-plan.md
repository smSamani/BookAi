# Database Migration and Backup Plan

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define delivery rules for PostgreSQL migrations, JSON import, backups, and restore testing. The current
runtime still persists bookings and admin settings to JSON files. `server/db/schema.sql` is evidence of
an intended relational schema, not the runtime source of truth.

## Current State

- `server/services/bookingStore.js` reads and rewrites `server/storage/bookings.json`.
- `server/services/adminSettingsStore.js` reads and rewrites `server/storage/admin-settings.json`.
- Admin-entered AI provider keys may be stored in plaintext JSON.
- `server/db/schema.sql` is not applied by the application.
- There is no migration tool, migration directory, PostgreSQL dependency, backup automation, restore
  test, RPO, RTO, or production database configuration.
- `npm run test:server` deletes `server/storage/bookings.json`; it is unsafe for real booking data.

## Migration Rules

1. Every schema change uses a versioned migration.
2. Migrations are reviewed.
3. Migrations are tested against temporary databases.
4. Migration order is deterministic.
5. Production migration occurs before code requiring the new schema.
6. Backward-compatible migrations are preferred.
7. Expand-and-contract migration patterns should be used where necessary.
8. Destructive changes require explicit backup and rollback planning.
9. Migrations must not run casually on every request.
10. Application startup must not unexpectedly mutate production schema.
11. Migration status must be observable.
12. Failed migrations must stop deployment.
13. JSON import is a separate controlled migration.
14. Parallel writable JSON/PostgreSQL authority is prohibited after cutover.
15. Data validation occurs before cutover.
16. Duplicate handling must be documented.
17. Dry-run capability is required for JSON import.
18. Recovery instructions are required.

## Safe Migration Sequence

1. Select migration tool and database-access approach.
2. Create versioned schema baseline.
3. Add temporary PostgreSQL test database setup.
4. Add migration status checks.
5. Add repository interfaces and transaction boundaries.
6. Add JSON import dry run.
7. Validate current JSON records without copying secrets into ordinary tables.
8. Back up JSON and target PostgreSQL state.
9. Import into PostgreSQL in a controlled environment.
10. Reconcile duplicates and invalid records.
11. Rehearse rollback or recovery.
12. Cut over writes to PostgreSQL.
13. Disable parallel writable JSON persistence.
14. Verify application smoke tests and data integrity.
15. Retain import report and recovery notes.

## JSON Import Requirements

JSON import from current prototype storage must include:

- Validation.
- Dry-run capability.
- Backup of source files before import.
- Duplicate handling.
- Invalid-record reporting.
- Customer-visible reference preservation where valid.
- Separation of customer-visible references and internal primary keys.
- Secret-field handling that does not copy production secrets into ordinary business tables.
- Cutover plan.
- Rollback or recovery instructions.
- Post-cutover verification.

## Backup Rules

- Automated PostgreSQL backups are required before production cutover.
- Backup storage must be encrypted.
- Backup access must be restricted and audited.
- Retention must be defined before production.
- Restore testing must occur before production cutover.
- Recovery point objective must be approved before production.
- Recovery time objective must be approved before production.
- Backup monitoring and failure alerts are required.
- A pre-migration backup is required before production migrations.
- Post-migration verification is required after production migrations.
- WAHA session backup is allowed only if safe and supported.
- Redis is not authoritative backup data.
- Secret backups require separate protection.
- Backup deletion policy must be defined.
- Backups must be environment-separated.

## Restore-Test Evidence

Every restore test should record:

- Backup identifier.
- Restore environment.
- Restore duration.
- Schema version.
- Row/data validation.
- Application smoke test.
- Integrity check.
- Issues found.
- Approval.

Restore tests must not use production as the restore target. Production restore actions require
explicit incident or recovery authorization.

## RPO and RTO

Open infrastructure decisions:

- Recovery point objective.
- Recovery time objective.
- Backup frequency.
- Backup retention.
- Backup provider.
- Restore-test cadence.
- Regional/data-residency requirement.

No exact RPO or RTO value is selected by this document.

## Deployment Interaction

Migration and deployment must be coordinated:

```mermaid
flowchart TD
  A["Create release artifact"] --> B["Create or verify backup"]
  B --> C["Run migration in staging"]
  C --> D["Run staging smoke and integrity tests"]
  D --> E["Manual production approval"]
  E --> F["Create production backup"]
  F --> G["Apply production migration"]
  G --> H["Deploy compatible application artifact"]
  H --> I["Run production canary smoke tests"]
  I --> J["Expand rollout or stop"]
```

## Open Migration and Backup Decisions

- Database-access technology.
- Migration tooling.
- Managed versus self-hosted PostgreSQL.
- Backup provider.
- Backup encryption/key ownership.
- Backup retention.
- RPO and RTO.
- JSON import duplicate policy.
- Secret migration mechanism.
- Destructive migration approval process.
- Point-in-time recovery requirement.
- Restore-test cadence and approver.
