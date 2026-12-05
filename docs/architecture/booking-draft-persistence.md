# P6-T03 Booking Draft Persistence and Resume

## Scope

P6-T03 provides the durable persistence boundary for an incomplete booking workflow. It supports resume
after a process restart or a later customer turn, deterministic inactivity expiry, conversation ownership,
idempotent delivery handling, and optimistic concurrency. P6-T04 now uses this boundary for deterministic
correction/recalculation; P6-T05 explicit cancel/restart/pause controls, P6-T06 multiple-booking switching,
and P6-T07 language behaviour remain outside this change.

## Persistence decision

The selected architecture is **checkpoint plus explicit draft record**.

The existing `ifixnow.booking.v1` LangGraph checkpoint remains orchestration state. It is useful for graph
replay, but it is not an efficient or sufficient business record for conversation lookup, expiry queries,
ownership enforcement, or versioned application updates. The new `booking_drafts` table is the PostgreSQL-
authoritative business draft record. It stores one validated bounded state document and indexed lifecycle
metadata; it does not create a second writable source for the same draft.

P5-T04 remains disabled from global production routing and is not rewired in P6-T03. The draft service is a
tested persistence foundation that can be called by a later trusted orchestration integration.

## Identity and ownership

Every record has an opaque UUID `draftId`, `conversationId`, and `workflowId`. A draft is resolved by the
trusted internal conversation UUID and booking workflow, never by phone number, WhatsApp JID, email,
postcode, customer name, or customer-visible booking reference. A draft ID without its conversation scope is
insufficient for access. The table references `conversations(id)` and the repository checks ownership on
every conversation-scoped read, update, resume, and expiry operation.

The v1 database invariant is one active or paused booking draft per conversation. Historical `expired`,
`completed`, and `cancelled` records remain distinguishable. P6-T05 restart creates a new child draft rather
than reactivating a historical row; P6-T06 may later add explicit selection semantics without weakening
ownership history.

## Contract and state

`shared/contracts/bookingDraft.js` defines the strict `booking-draft-v1` contract. It contains:

- the validated P5 booking workflow state;
- bounded field-state projections for device, issue, service, contact, and schedule;
- authority metadata for device/issue resolution, estimate, and service area;
- review and trusted-confirmation projections;
- `workflowVersion`, `draftVersion`, `lastNormalizedTurnId`, `lastExtractionVersion`, and the current
  required-field evaluation version;
- UTC timestamps for creation, update, activity, expiry, and terminal transitions.

Unknown properties, invalid UUIDs, unsupported workflow/schema versions, cycles, prototype-sensitive keys,
unbounded state, customer-supplied authority flags, raw provider payloads, secrets, and arbitrary metadata
are rejected. State is replaced as a complete validated document; there is no generic JSON merge or
customer-selectable column update.

The state document may contain the bounded booking values already represented by P5-T04, including contact
fields needed for a future booking flow. These values remain PostgreSQL application data and are not logged.
No raw normalized turn, transcript, image description, provider response, Outbox payload, or chain of
thought is persisted by this task. P6-T02 is represented by the accepted applied workflow state and safe
`lastExtractionVersion` metadata, not by raw extraction output.

## Lifecycle and resume

The persisted lifecycle is:

```text
active ↔ paused
active/paused → expired
active/paused → cancelled
active → completed
```

Active and paused drafts are resumable only while `now < expiresAt`. Pause/resume/cancel/restart are the
explicit P6-T05 lifecycle boundary; expiry is an atomic, idempotent transition when `now >= expiresAt`. It
does not delete the record, create a booking, call a tool, write Outbox data, or send a customer response.
Terminal drafts cannot return to active in place and cannot receive ordinary workflow updates.

`resumeDraft(conversationId)` checks the current database row and expiry under a transaction. It returns
`absent`, `resumable`, `expired`, or `terminal`; it never creates a draft as a side effect. A new service
instance loads the same row from PostgreSQL, so process memory and Redis are not required for recovery.

The technical v1 inactivity TTL defaults to 24 hours and is configurable through
`BOOKING_DRAFT_INACTIVITY_TTL_MS`, bounded to 5 minutes through 30 days. State size is bounded by
`BOOKING_DRAFT_MAX_STATE_BYTES` and the supported schema is fixed by `BOOKING_DRAFT_SCHEMA_VERSION`.
Product-specific response copy, SLA, and retention approval remain open.

Only an accepted booking-field/workflow update refreshes `lastActivityAt` and `expiresAt`. Duplicate turns,
failed parsing, unrelated status/guidance work, internal reads, health checks, and provider activity do not
refresh the draft.

## Idempotency and concurrency

Initial creation uses a database-unique hash key derived only from the internal conversation UUID, booking
workflow type, normalized-turn UUID, and workflow version. Duplicate first-turn creation returns the existing
logical draft. The partial unique index prevents two active drafts for one conversation.

Every state update requires `expectedDraftVersion`. PostgreSQL locks the row, compares the version, and
increments it atomically. A stale or conflicting update receives a stable version-conflict error rather than
silently overwriting newer state. Reapplying the same `lastNormalizedTurnId` is a no-op and does not bump
the draft version or expiry.

The repository exposes only scoped draft operations: create-or-get, conversation-scoped lookup, resume,
versioned replacement, expiry, and due-expiry listing. It has no find-by-phone/email, arbitrary patch, or
unscoped destructive delete operation.

## P6-T01, P6-T02, and P5-T04 boundaries

`projectBookingDraftToRequiredFieldContext` validates a restored draft and reprojects its workflow state
through the existing P6-T01 adapter. Required-field completeness and the next field are recomputed; they are
not persisted as authoritative customer-facing prose. The P6-T01 evaluation version is retained as
compatibility metadata where supplied.

P6-T02 remains extraction-only. The service accepts a safe extraction-version marker alongside an already
validated workflow state, but does not apply corrections, call a provider, or store raw extraction output.
P6-T04 consumes the validated correction envelope and persists only bounded correction metadata plus a
candidate-only address value where applicable.

P5-T04 integration is **foundation-only** in this task. Its checkpoint and deterministic state machine are
unchanged; booking creation, confirmation, Core API calls, customer responses, Outbox, WhatsApp, Telegram,
and global routing are not invoked.

P6-T05 adds the explicit PostgreSQL lifecycle boundary documented in
[booking-draft-lifecycle.md](booking-draft-lifecycle.md). Pause, resume, cancel, and restart remain
separate from the P5-T04 workflow status and do not execute business tools. P6-T06 and P6-T07 remain
deferred.

## P6-T04 correction boundary

`agent/src/booking-corrections/service.js` applies validated corrections through the same draft service.
It uses an immutable dependency matrix, semantic no-op detection, expected-version concurrency, bounded
turn/fingerprint idempotency, review/confirmation invalidation, and a fresh P6-T01 evaluation. Estimate
authority depends on resolved device/issues/service mode; service-area authority depends on service mode and
postcode. The mutator does not call the Tool Gateway or create booking, Outbox, WAHA, Telegram, or customer
response side effects. Address is retained only as a non-authoritative draft candidate because the current
P5-T04/Core API contract has no full-address booking field.

## Verification

Focused contract and PostgreSQL tests cover strict validation, process-instance restart simulation,
conversation isolation, duplicate create/update, optimistic version conflicts, concurrent create/update,
expiry at the exact boundary, terminal immutability, P6-T01 projection, migration rerun safety, and the
absence of booking/Outbox side effects. PostgreSQL verification uses the repository's generated-schema test
harness and a disposable local test database; it never targets runtime storage or production data.

## Deferred decisions

- Product-approved customer-facing expiry wording and retention duration.
- Customer-facing cancel/restart/pause wording, retention, reminders, and runtime graph routing.
- Multiple-booking selection and temporary intent switching (P6-T06).
- Language behavior (P6-T07).
- Direct production wiring from the P5-T04 graph to the persisted draft, correction, and lifecycle services.
- Authority recalculation execution outside the P6-T04 invalidation boundary.
- Future schema migration strategy for later draft versions.
