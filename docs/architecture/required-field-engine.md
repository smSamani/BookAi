# P6-T01 Required-Field Engine

Status: Implemented as a deterministic, production-disabled foundation. Runtime activation, global
routing, and customer-facing responses remain pending. P6-T02 extraction, P6-T03 draft persistence, and
P6-T04 correction handling are separate completed foundations.

## Purpose

The required-field engine evaluates a safe projection of a booking workflow and returns a strict,
machine-readable report. It gives later orchestration a single deterministic answer to four questions:

1. Which fields apply to the current service mode?
2. Which fields are missing, invalid, blocked, pending authority, stale, or satisfied?
3. Which fixed customer field or system action has priority next?
4. Which downstream fields must be re-evaluated after a declared change?

The engine does not collect language, infer business meaning, call a tool, calculate an estimate, validate
coverage, write a booking, create a response, or send a message.

## Boundary

`agent/src/required-fields/engine.js` is a pure evaluator. The fixed registry is in
`agent/src/required-fields/registry.js`; the strict shared Zod contracts are in
`shared/contracts/requiredField.js`. `agent/src/required-fields/adapter.js` projects the existing P5-T04
booking state into safe metadata for parity tests and later orchestration.

The adapter does not expose raw customer values. It emits only presence, validity, source, trust,
version, ambiguity, and one-way SHA-256 fingerprints. It does not access PostgreSQL, the Core API, the
Tool Gateway, LangGraph checkpoints, Redis, queues, Outbox records, or channel connectors.

The P5-T04 graph remains unchanged and is not delegated to this engine in P6-T01. The integration choice
is **foundation-only**: the engine is independently testable and an adapter proves parity with the current
booking state without changing booking behavior.

## Versioned contract

The result identifies:

| Version | Value |
| --- | --- |
| Engine | `required-field-engine-v1` |
| Registry | `booking-fields-v1` |
| Rules | `booking-required-rules-v1` |
| Evaluation | `4` |
| Current workflow | `booking-flow-v1` |

Material registry or rule changes require a new version and compatibility decision. The engine accepts
only the current booking workflow and evaluation version. `status`, `repair_guidance`, and any other
workflow type are explicitly unsupported; no generic fallback silently evaluates them as booking.

## Fixed field registry

The registry is a frozen allow-list. It contains no functions, executable expressions, user-provided rule
objects, remote rule loading, dynamic JSON logic, model output, or customer-defined fields.

| Priority | Field | Base applicability | Authority/dependency rule |
| ---: | --- | --- | --- |
| 10 | `device` | required | Customer/channel value, then trusted catalog resolution |
| 20 | `issues` | required | Requires a satisfied device |
| 30 | `service_mode` | required | Customer/channel value |
| 40 | `postcode` | conditional | Required for non-post modes |
| 50 | `customer_name` | required | Customer/channel value |
| 60 | `phone` | required | Customer/channel value |
| 70 | `email` | optional | Never blocks completion by itself |
| 80 | `requested_date` | optional | Never blocks completion by itself |
| 90 | `requested_window` | optional | Never blocks completion by itself |
| 100 | `estimate` | required | Current trusted authority result; no calculation here |
| 110 | `service_area` | conditional | Required for non-post modes; post uses a system default |
| 120 | `review` | required | Requires all active booking prerequisites |
| 130 | `confirmation` | conditional | Required only after a current review |

The engine reports all registry fields in priority order. It does not use object-key order, locale,
randomness, model output, or timestamps to choose a result.

## Applicability and state

Applicability and state are separate dimensions:

- `required`: currently blocks booking-field completeness.
- `optional`: may be present but does not block completion.
- `not_applicable`: intentionally outside the current service-mode or review phase.

The state enum is fixed: `missing`, `present_unvalidated`, `invalid`, `pending_authority`, `satisfied`,
`blocked`, `stale`, and `not_applicable`. A missing optional field remains visible in the field projection
but is not added to `missingFields`.

For a missing service mode, postcode applicability is not yet decided and is reported as
`not_applicable`. Once a non-post mode is known, postcode and service area become required. For post,
both are `not_applicable`, matching P5-T04's nationwide postal default. Applicability never implies that a
value is valid.

`blockedFields` includes dependency-blocked fields and `pending_authority` fields because both are
machine-blocking without being ordinary customer-missing values. The per-field state preserves the
difference.

## Context contract

`RequiredFieldContext` contains only:

- workflow type/version/status/revision;
- the safe service-mode enum needed for applicability;
- fixed value-state entries for customer fields;
- authority status and fingerprints for estimate/service area;
- issue-catalog readiness;
- review and confirmation version/trust metadata;
- declared changed fields.

It intentionally contains no phone, customer name, address, message text, provider payload, WhatsApp ID,
token, secret, QR data, filesystem path, database URL, estimate body, service-area body, or arbitrary
metadata. Strict object schemas reject unknown keys. A pre-parse safety walk rejects cycles and
`__proto__`, `prototype`, and `constructor` keys.

Accepted value sources are exactly `customer_explicit`, `trusted_channel_context`, `tool_result`, and
`system_default`. Model guesses, image inferences, untrusted transcripts, and customer-supplied tool
results are not accepted source values.

## Authority results

The engine does not calculate or verify authority results. It evaluates a bounded projection:

- estimate: `missing`, `pending`, `current`, `stale`, or `invalid`;
- service area: `missing`, `pending`, `current`, `ineligible`, `stale`, or `invalid`.

Current results require trusted source metadata and matching input/expected fingerprints. A mismatch is
`stale`, not a new calculation. A pending result remains pending. An ineligible area is invalid for the
booking path and is never converted into an eligible result by the engine.

## Dependencies and blocking

The fixed dependency graph is:

```text
device -> issues
device + issues + service_mode -> estimate
service_mode -> postcode applicability
postcode + service_mode -> service_area
device + issues + service_mode + estimate + service_area + name + phone -> review
review -> confirmation
confirmation -> booking-creation eligibility
```

Post mode removes the postcode/service-area requirement through applicability, not by mutating state.
Unresolved dependencies produce `blocked` fields with deterministic `blockedBy` values. The result never
invokes the named system action.

## Priority and system actions

Customer-field priority mirrors P5-T04: `device`, `issues`, `service_mode`, conditional `postcode`,
`customer_name`, and `phone`. Optional email/schedule fields do not outrank these requirements.

Fixed system actions are `resolve_device`, `load_issues`, `calculate_estimate`, `validate_service_area`,
`build_review`, `await_confirmation`, `ready_for_booking_creation`, and `none`. A present but
unvalidated/ambiguous device selects resolution; a satisfied device with an unloaded issue catalog
selects issue loading; current customer prerequisites select authority/review actions in sequence.
The action is a directive for a future orchestrator, not a tool call.

## Invalidation

The engine reports `invalidationTargets` without mutating any state:

- device: issues, estimate, service area, review, confirmation;
- issues: estimate, review, confirmation;
- service mode: postcode applicability, service area, estimate, review, confirmation;
- postcode: service area, review, confirmation;
- contact fields: review and confirmation;
- schedule fields: review and confirmation;
- review: confirmation.

Targets are expanded through the fixed graph and returned in registry order. A completed booking returns
no invalidation targets. P6-T04 consumes the same audited dependency graph at the persisted draft write
boundary and returns a fresh evaluation after invalidation; this engine still does not perform recalculation
or call a business tool.

## Result and errors

The strict result contains the version tuple, ordered field projections, applicability sets, categorized
field lists, next customer field, next system action, invalidation targets, completeness, and fixed reason
codes. It contains no customer-facing prose. `complete` means every currently required field, authority
result, review, and confirmation gate is satisfied, or the workflow is already marked completed. It does
not mean a booking has been created.

Stable error codes cover invalid context, unsupported workflow/version, unsupported evaluation version,
unknown/duplicate registry fields, invalid sources, unknown/cyclic dependencies, invalid authority state,
and evaluation failure. Error messages are generic and must not serialize input values.

## P5-T04 parity and future integration

The adapter verifies the existing P5-T04 empty-state ordering, post-mode applicability, and estimate
fingerprint boundary. P5-T04 production behavior is unchanged. No customer response, global router, model,
Tool Gateway operation, Core API operation, database write, checkpoint write, or queue action is added.

Later tasks may safely delegate missing-field projection to this engine only after an explicit integration
decision and parity expansion. P6-T02 owns structured extraction; P6-T03 owns draft persistence/resume;
P6-T04 owns correction and recalculation. The P6-T04 service is the write boundary but leaves business-tool
execution to later orchestration.

## Verification

`agent/tests/required-fields.test.js` covers the immutable registry, strict context/result contracts,
prototype-pollution and source rejection, applicability, every field state, dependency blocking, fixed
priority/system actions, authority pending/stale/ineligible handling, invalidation, completed-state
immutability, P5-T04 adapter parity, and absence of raw customer/provider data. The focused suite is
safe, deterministic, and does not require PostgreSQL, Redis, network access, provider credentials, or
runtime configuration.
