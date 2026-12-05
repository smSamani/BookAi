# Repository boundary

This directory contains the Core API persistence boundary introduced by P2-T03. Repository methods are
explicit domain operations for bookings, in-progress booking drafts, messages, channel identities,
conversations, inbound events, outbox messages, non-secret settings, idempotency records, staff users/roles,
staff sessions, and PostgreSQL-backed service identities/credentials. They do not expose `pg`
result objects, generic SQL helpers, HTTP projections, pricing policy, catalog validation, or
channel-adapter behavior. Password hashing and token transport remain in `server/security/`; repositories
receive only password hashes and service/session token hashes.

## Structure

- `interfaces.js` defines the required method sets and runtime conformance checks.
- `repositoryErrors.js` maps persistence failures to stable internal categories without exposing SQL or
  connection details to HTTP callers.
- `postgres/` contains direct `pg` implementations and explicit row/domain mappers. SQL is kept here,
  uses parameterized values, explicit column lists, bounded limits, and deterministic ordering.
- `postgresServiceIdentityRepository.js` owns identity/scope/credential lifecycle operations. It stores
  only credential hashes and performs immediate-revoke rotation in a transaction; it never returns
  plaintext credentials.
- `json/` contains compatibility adapters over the existing JSON services. These adapters preserve the
  current file shapes and are selected only by the explicit JSON runtime mode.
- `../db/transaction.js` provides the explicit one-client transaction helper.

## Transactions

Use `withTransaction(pool, callback)` for a use case that spans repositories. The callback receives one
checked-out client; construct `createPostgresRepositories({ client })` inside that callback so every
repository operation uses the same client. The helper issues `BEGIN`, commits successful callbacks, rolls
back failures, releases the client in all cases, and rejects invalid callback usage. Nested transactions
are not emulated or silently opened.

Transactions must contain database work only. Do not hold a transaction open during pricing/model calls,
HTTP requests, Redis, WhatsApp, Telegram, or other external work. PostgreSQL booking creation currently
uses one transaction for customer resolution, booking insertion, initial status history, and idempotency
reservation/completion. Status changes and their history, Repair Chat writes, and related booking updates
also use atomic database work.

## Mapping and errors

PostgreSQL rows are mapped explicitly to the current domain shape. UUIDs remain internal identifiers and
booking references remain separate customer-visible values. PostgreSQL `NUMERIC(12,2)` values are checked
and converted deliberately. JSONB snapshots, nullable fields, timestamps, status history, and channel
metadata are validated while mapping; invalid persisted data fails rather than being silently repaired.

Repositories return `undefined` for a missing read where the method is a lookup, and use stable
`RepositoryError` categories for conflicts, validation, integrity, connection, and availability failures.
HTTP routes remain responsible for public/staff projections and error envelopes.

## JSON compatibility and cutover

The application selects the repository bundle at the composition root. `PERSISTENCE_DRIVER=postgres`
connects the Core API to PostgreSQL repositories; `PERSISTENCE_DRIVER=json` explicitly selects the JSON
compatibility adapters. There is no automatic selection based on `DATABASE_URL`, no PostgreSQL dual-write,
and no runtime JSON fallback after a PostgreSQL error. JSON adapters remain a migration, local-development,
test, or explicitly controlled rollback bridge only.

P2-T04 uses the PostgreSQL repositories for validated JSON import, conflict detection, status history,
messages, settings, and permitted idempotency records. P2-T06 adds the explicit runtime selection,
readiness verification, isolated API/concurrency/restart/import rehearsal, and backup/restore verification.
Production data import and production cutover remain operator-controlled and are not claimed complete here.

The JSON message adapter only maps the embedded website Repair Chat shape. Service identity authentication
is intentionally unavailable in JSON mode; no JSON token store or implicit fallback exists. External-message IDs,
deduplication metadata, channel-neutral status transitions, channel identities, conversations, inbound events,
and outbox operations fail closed through that bridge until PostgreSQL is deliberately selected. There is no
memory fallback or PostgreSQL/JSON dual write.

## Messaging persistence

Migration `0006_messaging_persistence.sql` extends the existing `messages` table and adds
`channel_identities`, `conversations`, `inbound_events`, and `outbox_messages`. New repository interfaces
validate ownership, status transitions, bounded JSON metadata, and idempotency keys. The outbox repository
claims pending or retryable records in a caller-owned transaction using row locks and `SKIP LOCKED`, while
the inbound-event and message repositories resolve concurrent duplicate deliveries through database
uniqueness. Mappers do not return protected connector IDs, raw payloads, or protected message text.

The schema is a persistence foundation only. WAHA, Telegram, Redis/BullMQ producers and workers, connector
normalization, Agent tools, and outbox dispatch remain separate implementation tasks. See
[`../../docs/architecture/messaging-persistence.md`](../../docs/architecture/messaging-persistence.md).

The P6-T03 booking-draft repository adds conversation-scoped, PostgreSQL-authoritative draft records with
bounded state, creation idempotency, expected-version updates, restart/delayed-return resume, and
deterministic expiry. It complements the LangGraph checkpoint and is not wired into production booking
routing yet.

## Testing

`npm run test:db:repositories` covers interface conformance, mapper behavior, SQL safety, stable error
mapping, transaction commit/rollback/release behavior, and JSON compatibility without touching runtime
storage. PostgreSQL integration tests require an explicit, clearly test-named `TEST_DATABASE_URL`; the
centralized test harness verifies the database and generated schema owner, applies P2-T02 migrations,
sets `search_path` per client, and removes only that schema afterward. They never fall back to
`DATABASE_URL`, `IMPORT_DATABASE_URL`, or runtime JSON, and never seed real customer information. See
[`../db/TEST_DATABASE.md`](../db/TEST_DATABASE.md) for the shared safety and recovery runbook.

Route-level SQL is prohibited. New persistence work must add a narrow repository method and mapper rather
than a generic query escape hatch. No ORM, query builder, dependency-injection framework, or new package
is required by this boundary.

`node --test server/tests/db-messaging.test.js` adds explicit PostgreSQL integration coverage for schema
constraints, concurrent identity/conversation/message/event/outbox behavior, projection safety, retryable
claims, and multi-repository transaction rollback. It requires an explicit safe `TEST_DATABASE_URL` and
uses only a generated test schema.
