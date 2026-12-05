# P6-T04 Booking Correction and Recalculation

## Status

P6-T04 is implemented as a deterministic, PostgreSQL-backed correction foundation. It applies only
validated correction evidence, invalidates dependent state, persists the result through the P6-T03
draft boundary, and returns a fresh P6-T01 evaluation. Production graph routing and customer-facing
activation remain disabled.

## Purpose and boundary

The correction service prevents a previously valid estimate, service-area result, review, or confirmation
from being reused after a customer changes its dependencies. It accepts a strict
`ApplyBookingCorrectionCommand` or a validated P6-T02 `StructuredBookingExtractionResult`; it does not
accept arbitrary JSON patches, customer-supplied authority state, provider results, completion flags, or
confirmation booleans.

The flow is:

```text
validated correction evidence
    -> semantic normalization
    -> conversation-scoped draft/version check
    -> dependency invalidation
    -> review/confirmation invalidation
    -> one versioned PostgreSQL update
    -> P6-T01 re-evaluation
    -> deterministic next customer/system action
```

This task does not execute a Tool Gateway operation, create a booking, send an Outbox message, call WAHA
or Telegram, or implement P6-T05 cancel/restart/pause, P6-T06 multiple-booking switching, or P6-T07
language behavior.

## Audited dependency matrix

The matrix is immutable data under `BOOKING_INVALIDATION_MATRIX_VERSION` (`booking-invalidation-v1`).
Targets are expanded through the fixed transitive closure and returned in stable registry order.

| Changed field | Invalidated results | Preserved results |
| --- | --- | --- |
| `device` | issue selection, estimate, review, confirmation | service area |
| `issues` | estimate, review, confirmation | service area, contact |
| `service_mode` | service area, estimate, review, confirmation | postcode value is retained |
| `postcode` | service area, review, confirmation | estimate, device/issue resolution |
| `customer_name` | review, confirmation | estimate, service area |
| `phone` | review, confirmation | estimate, service area |
| `email` | review, confirmation | estimate, service area |
| `address` | none | candidate remains non-authoritative |
| `requested_date` | review, confirmation | estimate, service area |
| `requested_window` | review, confirmation | estimate, service area |

The estimate fingerprint follows the existing P5-T04 contract: resolved device ID, resolved issue IDs,
and service mode. The service-area fingerprint follows the existing adapter contract: postcode and service
mode, with `post` represented by the system-default area. Name, contact, address, and schedule do not
enter either fingerprint. A device correction therefore does not invalidate a service-area result.

## Correction contract

`shared/contracts/bookingCorrection.js` defines `booking-correction-v1`, bounded field names, and the
operation allow-list. A command is scoped by opaque `conversationId`, `draftId`, `expectedDraftVersion`,
and `normalizedTurnId`. Every item carries current-workflow target evidence, one or more source-part UUIDs,
explicit customer provenance, and a bounded candidate. Unknown keys and prototype-sensitive structures are
rejected.

Supported operations are:

- `device`: `replace`, `clear`;
- `issues`: `replace`, `clear`, `add`, `remove`;
- `service_mode`, `postcode`, contact, and schedule fields: `replace`, `clear`;
- `address`: `replace`, `clear` as a non-authoritative draft candidate.

The current P6-T02 schema does not expose `service_mode` correction evidence, so that field is available
only to a separately validated internal command until the extraction contract adds it deliberately.

## Semantic changes and no-ops

Candidates are normalized with the existing shared validators. Unicode normalization and bounded
whitespace normalization apply to text; email is lower-cased; postcode is upper-cased; phone formatting
is removed after validation; dates are calendar-validated; issue labels match only the already loaded
catalog display name exactly after stable case/whitespace normalization. No fuzzy equivalence is used.

If the normalized value is unchanged, the result is `changed: false`. No authority, review, or confirmation
is invalidated, no draft version or expiry is advanced, and no recalculation work is created. Duplicate
normalized turns and duplicate correction fingerprints return `duplicate: true` without a write or TTL
refresh. An active row at its exact expiry boundary is rejected rather than reactivated.

## Field behavior

### Device

A replacement stores the new bounded query, clears the resolved device and candidate list, and clears the
selected issue set because issue options depend on the resolved device. The estimate, review, and
confirmation are invalidated. The service area remains current because the audited area contract does not
use device.

### Issues

Issue add/remove/replace operates against the loaded customer-selectable issue options using exact stable
labels. No issue ID is invented. Unknown replacement evidence clears the selected set so the next
orchestration step must resolve the issue again; a removal of a non-selected issue is a safe no-op. The
estimate, review, and confirmation become invalid.

### Service mode

The new mode is validated against the existing service-method enum. The postcode value is retained, while
service-area and estimate authority are cleared. P6-T01 determines whether postcode and area are required
for the new mode; no coverage calculation or availability check runs in the correction write.

### Postcode

The normalized postcode is stored in the existing service field and the service-area result is cleared.
The estimate remains current because postcode is not a pricing input in the existing P5-T04 contract.

### Address

The bounded candidate is stored under `correctionState.addressCandidate` only. It is not part of the
authoritative booking workflow, is not required by P6-T01, and does not affect service-area validation when
postcode is unchanged. Clearing it is also a semantic no-op when no candidate exists.

### Contact and schedule

Name, phone, email, requested date, and requested window update only their existing workflow slots.
Estimate and service area remain current; the customer-visible review and its confirmation are invalidated.
Schedule remains optional and no availability or reservation is introduced.

## Authority, review, and confirmation

Invalidation clears the affected workflow authority result rather than leaving it apparently current. The
bounded correction state retains versioned invalidation metadata and safe address-candidate state; P6-T01
then reports missing/stale prerequisites and a fixed `nextSystemAction` such as `resolve_device`,
`calculate_estimate`, or `validate_service_area`.

Review is removed whenever its customer-visible inputs change. Confirmation is reset at the same boundary;
the old trusted marker remains only in history outside the active authorization path. Existing P5-T04
booking creation continues to require a current review-version-bound trusted confirmation and current
authority fingerprints, so an old confirmation cannot authorize a corrected draft. A new review and explicit
confirmation are required after recalculation.

## Persistence, concurrency, and restart

The correction service uses `BookingDraftService.updateDraft`, not a second store or ad-hoc SQL. P6-T03
performs the PostgreSQL transaction, row lock, ownership check, expiry check, expected-version compare,
complete validated state replacement, and version increment. A multi-correction turn computes one union of
invalidation targets and commits once. If another correction wins version `N`, the other caller receives a
stable `BOOKING_CORRECTION_VERSION_CONFLICT`; there is no last-write-wins behavior.

Correction history is bounded to the most recent 32 normalized-turn/fingerprint records. A concurrent
replay of the same turn is a repository duplicate and is reported as an idempotent no-op. A new service
instance reloads the corrected workflow, stale markers, and candidate-only address state from PostgreSQL.
Expired, completed, and cancelled drafts cannot be corrected.

## P6 boundaries

- P6-T01 remains the authority for required-field applicability, dependency blocking, freshness, and next
  system action.
- P6-T02 remains extraction-only; P6-T04 consumes its validated correction envelope and does not change
  extraction semantics.
- P6-T03 remains the only draft persistence boundary and continues to own transaction/concurrency rules.
- P5-T04 remains the booking-flow and Core API/Tool Gateway authority. No Tool Gateway operation executes
  inside correction mutation.
- Recalculation means marking authority stale and returning the action to run later; it is not business-tool
  execution inside the correction transaction.

## Errors and audit

Errors are stable safe codes such as `BOOKING_CORRECTION_INVALID`,
`BOOKING_CORRECTION_OPERATION_UNSUPPORTED`, `BOOKING_CORRECTION_CONFLICT`,
`BOOKING_CORRECTION_VERSION_CONFLICT`, `BOOKING_CORRECTION_DRAFT_EXPIRED`, and
`BOOKING_CORRECTION_DRAFT_TERMINAL`. They contain no SQL, draft JSON, provider output, raw correction,
or stack trace in the safe message.

Optional logs contain only opaque draft/conversation/turn IDs, versions, field codes, invalidation codes,
boolean stale flags, next action, and duration. They never contain device text, issue text, name, phone,
email, address, postcode, schedule, estimate values, or raw candidates.

## Migration and verification

No migration was required. Existing migration `0014_booking_draft_persistence.sql` already provides the
bounded JSONB state document and versioned draft row; `correctionState` is an additive validated member of
that document. No prior migration was edited.

Focused tests cover strict input, P6-T02 adaptation, every dependency family, no-op and duplicate
behavior, multi-correction/conflict handling, terminal/expiry boundaries, review/confirmation invalidation,
address candidate persistence, and P6-T01 action output. A disposable generated-schema PostgreSQL suite
proves restart reload, stale-state persistence, optimistic concurrency, same-turn race deduplication, and
cross-conversation isolation. No booking, Outbox, Redis, WAHA, Telegram, or customer response side effect
is produced.

P6-T05 cancel/restart/pause, P6-T06 multiple-booking switching, P6-T07 language behavior, production
routing, and customer-facing activation remain deferred.
