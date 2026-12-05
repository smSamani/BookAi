# ADR-012: WhatsApp Customer Identity and Conversation Bootstrap

- Status: Accepted
- Date: 2026-08-03
- Decision owners: Project maintainers
- Related requirements: Master Plan P4-T05A, P4-T05, P5-T01, P5-T05; R-03, R-04, R-08, R-09, R-11, R-12, R-15, R-18, R-19, R-23, R-24, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent runtime boundary](ADR-003-agent-runtime-boundary.md)
  - [ADR-005: WAHA pilot behind a replaceable WhatsApp adapter](ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-010: Durable inbox, outbox, and idempotency model](ADR-010-inbox-outbox-idempotency.md)
  - [ADR-011: PostgreSQL access and migration approach](ADR-011-postgresql-access-and-migration-approach.md)
  - [Messaging persistence foundation](../messaging-persistence.md)
  - [CONTRACT-001: Normalized inbound message](../contracts/CONTRACT-001-normalized-inbound-message.md)
  - [WhatsApp identity-linking threat analysis](../../security/threat-model/whatsapp-identity-linking.md)
- Supersedes: None
- Superseded by: None

## Context

P4-T02 created the first PostgreSQL messaging persistence foundation, but its current schema requires
every `channel_identities` row and every `conversations` row to reference a customer. The current
repositories enforce the same assumption. P4-T04 only normalizes WAHA WEBJS payloads; it does not create
customers, identities, conversations, messages, or bookings. P4-T05 therefore cannot safely accept a new
direct WhatsApp message without either inventing a customer, trusting uncontrolled provider data, or
silently changing the ownership model.

The current customer table requires non-empty `name` and `phone`; it has no unique phone constraint. The
current application creates customers as part of booking creation, where the booking request supplies the
required customer fields. There is no accepted policy that makes a WhatsApp display name, phone-like
external identifier, tracking reference, message content, or possession of a WAHA session proof of
customer ownership.

An unknown first contact is nevertheless a legitimate product case: a new customer may ask a general
question, begin a booking conversation, or request human help before the Core API has enough trusted
evidence to identify a customer. A shared, recycled, transferred, or stolen channel identity can also
represent someone other than the historical customer associated with it. Group chats add a separate
audience and participant boundary that must not be collapsed into a one-to-one customer conversation.

## Problem

Define a deterministic first-contact policy that allows safe persistence and future WhatsApp booking
onboarding without creating synthetic customers or granting customer-scoped access to an unverified
channel identity. The policy must preserve conversation history, prevent cross-customer takeover, support
human review, and give P4-T05 an implementable path that does not require the ingress worker to infer
identity ownership.

## Decision drivers

- Separate an external channel contact from a verified customer identity.
- Support new-customer WhatsApp conversations without speculative customer records.
- Keep Core API authority and customer-scope authorization intact.
- Make number recycling, shared numbers, stolen sessions, and group chats fail closed for sensitive work.
- Preserve durable messages and auditability through later linking.
- Keep the migration additive and compatible with existing linked rows.
- Permit one customer to have multiple channel identities while preventing one identity from being owned by
  multiple customers.
- Keep the initial pilot small enough to implement behind the existing adapter and repository boundaries.
- Leave consent, retention, erasure, encryption, and customer-facing product copy for the owners who must
  approve them.

## Decision

Select **Option B: allow channel identities and conversations to exist before customer linkage**.

A previously unseen authenticated direct WhatsApp sender is represented as an **unlinked channel
identity**. A direct conversation may be created with a null customer link, and authenticated inbound
messages may be durably associated with that conversation. No provisional or synthetic customer record is
created from a display name, phone-like identifier, tracking reference, or model inference.

Customer linkage is a separate Core API operation that requires explicit approved verification evidence.
For the initial implementation, the accepted evidence mechanisms are:

1. An authenticated website handoff that supplies a server-issued, single-use nonce bound to the intended
   customer and channel identity.
2. A staff-assisted link performed by an individually authenticated, authorized staff member, with a
   durable audit event and conflict checks.

Booking information collected in an unlinked conversation may remain a draft. A booking commit and any
customer-scoped read or write require the same explicit verification boundary. A booking created after
verification may link the identity and relevant active conversation in the same Core API transaction, but
booking creation itself is not proof of ownership unless the approved verification evidence has already
been satisfied.

This ADR does not implement nullable columns, customer linking, website authentication handoff, staff
linking UI, OTP delivery, webhook ingress, or customer creation. Implementation remains pending.

## Accepted identity and conversation lifecycle

The following are conceptual states derived from the customer link and audit history; this ADR does not
authorize new state columns or new conversation status values:

- `unlinked`: `customer_id` is null and no accepted customer-link event exists.
- `linked`: `customer_id` refers to one customer and an accepted verification/link event exists.
- `disputed`: a link or ownership claim is under review; customer-sensitive operations are blocked.
- `revoked`: a previous link is no longer trusted; future messages remain isolated until a new accepted
  link is established.

An unlinked conversation remains attached to its channel identity and retains its message history. A
successful link may make the conversation customer-scoped from that point forward, but it must not rewrite
message provenance or merge records across customers. Relinking to a different customer is never automatic.

## Unknown direct-message behavior

P4-T05 must process an authenticated direct message in this order:

1. Authenticate the connector and verify webhook authenticity before accepting business content.
2. Normalize the channel-neutral event and hash the external sender identity within the WhatsApp channel.
3. Resolve or create one unlinked identity when no linked identity exists.
4. Resolve or create one active direct conversation for that identity, with no customer link when the
   identity is unlinked.
5. Persist the inbound message and inbox record before any queue handoff, using the idempotency rules in
   ADR-010 and the queue rules in ADR-004.
6. Route only permitted unlinked capabilities through the Core API. The Agent must receive an explicit
   unlinked authorization context and must not infer customer scope.

Permitted unlinked behavior is limited to approved general information, public catalog/estimate guidance
through authoritative Core API contracts, beginning a new booking draft, providing contact details, and
requesting human support. A future implementation may choose a narrower allow-list without changing this
ownership decision.

An unlinked identity must not read or change an existing booking, read or write an existing Repair Chat,
view sensitive status history, access staff or internal information, create a production booking, or link
itself to a customer. A tracking reference alone is never ownership proof; public tracking and Repair Chat
verification remain governed by the separate decisions tracked by CTRL-045 and CTRL-048.

## Group-chat policy

Group chats are **unsupported for customer operations in the initial release**. A group chat identifier is
an external chat identity, not a direct customer identity. It must never be merged with an individual
sender identity, a customer record, or a one-to-one conversation.

After connector authentication, ingress may retain a minimal rejected or unsupported event for replay
deduplication and security audit. It must not create a customer, a direct customer conversation, a
customer-scoped message, a booking, an automated customer reply, or a queue job for Agent business
processing. The exact rejected-event status mapping is an implementation detail for P4-T05 and must not
silently turn a group event into a direct conversation.

Group participants may later be supported only through a separate product and security decision. The
initial policy therefore avoids group booking, status access, Repair Chat access, sensitive operations,
and human-takeover linkage.

## Customer-linking policy

### Link operation

The Core API owns the link operation. The operation must atomically lock and validate the channel identity,
the relevant active conversation, and the target customer before setting ownership. Identity and
conversation linkage must be consistent in one transaction; a half-linked identity is invalid.

### Required evidence and actor

Only the two initial mechanisms in the Decision section are accepted: a server-issued authenticated web
handoff nonce, or an authorized staff-assisted operation. WAHA authentication/HMAC proves the connector
request came through the configured channel boundary; it does not prove that the sender owns a telephone
number or a customer account. Display names, raw phone equality, fuzzy matches, tracking codes alone,
message content, and LLM inference are prohibited evidence.

The Agent may request verification or explain that it is pending, but it cannot approve a link. The Core
API must validate the evidence, target customer, channel identity, conversation, expiry, single-use
property, and authorization scope.

### Audit and conflict behavior

Every accepted link must record the internal identity and conversation IDs, target customer ID, evidence
type, actor or service identity, source request/correlation ID, previous and new ownership, and UTC time.
Tokens, raw external IDs, customer PII, and message bodies must not be written to ordinary logs or
observability traces.

An already-linked identity linked to the same customer is an idempotent result. An identity linked to a
different customer is a conflict and must not be reassigned automatically. Multiple historical customers,
recycled numbers, shared household/business numbers, and stolen-session claims require staff review or a
future dispute workflow. Concurrent link attempts must produce one owner, not split ownership.

Unlinking or revoking is a privileged, audited correction operation. It must preserve the channel and
message history, block customer-sensitive actions until the state is resolved, and never silently attach
the history to another customer. Customer merge, identity transfer, and historical-data visibility rules
are separate reviewed workflows; they are not implemented by P4-T05.

## Pre-verification authorization

The Core API and future Tool Gateway must express unlinked scope separately from linked customer scope.
Unlinked scope may include approved public FAQ, catalog/estimate guidance, a new draft, contact details,
and human-support request. It excludes:

- Existing booking reads, edits, cancellation, assignment, or status history.
- Existing Repair Chat reads or writes.
- Any booking commit until verification and required customer fields pass the Core API boundary.
- Customer linking, unlinking, merging, or dispute resolution.
- Staff data, internal notes, provider credentials, or operational controls.
- Any cross-channel customer lookup based only on a phone-like identifier or tracking reference.

The server, not the frontend, Agent, connector, or conversation memory, must enforce these capabilities.
Customer-safe responses must not reveal whether a guessed identity or reference belongs to another
customer.

## Alternatives considered

### Option A - Provisional customer at first direct contact

Create a customer with a provisional lifecycle and link the channel immediately. This preserves the
current non-null foreign keys and allows direct conversation persistence, but it creates durable customer
records before an approved identity or consent decision. It also makes recycled, shared, or stolen numbers
look like customer ownership and requires a merge, cleanup, deletion, and retention model that does not
exist. Rejected for the pilot.

### Option B - Unowned channel identities and conversations

Keep channel contact, conversation, and verified customer concepts separate. Persist an unlinked direct
identity and conversation, then link only after explicit evidence. This supports new-customer onboarding,
human takeover, later official WhatsApp replacement, and safe conversation isolation at the cost of an
additive migration and nullable-aware repository/authorization code. **Selected.**

### Option C - Separate contact or participant entity

Introduce a new participant/contact entity between the channel and customer models. This is the cleanest
long-term model if many channels, shared contacts, or identity claims require independent lifecycles, but
it expands the schema, repositories, migration, and product surface before the WhatsApp pilot is usable.
Deferred as a possible superseding model, not selected for P4-T05.

### Option D - Reject unknown WhatsApp identities

Accept messages only when a channel identity already maps to a customer. This is fail-closed for
ownership, but prevents a new customer from starting a WhatsApp conversation and conflicts with the
intended booking and human-support flow. Rejected for the pilot; sensitive operations still use this
fail-closed posture when an identity is unlinked.

## Option assessment

| Criterion | Option A: provisional customer | Option B: unlinked identity | Option C: participant entity | Option D: reject unknown |
| --- | --- | --- | --- | --- |
| New-customer WhatsApp booking | Immediate draft, risky commit | Draft first, verified commit | Draft first, verified commit | Requires website onboarding |
| Privacy/data minimization | Weak; creates customer early | Strong; stores only channel contact | Strong; separates contact | Strongest, but loses onboarding |
| Consent boundary | Implied too early | Explicit before customer link | Explicit before customer link | No record until known |
| Recycled/shared-number risk | Linked too early | Isolated until evidence | Isolated until evidence | Blocks contact |
| Takeover risk | High without extra state | Contained by link gate | Contained by link gate | Lowest |
| Booking ownership verification | Additional rules required | Explicit gate | Explicit gate | Existing customer only |
| Group-chat behavior | Easy to mis-link | Can reject before link | Can reject before link | Rejects unknown but needs group handling |
| Schema clarity | More lifecycle state | Nullable ownership is explicit | Most explicit, larger model | Current shape retained |
| Migration complexity | New provisional lifecycle | Additive nullability and FK/index work | New entity and broad migration | Lowest |
| Repository complexity | Lifecycle and merge logic | Nullable reads plus link transaction | New repositories and relations | Lowest |
| Official API migration | Adapter independent | Adapter independent | Adapter independent | Requires pre-enrollment |
| Human takeover | Works, with provisional records | Works on unlinked conversation | Works on participant conversation | Only known customers |
| Conversation isolation | Depends on provisional correctness | Identity-scoped before link | Participant-scoped before link | Customer-scoped |
| Auditability | Link may look automatic | Link evidence is explicit | Link evidence is explicit | Rejections auditable |
| Retention | Customer retention applies too early | Unlinked retention can be separate | Participant retention can be separate | Minimal |
| Merge/link workflow | Required early | Required only for verified conflicts | Required as a first-class model | Mostly deferred |
| Erasure | Must delete provisional customer and history | Must erase unlinked identity/history safely | Must erase participant/history safely | Fewer records |
| Existing Repair Chat compatibility | Preserves FK but risks scope | Existing chat stays linked-only | Requires new bridge | Preserves linked-only behavior |
| Safe P4-T05 implementation | Needs lifecycle code first | Additive prerequisite then ingress | Too broad for pilot | Does not support intended flow |
| Avoids destructive future changes | Weak; early fake records | Strong; preserves evidence and history | Strongest but costly | Strong for security, weak for product |

## Consequences

### Positive consequences

- Unknown direct contacts can be persisted without fabricated customers.
- Customer-scoped authorization remains explicit and server-enforced.
- New-customer WhatsApp onboarding and human support remain possible.
- Recycled, shared, transferred, and stolen identities do not automatically inherit historical access.
- Group chats cannot silently leak into individual conversations.
- Linking preserves message history and can be audited and retried safely.
- The adapter remains replaceable because business logic depends on normalized identity context, not WAHA IDs.
- Existing linked customer behavior remains the target compatibility case.

### Negative consequences

- `customer_id` must become nullable for the future messaging path, and every customer-sensitive query must
  handle the unlinked case explicitly.
- A migration and repository correction are required before P4-T05 can be implemented.
- Verification handoff and staff-linking workflows add product and operational work.
- Unlinked message retention, deletion, support response, and abuse handling need explicit policy.
- A customer may need to repeat information after verification because a channel identifier alone is not
  trusted profile data.

### Security implications

- HMAC/API authentication authenticates the connector request, not the customer's ownership of a number.
- All linked customer reads and writes require a non-null, server-validated customer scope.
- External identity hashes are internal lookup material and must not be exposed through public APIs, logs,
  prompts, or traces.
- Identity and conversation links require database locking, uniqueness, conflict handling, and audit
  attribution to prevent races and staff mistakes.
- Unknown contacts remain subject to rate limits, spam controls, payload limits, and connector/session
  security. The policy does not grant an abuse exemption.
- Group messages, tracking references, and display names cannot be used as customer authorization.

### Privacy implications

- An unlinked inbound message still creates durable personal data: a channel identity hash, optional
  protected external identifier, message metadata, and possibly protected/sanitized message text.
- The system must minimize persisted fields and must not create an ordinary customer record before approved
  identity evidence.
- Consent/lawful basis, retention duration, deletion/erasure, encryption at rest, key management, and
  regional/provider requirements remain product, legal, and operations decisions. This ADR makes no legal
  conclusion.
- Linking must not expand visibility beyond the customer-safe projection or expose unrelated historical
  messages.

## Schema implications

The selected direction requires a future **additive migration after `0006_messaging_persistence.sql`**;
that migration is not part of this task and `0006` must not be edited.

The implementation plan is:

1. Make `channel_identities.customer_id` nullable while preserving the existing customer foreign-key
   target and `ON DELETE RESTRICT` behavior for linked records.
2. Make `conversations.customer_id` nullable. Retain the composite identity/customer foreign key for
   linked rows and add a direct `channel_identity_id -> channel_identities(id)` foreign key because SQL
   composite foreign keys do not enforce identity existence when the nullable customer component is null.
3. Keep the unique active/paused conversation index keyed by `channel_identity_id`, so one direct identity
   cannot create concurrent active conversations whether linked or unlinked.
4. Add explicit partial indexes for unlinked identity/conversation lookup without weakening linked-customer
   indexes. Exact index names and query plans belong to the migration task.
5. Preserve all existing linked rows and message/conversation history. Do not rewrite or bulk-reassign
   customer ownership.
6. Keep `messages` customer-neutral through its conversation foreign key; an inbound message may be stored
   in an unlinked conversation, while customer-sensitive message reads still require a linked scope.
7. Keep `inbound_events` able to retain a durable authenticated event without a message when an event is
   rejected before conversation creation. The exact unsupported/group status mapping is implementation work.
8. Keep `verified_at` unset for connector authentication alone. A verified link event must be the only
   initial path that sets customer-link verification metadata.
9. Preserve restrictive deletes. Expiry or erasure of unlinked identities and conversations requires an
   approved retention/deletion policy and a separate implementation task.
10. Add audit attribution for link, dispute, revoke, and future merge actions using the project audit
    boundary; do not invent a tenant model or Agent-specific tables here.

## Repository implications

The future repository correction must remain behind the existing interfaces and direct `pg` boundary:

- **Channel identity repository:** accept an absent `customerId` for creation/resolution, return an
  unlinked domain object, update `last_seen_at`, and provide an explicit transactional link operation.
  Resolve-by-hash must not auto-link or replace an existing owner.
- **Conversation repository:** accept an absent `customerId` for direct first contact, resolve one active
  conversation per channel identity, and reject a supplied customer that conflicts with the identity.
  Link identity and relevant conversation consistently under one transaction.
- **Message repository:** continue to require a conversation, not a customer, for basic durable inbound
  persistence. Customer-sensitive reads and writes must reject an unlinked conversation at the service/API
  boundary.
- **Authorization services and Tool Gateway:** carry explicit linked/unlinked scope and make customer ID
  server-derived. No repository method may treat a tracking reference, phone equality, or model argument as
  a customer link.
- **Concurrency:** first-contact resolution and link operations must use the existing PostgreSQL
  transaction/repository conventions, unique constraints, row locking, and idempotency handling.
- **JSON compatibility:** no flat-file channel identity/customer fallback is authorized. JSON mode must
  continue to fail closed for channel-neutral messaging operations unless a later decision changes that
  boundary.

## Authorization rules

The Core API is the only authority for customer linkage, booking ownership, tracking access, Repair Chat
access, and status/history projections. The frontend, WAHA adapter, Agent, Telegram, and conversation
memory are clients or transport boundaries and may not assign customer ownership.

An unlinked scope is not an anonymous bypass. It is a deliberately narrower scope with public information,
draft, contact, and human-support capabilities only. Any future tool schema must make the scope explicit,
reject customer IDs supplied by the model, and return a safe authorization error without confirming another
customer's existence.

## Migration and rollback considerations

The next migration must be additive, apply cleanly to a database containing existing linked rows, and be
tested against a fresh schema and an upgrade from the current migration version. It must be idempotent
under the repository migration runner and must not edit, delete, or rewrite `0006`.

Before production cutover, the migration requires a dry-run/validation report, a backup, a restore rehearsal,
constraint/index verification, and a rollback or forward-recovery runbook. Reverting application behavior
must not require assigning fake customers; a failed rollout can stop new ingress while preserving existing
linked records and unlinked records for recovery. No production migration, data change, or runtime cutover
was performed by this ADR.

## Validation and enforcement

P4-T05 implementation must prove, with an isolated PostgreSQL target, unlinked identity and conversation
creation, inbound message persistence, linked-row compatibility, explicit linking, conflicting-link
rejection, concurrent link safety, one active conversation per identity, group rejection, and rejection of
customer-sensitive operations without a link. Tests must also preserve existing Repair Chat, booking,
messaging, Redis, and adapter behavior. A future production rollout must add monitoring for unlinked
backlog, link conflicts, rejected groups, abuse rates, and erasure/retention failures.

## Deferred work

- Additive nullable-ownership migration and migration verification.
- Nullable-aware PostgreSQL repository implementation and tests.
- P4-T05 HMAC-verified ingress, deduplication, persistence, and queue handoff.
- Authenticated website handoff and one-time nonce lifecycle.
- Staff-assisted linking permission, UI/CLI, and audit event implementation.
- Customer creation after verified onboarding and the exact required profile fields.
- Customer merge, dispute, relink, revoke, and historical visibility workflows.
- Public tracking and Repair Chat verification decisions (CTRL-045 and CTRL-048).
- Group-chat product policy beyond initial rejection.
- Consent/opt-in copy, lawful basis, data residency, retention, erasure, encryption, key management, and
  operational abuse thresholds.

## Follow-up tasks

- `P4-T05 - Ingress deduplication` (resume only after the additive persistence/repository prerequisite).
- Additive messaging identity migration and nullable repository support.
- P5 customer-scope, booking ownership, and Tool Gateway authorization work.
- P5 public tracking and Repair Chat verification decisions.
- P7 human takeover and escalation integration after the identity boundary is available.
- Security-control verification for link evidence, customer scope, audit attribution, retention, and
  deletion.

## Evidence

- [P4-T02 migration](../../../server/db/migrations/0006_messaging_persistence.sql) currently requires
  non-null customer ownership for channel identities and conversations.
- [PostgreSQL channel identity repository](../../../server/repositories/postgres/postgresChannelIdentityRepository.js)
  currently requires a customer ID and cannot link an unlinked identity.
- [PostgreSQL conversation repository](../../../server/repositories/postgres/postgresConversationRepository.js)
  currently requires a customer ID for creation and active-conversation resolution.
- [Booking repository customer creation](../../../server/repositories/postgres/postgresBookingRepository.js)
  currently creates customers from booking-provided required fields.
- [CONTRACT-001](../contracts/CONTRACT-001-normalized-inbound-message.md) separates connector identities
  from server-generated internal IDs and is updated by this decision for unlinked direct conversations.
- [P4-T04 adapter boundary](../whatsapp-adapter.md) does not create customers, conversations, or bookings.
- [WhatsApp identity-linking threat analysis](../../security/threat-model/whatsapp-identity-linking.md)
  records the focused security and privacy risks.
