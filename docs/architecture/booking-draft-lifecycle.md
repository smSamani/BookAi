# Booking Draft Lifecycle

## Scope

P6-T05 adds an explicit lifecycle boundary around the PostgreSQL-authoritative booking draft. It
supports pause, resume, cancel, and restart as durable application operations. It does not add
customer messages, channel delivery, Tool Gateway calls, multiple-booking switching, language
routing, or booking creation behavior.

The lifecycle status is stored on the draft record and is separate from the existing
`booking-flow-v1` workflow status. The workflow schema therefore remains compatible with P5-T04;
`paused` is a persistence lifecycle state, not a new LangGraph workflow status.

## Statuses and transitions

The persisted statuses are:

```text
active | paused | expired | completed | cancelled
```

The immutable `booking-draft-lifecycle-v1` registry permits only:

| Current | Action | Result |
| --- | --- | --- |
| active | pause | paused |
| paused | resume | active |
| active | cancel | cancelled |
| paused | cancel | cancelled |
| active/paused/expired/cancelled | restart | new active draft |

Completed drafts cannot be changed or restarted. A lifecycle command with an unsupported current
state/action pair is rejected. A command replay is identified by an opaque SHA-256 fingerprint
derived from internal draft, conversation, turn, and action identifiers.

## Pause and resume

Pausing changes only the persisted lifecycle status and lifecycle audit state. The workflow ID,
workflow version, collected fields, authority results, review, and confirmation remain unchanged.
While paused, P6-T01 returns no customer field or system action and reports `BOOKING_DRAFT_PAUSED`.
Resume returns the same draft to `active` and re-evaluates P6-T01 without executing any business tool.

The technical v1 policy refreshes the normal inactivity deadline on pause and resume. Paused drafts
still expire under that same bounded inactivity policy. This is a technical privacy-conservative
policy; product copy, reminders, and a separate pause-retention policy remain open decisions.

## Cancel

Cancel is terminal. The persisted record becomes `cancelled`, the workflow projection becomes the
existing `cancelled` workflow status, and `cancelledAt` is recorded. No later ordinary draft update,
correction, resume, or booking creation can use it. Its state remains available for audit and no
customer-facing response is generated.

## Restart

Restart never reactivates a terminal or historical row in place. The source row is terminalized as
`cancelled` when an active or paused draft is restarted before expiry; if the inactivity deadline
has already passed, it remains `expired`. Existing expired and cancelled rows may be restarted when
they do not already have a replacement. A completed row cannot be restarted.

The replacement receives:

- a new draft UUID;
- a new workflow UUID;
- a clean `booking-flow-v1` state;
- no copied customer fields, authority results, review, or confirmation;
- `restartedFromDraftId` pointing to the historical source.

The source keeps a bounded lifecycle audit event with the replacement ID. The unique partial index
on `restarted_from_draft_id`, the conversation-level resumable-draft index, and the transaction
lock together prevent two replacement drafts from being created by a replay or concurrent request.

## Persistence and concurrency

Migration `0015_booking_draft_lifecycle.sql` is additive. It expands the status check, adds the
restart lineage reference, changes the one-active index to one-active-or-paused, and extends expiry
indexing to paused rows. Migration `0014_booking_draft_persistence.sql` is unchanged.

Every lifecycle command is validated, conversation-scoped, and applied through one PostgreSQL
transaction. The repository locks the source row, checks the expected draft version, checks the
opaque replay fingerprint, applies the state and status together, and commits the version advance.
Two commands based on the same version cannot both win. A duplicate command returns the durable
prior result without refreshing activity or creating another replacement.

Lifecycle evidence is bounded inside `state_json.lifecycleState`; it contains internal UUIDs,
status codes, action codes, timestamps, and fingerprints only. Ordinary P6-T03 and P6-T04 updates
preserve that state. Corrections against a paused draft are rejected until the draft is explicitly
resumed.

The lifecycle service returns the strict `bookingDraftLifecycleResultSchema` projection: action,
previous/current status and draft IDs, versions, change/duplicate/new-draft flags, lifecycle status,
and safe P6-T01 evaluation metadata. It does not return draft JSON, customer fields, provider
payloads, or customer-facing prose. Callers that need persisted state use the existing draft service
and repository boundary.

## Required-field and booking boundaries

P6-T01 accepts the persisted lifecycle status as context. Paused, expired, and cancelled drafts
produce no next system action. Resumed drafts are evaluated through the existing required-field
registry and return the normal next action, such as `resolve_device`.

The P5-T04 flow accepts an optional persisted draft lifecycle status at its integration boundary.
Only `active` permits the create-booking node to proceed. This is an additional guard; it does not
change the existing Tool Gateway authority, estimate checks, review-version confirmation checks, or
booking idempotency rules.

P6-T05 itself executes no `search_device`, `list_issues`, `calculate_estimate`,
`validate_service_area`, `create_booking`, or `get_public_status` operation. It returns the P6-T01
evaluation and lets a later orchestration layer decide whether a system action is appropriate.

## Deferred work

P6-T06 owns multiple-booking switching and temporary intent context. P6-T07 owns language behavior.
Customer-facing pause/resume/cancel/restart wording, reminders, pause retention, and runtime graph
routing remain deferred. LangGraph checkpoints remain separate from this business draft record.

## Verification

The focused lifecycle contract and PostgreSQL integration tests cover strict commands, transition
allow-lists, pause/resume, terminal cancellation, restart lineage, clean replacement state, exact
replay, expired restart, paused expiry, optimistic concurrency, one-resumable-draft enforcement,
P6-T01 lifecycle evaluation, and the P5-T04 create-booking guard. No provider, Outbox, WhatsApp, or
Telegram side effect is part of this task.
