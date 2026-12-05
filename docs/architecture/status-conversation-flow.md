# P5-T05 Status Conversation Flow

Status: Implemented as a deterministic, disabled-by-default Agent subgraph. Production Agent routing,
customer-facing response generation, channel delivery, and status mutation remain pending.

## Boundary

The flow consumes a finalized `NormalizedTurn` only after a trusted classifier result has intent `status`
without clarification, or after an explicit internal status invocation. It is a resumable LangGraph
`StateGraph` boundary and is not the production router. It never receives raw WAHA, Telegram, provider, or
database payloads.

The flow is separate from the booking flow and uses the `ifixnow.status.v1` checkpoint namespace. It does
not modify booking state, the Core API, PostgreSQL business tables, customer conversations, Outbox records,
or channel delivery.

## Lifecycle

The strict state contract in `shared/contracts/statusConversation.js` supports:

```text
collecting
  -> awaiting_reference
  -> looking_up
  -> completed
```

It also represents `awaiting_verification`, `not_verified`, `cancelled`, `failed`, and `expired`. The
current `get_public_status` request contract accepts only an exact booking reference, so
`awaiting_verification` is reserved and unreachable in this version. No local verification factor is
invented. A future verification decision must change the authoritative Core API contract first.

Completed, cancelled, and expired workflows are terminal for `resume`. A new explicit status invocation
may create a new workflow after a terminal result. Duplicate normalized turn IDs are no-ops, and a
completed result cannot trigger another lookup.

## Input and reference policy

Only customer-authored text and image/document/video captions are projected into the flow. Voice notes,
generated transcripts, generated image descriptions, filenames, provider metadata, and raw channel data
cannot establish a reference. The parser accepts only the exact Core API format:
`ATA-YYYYMMDD-ABC123`. It rejects partial, wildcard, UUID-like, ambiguous, fuzzy, prefix, name, and
storage-search input.

References are retained only in internal checkpoint state as an authoritative lookup input and a one-way
fingerprint. Field provenance is limited to `customer_explicit`, `trusted_channel_context`, and
`system_default`; the current implementation records customer-supplied references as
`customer_explicit`. No phone number, email, address, postcode, message text, provider identifier,
provider payload, staff field, or secret is accepted into status state.

## Core API and Tool Gateway

The only operation is the fixed `get_public_status` Tool Gateway tool. The flow never imports a Core API
client, repository, PostgreSQL driver, staff route, or generic tool executor. The Gateway validates the
reference and returns the existing `publicStatusResultSchema` projection:

```text
found
publicStatus
customerSafeMessageCode
lastUpdatedAt
```

The flow does not reimplement status lookup, infer status from conversation history, or mutate status.
Found results become `SHOW_PUBLIC_STATUS`; a not-found result becomes `STATUS_LOOKUP_NOT_VERIFIED` without
returning the reference or a boolean result in the directive. Provider and unavailable failures map to
bounded safe directives without exposing provider details.

## Directives and failure behavior

The internal directives are bounded actions such as `ASK_STATUS_REFERENCE`,
`CLARIFY_STATUS_REFERENCE`, `STATUS_LOOKUP_IN_PROGRESS`, `SHOW_PUBLIC_STATUS`,
`STATUS_LOOKUP_NOT_VERIFIED`, `STATUS_LOOKUP_UNAVAILABLE`, `STATUS_FLOW_CANCELLED`,
`STATUS_FLOW_EXPIRED`, and `SAFE_FAILURE`. They are orchestration directives, not customer prose. The
status flow does not create customer messages or send through WhatsApp or Telegram.

Transient read failures are retried only after a later explicit retry turn and are limited by
`STATUS_FLOW_MAX_LOOKUP_ATTEMPTS`; there is no graph retry loop. The Tool Gateway retains its own bounded
read policy. `STATUS_FLOW_TIMEOUT_MS` bounds each workflow-owned lookup wait. Inactivity expiry is persisted
with `STATUS_FLOW_INACTIVITY_TTL_MS`, and expired state requires a new explicit start.

## Configuration

The flow is disabled by default with `STATUS_FLOW_ENABLED=false`/unset. Bounded configuration includes
the flow version, source-turn limit, invalid-reference limit, correction limit, lookup-attempt limit,
lookup timeout, and inactivity TTL. No production environment file or runtime route is changed by this
task.

## Persistence and verification

The flow can use the existing PostgreSQL LangGraph checkpointer with a generated checkpoint schema and the
fixed `ifixnow.status.v1` namespace. Checkpoints are orchestration state, not the business source of truth.
No migration is required. Synthetic tests cover the lifecycle, strict parsing, redaction, retry/correction,
cancellation, expiry, duplicate/restart behavior, and Tool Gateway boundary. An isolated PostgreSQL test
verifies namespace persistence and confirms no booking or Outbox business writes.

Production routing, localized customer responses, public tracking verification policy, customer-channel
delivery, status mutation, human escalation, and later Agent flows remain future tasks.
