# P7-T07 Pending Escalation Follow-up

P7-T07 handles the customer-facing interpretation of an existing escalation ticket when a later
escalation-worthy turn reuses that ticket. It is a read-only response decision. It does not create a
ticket, re-run semantic matching, notify Telegram, accept an administrator answer, or deliver an answer.

## Responsibility boundary

```text
P7-T02 escalation decision
    -> P7-T03 create-or-reuse result
    -> P7-T07 server-owned lifecycle read
    -> fixed EN/TR response directive
    -> existing customer-response renderer and Outbox boundary
```

P7-T03 remains the only semantic deduplication boundary. P7-T07 runs only when the validated result says
`policy.action = escalate`, `created = false`, `deduplicated = true`, and the server returned a duplicate
ticket projection. An open ticket by itself never hijacks booking, status, guidance, or another unrelated
turn. A newly created ticket receives no pending-follow-up directive.

## Contract

The shared `escalation-follow-up-v1` contract accepts only:

- the trusted conversation ID and normalized source-turn ID;
- the current authoritative `en` or `tr` locale;
- the validated P7-T03 result.

It rejects raw customer text, caller-selected ticket state, caller-selected response text, arbitrary
workflow fields, provider identifiers, and prototype-pollution keys. The server follow-up service reloads
the ticket through the conversation-scoped P7-T01 service before creating a directive. The directive keeps
the ticket UUID as internal metadata and never places it in customer text.

An active directive contains the ticket state, state version, response key, locale, and schema version. It
has no answer text and no notification or delivery command. The response helper converts it into the
existing `customerResponseFlow` request with `workflowType = escalation_follow_up`; the existing response
renderer, PostgreSQL Outbox, and outbound dispatcher remain the delivery boundary.

## Lifecycle behavior

| Ticket state | Follow-up result | Customer-facing behavior |
| --- | --- | --- |
| `pending` | `pending_follow_up` / `ESCALATION_PENDING_PROCESSING` | Say the question is being processed for support follow-up. Do not claim an administrator has seen it. |
| `notified` | `pending_follow_up` / `ESCALATION_PENDING_ADMIN` | Say the question was sent to the support team and is awaiting a response. Do not promise timing or claim it was read. |
| `answered` | `answer_delivery_in_progress` / `ESCALATION_ANSWER_PROCESSING` | Say an update was received and is being prepared. P7-T06 owns delivery. |
| `delivery_pending` | `answer_delivery_in_progress` / `ESCALATION_ANSWER_DELIVERY_PENDING` | Say the support update is being delivered. P7-T07 creates no Outbox row. |
| `completed` | no follow-up | Do not treat the ticket as active. P7-T03 terminal behavior remains authoritative. |
| `cancelled` | no follow-up | Do not revive the ticket. A later eligible question follows P7-T03 terminal-release behavior. |
| `expired` | no follow-up | Do not revive the ticket. P7-T08 has made the terminal expiry decision. |
| `failed` | no follow-up | P7-T03 does not consider `failed` an active deduplication state; future retry semantics remain outside P7-T07. |

The lifecycle read is a server-owned snapshot. An administrator answer or delivery completion may race with
the read; either a valid snapshot response or a no-follow-up terminal response is safe. P7-T07 never moves a
ticket backwards, increments `stateVersion`, changes a fingerprint, resets notification work, or creates a
second answer/delivery operation.

## Fixed localized responses

The response template registry contains the same four approved keys in both supported locales:

- `ESCALATION_PENDING_PROCESSING`
- `ESCALATION_PENDING_ADMIN`
- `ESCALATION_ANSWER_PROCESSING`
- `ESCALATION_ANSWER_DELIVERY_PENDING`

The English pending-admin meaning is: the question was sent to the support team, the response is pending,
and the customer does not need to send it again. The Turkish template has the same meaning. The processing
and delivery templates do not claim that an administrator has answered unless P7-T05/P7-T06 state proves
that an answer exists. No template includes a duration, business-hours phrase, SLA, or ticket UUID. No
dynamic translation or LLM is used.

## Continuation and idempotency

Booking and status workflows continue normally while an escalation exists. A booking turn or exact status
reference is not converted into a follow-up unless P7-T02 and P7-T03 independently classify and reuse it.
Different unsupported questions remain separate P7-T03 decisions. Fragmentation and turn assembly remain
owned by the existing Phase 4/P5 boundaries; P7-T07 does not answer individual fragments before assembly.

The response request uses the existing deterministic customer-response idempotency key. Replaying the same
normalized turn therefore reuses the same logical response and cannot create a second durable Outbox intent.
Concurrent follow-ups may produce separate responses for separate turns, but they cannot mutate the ticket or
create another notification. P7-T04 remains the only initial Telegram notification boundary, and it runs
only for a newly created ticket.

## Scope limits and security

P7-T07 does not add reminders, follow-up throttling, expiry timers, business-hours rules, SLA countdowns,
dashboard views, staff counters, human takeover, Telegram calls, WhatsApp calls, or migrations. P7-T08 owns
the separate reminder/expiry/business-hours policy and P7-T09 owns dashboard behavior.

Safe logs may contain opaque ticket, conversation, and source-turn IDs, lifecycle state/version, response
key, locale, and a bounded decision code. They must not contain customer questions, admin answers, phone,
email, address, postcode, WhatsApp recipients, Telegram IDs, raw ticket state, or provider payloads. Customer
input cannot choose lifecycle state, force a new ticket, or claim that an answer exists.

## Evidence

Focused unit coverage verifies strict contracts, all lifecycle mappings, EN/TR parity, pending/admin/delivery
wording, terminal and failed handling, replay idempotency, cross-conversation rejection, and the absence of
lifecycle mutation. PostgreSQL coverage verifies real P7-T03 reuse, restart-safe lifecycle reads, state
version preservation, locale projection, and conversation ownership. Existing P7-T01 through P7-T06 and
Phase 6 suites remain regression gates. P7-T08 is implemented as a separate time-policy boundary; P7-T09
remains unimplemented.
