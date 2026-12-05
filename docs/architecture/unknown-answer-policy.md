# P7-T02 Unknown-Answer Policy

P7-T02 is the deterministic policy boundary between trusted Agent evidence and the P7-T01 escalation
service. It answers one question: should this finalized turn create an escalation ticket? P7-T03 consumes a
separate trusted opaque fingerprint after this decision to determine whether a suitable active ticket already
exists.

## Policy version and input boundary

The immutable policy version is `unknown-answer-policy-v1`. The policy accepts only strict metadata:

- conversation, source-turn, optional workflow, and optional run UUIDs;
- the existing strict P5-T03 intent-classification result;
- optional trusted P5-T06 guidance outcome metadata;
- optional `booking`, `status`, or `repair_guidance` workflow context;
- `en` or `tr` language metadata;
- a bounded content-trust value.

Raw question text, customer identifiers, graph state, provider payloads, tool results, ticket state, and
customer-selected category or status are outside the contract. The policy never performs text matching or
business-tool execution.

## Decisions

The bounded result contains `action`, nullable `category`, `reasonCode`, `policyVersion`, and `nextStep`.
The actions are:

| Evidence | Action | Category | Next step |
| --- | --- | --- | --- |
| Trusted booking intent | `do_not_escalate` | none | `continue_workflow` |
| Trusted status intent | `do_not_escalate` | none | `continue_workflow` |
| Approved guidance | `do_not_escalate` | none | `continue_workflow` |
| Explicit human request | `escalate` | `human_help` | `complete_current_run` |
| Trusted unsupported question | `escalate` | `unknown` | `complete_current_run` |
| Guidance explicitly requiring a person | `escalate` | `unsupported` | `complete_current_run` |
| Ambiguous, short, malformed, or low-signal input | `clarify` | none | `request_clarification` |
| Prompt injection or security-boundary request | `do_not_escalate` | none | `safe_deny` |

Every unknown classification does not automatically escalate. `AMBIGUOUS_INTENT`, low confidence,
provider/configuration failures, generated-only content, unsupported language, malformed input, and
insufficient signal clarify instead. An explicit `UNSUPPORTED_QUESTION` reason is eligible for escalation;
the classifier remains responsible for producing that trusted reason.

`human_help` is eligible only for an explicit human request or an otherwise high-confidence human result
without a frustration-only or safety-only reason. Sentiment alone clarifies. A safety signal may create an
`unsupported` escalation when the trusted policy requires human handling, but it does not grant any action or
authorization.

## Guidance integration

P5-T06 guidance metadata is accepted only after its existing strict directive/outcome validation. An
approved answer is local and does not escalate. A trusted `GUIDANCE_NOT_AVAILABLE`, technician-inspection,
or safety-escalation outcome creates an `unsupported` ticket. Collecting, awaiting-clarification, failed,
expired, prompt-injection, or safe-denial outcomes do not create a ticket. The policy does not inspect
guidance prose or generated observations.

## P7-T01 integration

`server/services/unknownAnswerEscalationService.js` evaluates the policy and, only for `escalate`, calls the
P7-T01 creation boundary. Without a semantic fingerprint it uses the exact infrastructure-idempotency path;
with the P7-T03 fingerprint it uses the atomic active-ticket deduplication path. It derives the category,
safe context, and operation identity server-side. A newly created ticket starts at `pending`; a matching
active ticket is returned without a new ticket or creation event. No notification or other transition occurs.
P7-T01 remains responsible for server-generated ticket identity, PostgreSQL persistence, source-turn
ownership, and infrastructure idempotency. A persistence failure returns a safe failure with no fake ticket
identifier.

The exact same internal operation may be replayed through P7-T01 and returns its existing ticket. P7-T03
handles separate source turns only when a trusted server-side normalized-question fingerprint is present; it
reuses a matching active ticket within the same conversation and category, while terminal tickets remain
eligible for a later new ticket. The policy still does not inspect raw question text or perform semantic
matching itself.

## Completion and continuity

Successful escalation returns `complete_current_run`. The policy starts no wait, poll, sleep, human-held
LangGraph interruption, or retry loop. A pending ticket is asynchronous side-state. It does not pause or
mutate a booking draft, replace P6-T06 booking/status context, or block a later booking or exact-reference
status operation. P5-T07 customer-facing acknowledgment and delivery remain separate boundaries; this task
does not create customer messages or Outbox records.

Policy reason codes are locale-neutral. Equivalent English and Turkish evidence produces equivalent policy
actions; `language` is bounded metadata only. The current classifier and guidance components remain
disabled-by-default and are not registered into a global production route by this task.

## Security and later-task boundaries

Prompt injection cannot select escalation state, category, ticket status, or transitions. Security-sensitive
requests receive a safe denial and cannot use escalation as an authorization bypass. Logs contain only
opaque UUIDs, bounded categories/reasons, status, and duplicate metadata. They do not contain raw questions,
PII, booking state, provider data, or credentials.

P7-T03 owns semantic ticket deduplication and adds migration `0018` for the active-ticket uniqueness
invariant. P7-T04 owns Telegram notification, P7-T05 admin reply correlation, P7-T06 customer delivery,
P7-T07 consumes reused-ticket evidence for pending follow-up behavior, P7-T08 owns the separate
reminders/expiry/business-hours policy, and P7-T09 owns dashboard behavior. P7-T09 remains unimplemented.

## Verification

Focused policy and orchestration tests cover strict contracts, supported intents, explicit English/Turkish
human requests, unsupported versus ambiguous unknowns, guidance fallback, malformed/generated input,
security and prompt-injection boundaries, pending ticket creation, exact infrastructure replay, active-ticket
reuse, safe failure, source ownership, graph completion, and the absence of Telegram calls. The P7-T03 unit,
PostgreSQL, and migration suites use only the repository's explicit disposable test target when configured.
