# P6-T06 Temporary Intent Switching

## Status

P6-T06 implements a bounded conversation workflow context for preserving one booking draft while a
temporary public-status workflow runs. The context service and PostgreSQL repository are available as an
orchestration foundation; global Agent routing and customer-facing activation remain disabled and are
outside this task.

## Scope and interpretation

The supported v1 path is:

```text
one resumable booking draft -> one temporary status workflow -> return to the booking draft
```

"Multiple bookings" means that a customer may perform multiple historical status lookups by exact public
booking reference, one after another. It does not create multiple simultaneous editable booking drafts.
The existing P6-T05 invariant of at most one active or paused creation draft per conversation remains in
force. Historical terminal drafts remain in `booking_drafts` and are not silently selected as the primary.

## Context model

`ConversationWorkflowContext` is a strict, versioned, conversation-owned record with:

- one nullable primary booking workflow (`workflowId` and `draftId`);
- one nullable temporary status workflow (`workflowId`, status, and `startedAt`);
- a positive `contextVersion` and `updatedAt`.

Only internal UUIDs and bounded workflow/status enums are stored. Customer input cannot supply arbitrary
workflow names, workflow IDs, or context state. There is no generic nested workflow stack.

The primary booking relationship is explicit. A status switch may bootstrap the context from trusted
internal booking workflow and draft IDs, but PostgreSQL verifies that the draft belongs to the same
conversation, has the matching workflow ID, and is active or explicitly paused. A second resumable
primary cannot replace the first one implicitly. If P6-T05 creates a replacement draft while a temporary
context is present, that replacement is not rebound automatically; primary registration is rejected until
the temporary context is cleared explicitly.

## Switching and return

The strict switch command contains the conversation ID, trusted booking workflow and draft IDs, normalized
turn ID, expected context version, and target `status` intent. A switch transaction locks the context,
verifies the primary draft and its expiry, rejects an active temporary workflow, records the temporary
status workflow, and increments the context version. It does not update the booking draft.

The temporary status workflow receives the generated internal workflow ID and continues to use the P5-T05
checkpoint namespace and exact-reference `get_public_status` boundary. The context service itself performs
no business tool calls and does not persist status result data.

Return requires the temporary workflow ID, normalized turn ID, and expected context version. An explicit
booking-directed turn may return while the temporary status is active or terminal; the operation verifies
that the temporary workflow belongs to the conversation and that the primary draft is still resumable. It
then clears only the temporary context and increments the context version. P6-T01 re-evaluates the preserved
draft after return; a paused draft remains paused and is never implicitly resumed. No automatic return is
performed merely because a status result becomes terminal.

If the primary draft expires or becomes terminal while status is running, return is rejected safely. The
draft is not recreated, and the temporary context is not attached to another draft.

## Temporary statuses and lifecycle

The context represents `active`, `failed`, `completed`, `not_verified`, `cancelled`, and `expired`. `failed`,
`completed`, `not_verified`, `cancelled`, and `expired` are terminal and may be replaced by a later,
separate status lookup; an active temporary workflow cannot be replaced. Existing P5-T05 expiry and attempt
behavior remains authoritative. Temporary activity does not refresh `booking_drafts.last_activity_at` or
`expires_at`.

Temporary switching is not P6-T05 pause. An explicit customer pause still changes the booking draft to
`paused` through the lifecycle service. A temporary status lookup leaves an active booking draft active.

## Persistence, idempotency, and concurrency

Migration `0016_conversation_workflow_context.sql` adds the context record and an append-only context-event
table. PostgreSQL is authoritative; process memory and Redis are not used for context ownership.

Each command is strict and fingerprinted. `(conversation_id, normalized_turn_id)` and
`(conversation_id, command_fingerprint)` are unique. Exact replays return `changed: false` and
`duplicate: true` without advancing the context version or changing the booking draft. Expected context
versions are checked while the context row is locked, so competing switches, returns, and status updates
cannot use last-write-wins behavior.

The context event result is a bounded metadata projection. It contains workflow types, statuses, IDs,
versions, duplicate/change flags, and Required-Field Engine output; it does not contain booking fields,
status results, customer contact data, message text, provider payloads, or secrets.

## Integration boundaries

- P5-T03 remains the classifier authority. Low-confidence or clarification results preserve context.
- P5-T05 remains the status-flow authority. Exact references and enumeration-safe public projections are
  unchanged; name, phone, fuzzy, prefix, and listing lookups are not introduced.
- P6-T01 remains the required-field authority and is evaluated on return.
- P6-T02 remains extraction-only; no correction semantics move into context switching.
- P6-T03 remains the booking-draft persistence boundary.
- P6-T04 invalidation and stale authority behavior remain inside the draft correction boundary.
- P6-T05 owns explicit pause, resume, cancel, restart, and expiry lifecycle behavior.
- P5-T04 booking creation remains guarded by the current draft, authority, review, and confirmation
  versions.
- Human-help, unknown, repair guidance expansion, P6-T07 language behavior, global routing, response
  rendering, Outbox, WAHA, and Telegram delivery are not implemented here.

## Verification

Contract and policy tests cover strict commands, confidence/ambiguity handling, safe primary bootstrap,
and passing only the generated temporary workflow ID to the isolated status flow. The isolated PostgreSQL
integration suite covers basic switching, complete and not-verified status lookups, draft preservation,
pause distinction, TTL independence, exact replay, optimistic concurrency, restart recovery, and
cross-conversation ownership. Migration tests verify additive ordered application and idempotency.
