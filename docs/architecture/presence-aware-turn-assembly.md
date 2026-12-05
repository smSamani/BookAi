# P5-T01D — Presence-Aware Multimodal Turn Assembly

## Status

P5-T01D implements a PostgreSQL-authoritative, disabled-by-default turn assembly boundary. It groups
persisted inbound messages with bounded text/media quiet windows, an absolute maximum wait, optional
presence hints, and media-processing readiness checks. It creates no Agent run, Tool Gateway call, intent
classification, booking operation, pricing decision, repair-status decision, or customer reply.

The implementation is present and verified against disposable PostgreSQL and Redis/BullMQ services.
Production deployment, live WAHA presence delivery, and a production Agent consumer remain pending.

## Boundary and lifecycle

The active path is:

```text
WAHA message webhook
  -> authenticated ingress transaction
  -> PostgreSQL inbound event, identity, conversation, and message
  -> post-commit opaque turn wake-up
  -> PostgreSQL normalized_turns collecting row
  -> normalized_turn_memberships message claim
  -> BullMQ turn-assembly job: { normalizedTurnId }
  -> PostgreSQL deadline/media re-check
  -> normalized_turn_parts projection
  -> normalized_turns ready row
```

The source message remains authoritative. The queue is only a bounded operational wake-up. A queue failure
does not roll back an accepted inbound message; reconciliation discovers collecting turns and unassigned
inbound messages from PostgreSQL.

P5-T01D is the successor to the P4-T08 debounce collector. Runtime configuration rejects enabling
`TURN_ASSEMBLY_ENABLED` together with `CONVERSATION_PROCESSING_ENABLED`, so two independent debounce paths
cannot compete for the same messages. The existing P4 conversation-processing tables and `ready_for_agent`
placeholder remain unchanged and are not copied into the new turn model.

## Schema and authority

Migration `0013_presence_aware_turn_assembly.sql` adds:

- `normalized_turns`: collecting/ready lifecycle, conversation, opaque processing-batch token, deadlines,
  latest bounded presence metadata, media grace, version, and failure state.
- `normalized_turn_memberships`: one PostgreSQL-owned membership per inbound message, deterministic
  position, conversation-scoped foreign keys, and uniqueness protection.
- `normalized_turn_parts`: one immutable projection per original message plus optional generated media-result
  parts, sequence, source message, internal media/result references, reply reference, and strict JSON.

The migration is additive and does not edit earlier migrations. All timestamps use timezone-aware PostgreSQL
types and are returned as UTC. Composite foreign keys prevent cross-conversation membership or part rows.
The `processing_batch_id` is an opaque internal turn token; it is not a claim that the old P4 batch table is
being reused.

## Normalized turn and parts

`NormalizedTurn` is validated with the existing strict shared contract. It contains the turn UUID,
conversation UUID, opaque processing-batch UUID, ordered parts, UTC creation time, channel, optional reply
reference, language hint, and bounded metadata. It contains no business meaning.

Original message parts preserve the persisted internal message UUID as the part ID and source reference.
Text, voice, image, document, audio, video, location, contact, sticker, reaction, system, and unknown
content are projected without provider payloads. Voice has media metadata only; image captions and known
dimensions are retained without OCR; documents retain a safe display filename without parsing.

Completed P5-T01C results are represented as separately linked `voice_transcript` or `image_description`
parts. The original voice/image part remains present. Quarantined or deleted assets do not create generated
results; a deleted or unavailable media reference is safely represented as `unknown`.

## Ordering and membership

Messages are never sorted by semantic meaning or media completion time. The membership transaction locks the
conversation row, assigns the next position, and enforces one message in at most one turn. Projection reads
membership position order, preserving message arrival order, source IDs, UTC timestamps, and reply metadata.

Concurrent attachment of the same message produces one membership and one safe duplicate result. A message
that arrives after a turn is finalized is assigned to a new collecting turn. Ready/finalized turns are never
mutated by a later message.

## Quiet-window policy

The defaults are:

| Policy | Default |
| --- | ---: |
| Text quiet window | 2,500 ms |
| Media quiet window | 6,500 ms |
| Absolute maximum wait | 18,000 ms |
| Media-processing grace | 5,000 ms |

Each eligible new message resets the quiet window using its content class, bounded by the original turn's
absolute maximum. The maximum is never reset by a message or presence hint. PostgreSQL stores and rechecks
the deadlines; local timers and BullMQ delays are only wake-up optimizations.

Explicit reply metadata may keep a message in the current collecting turn when the referenced message is
already a member. It does not bypass the absolute maximum. A late message after finalization starts a new
turn.

## Presence adapter and policy

The WhatsApp adapter accepts only the channel-neutral projection of a pinned WEBJS `presence.update` event.
It maps `typing`/`composing` to `typing`, and supports `recording`, `paused`, `online`, and `offline`. Raw
provider payloads stop at the adapter boundary. Presence does not create a turn, a message, a part, a
provider call, or a customer reply.

`TURN_PRESENCE_ENABLED` defaults to `false`, independently of `TURN_ASSEMBLY_ENABLED`. When enabled,
presence is advisory only. PostgreSQL rejects future, stale, out-of-order, and pre-message hints using the
configured freshness window. Only typing/recording can extend the quiet deadline, the extension is bounded
by the absolute maximum, and offline/online/paused cannot prolong a turn. No live WAHA presence event was
claimed in this task; the adapter mapping is synthetically verified and WAHA-version-specific delivery
configuration remains pending.

## Media readiness and timing

If a persisted asset is pending, downloading, validating, stored, or processing, finalization waits for the
bounded media grace period while the absolute maximum remains authoritative. A completed media result is
projected before finalization. Failed, dead-letter, quarantined, or deleted media does not block indefinitely
and does not call a provider from turn assembly. Late processing results cannot mutate a ready turn; a future
rebuild/reconciliation decision is outside this task.

Multiple voice notes, image captions, and consecutive text/media messages remain distinct ordered source
parts. P5-T01D does not invent semantic grouping beyond the bounded arrival window. P5-T01B's internal reply
reference is carried into the turn and part projection without retaining provider message IDs.

## Queue and worker

The approved queue is `turn-assembly`. The job name is `finalize-turn`, the stable job ID is
`turn-finalize-<normalized-turn-UUID>`, and the exact payload is:

```json
{"normalizedTurnId":"<opaque internal UUID>"}
```

BullMQ attempts are `1`. Redis contains no message text, captions, transcripts, image descriptions,
recipient identifiers, provider IDs, tokens, keys, or raw payloads. The worker reloads the turn and all
source/media state from PostgreSQL before finalization. Duplicate waiting/active jobs are harmless; completed
or failed wake-ups can be replaced by a fresh PostgreSQL-eligible schedule.

The reconciliation loop is bounded and restartable. Worker restart preserves PostgreSQL membership and
deadlines. The disposable Redis suite verified real enqueueing, stable job IDs, two competing workers,
worker restart, explicit Redis disconnect/readiness degradation, explicit reconnect, and namespace-scoped
cleanup with an outside sentinel. This is not a production HA, cross-host, or automatic reconnect claim.

## Runtime and security

The feature is disabled by default in JSON and PostgreSQL runtime configuration. Enabling it requires the
PostgreSQL driver and the validated Redis queue runtime. It is independently startable/closeable through the
existing runtime lifecycle and reports bounded internal health metrics only.

Normalized contracts and queue payloads use opaque internal UUIDs. Phone numbers, WhatsApp identifiers,
tokens, secrets, QR data, filesystem paths, database URLs, raw provider payloads, media bytes, and customer
PII are excluded from the turn model and Redis. Filename/caption handling is bounded and sanitized at the
adapter and ingress boundary.

## Verification boundary

Focused verification passed with zero failures and zero skips when explicit disposable services were
available:

- migration discovery/application and idempotence, including migration 0013;
- PostgreSQL membership, ordering, reply preservation, concurrent attach, presence freshness/capping,
  finalization idempotency, late-message separation, media grace, generated transcript projection, and
  failed/quarantined media behavior;
- Redis/BullMQ queue contract, duplicate scheduling, competing workers, worker restart, reconnect/readiness,
  and namespace cleanup;
- P5-T01B contract regression, P5-T01C media regression, adapter presence/filename normalization, and
  authenticated ingress presence forwarding.

No live WAHA presence event, Agent routing, Tool Gateway invocation, intent classification, booking/pricing
operation, repair-status lookup, or customer-facing response was performed.

## Deferred work

Production WAHA presence configuration and reconnect behavior, exact production timing values, distributed
queue/worker topology, metrics and alerts, media-result rebuild policy, semantic multimodal grouping,
LangGraph customer orchestration, Agent consumption, Tool Gateway use, and customer replies remain later
tasks. P5-T02 is the next task only after this change is accepted.
