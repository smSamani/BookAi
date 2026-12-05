# WhatsApp Identity Linking Threat Analysis

Status: Accepted architectural analysis; P4-T05 ingress controls implemented, identity linking and lifecycle controls pending

This focused analysis records the security and privacy consequences of [ADR-012](../../architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md).
It applies to the implemented authenticated WAHA pilot ingress and to any later replaceable WhatsApp
connector. It does not claim that customer linking, encryption, retention automation, or customer
authentication exists in the current runtime.

## Security boundary

The connector can authenticate a provider event and supply an external sender/chat identifier. It cannot
prove that the sender owns a telephone number, owns an iFixNow customer account, or is authorized to view a
historical booking. A channel identity, an internal conversation, and a verified customer are separate
objects. Only the Core API can establish customer scope, and it must do so from explicit verification
evidence or an audited staff action.

The accepted first-contact policy is:

- A new direct sender may be stored as an unlinked identity and may have an unlinked conversation.
- No provisional or synthetic customer is created from a display name, phone-like identifier, tracking
  reference, message content, or model inference.
- A customer link requires an authenticated website handoff nonce or an individually authenticated and
  authorized staff-assisted action.
- Group chats are rejected from customer operations and are never merged with individual identities.
- HMAC/connector authentication is not customer ownership verification.

This analysis uses local `WID-*` risk IDs for the identity-linking decision. Existing cross-cutting threat
and control IDs remain authoritative in [the threat register](threat-register.md) and [the control
roadmap](security-control-roadmap.md); the local IDs avoid changing the baseline register counts in a
documentation-only prerequisite task.

## Focused risk register

| ID | Threat | Impact and exposure | Accepted mitigation | Status / owner |
| --- | --- | --- | --- | --- |
| WID-001 | Number recycling or SIM reassignment | A new person may control a number previously used by a customer and appear to inherit history. | Do not auto-link; require explicit verification; conflict and review on existing ownership; keep customer-sensitive operations blocked while unlinked. | Accepted direction; Core API/Product |
| WID-002 | Shared household or business number | Several people may use one WhatsApp identity, so channel possession is not a unique customer identity. | One external identity has at most one current customer owner; no automatic reassignment; use staff-reviewed dispute/link flow. | Accepted direction; Core API/Staff |
| WID-003 | Stolen WhatsApp session | A compromised WAHA session could submit plausible inbound messages or receive responses. | Private WAHA, strong connector credentials, verified raw-body HMAC, session monitoring, adapter isolation, protected direct-recipient targets, minimal unlinked scope, and future outbox retention. | Ingress authenticity and target protection implemented; Platform/Messaging |
| WID-004 | Group-chat leakage | A group message or participant could be treated as a direct customer conversation and expose replies or history. | Reject groups from customer operations; retain only a processed inbox event; do not create a direct conversation or customer; never merge group and individual IDs. | P4-T05 implemented; Messaging |
| WID-005 | Tracking-code disclosure | A guessed or forwarded reference could be used to claim booking ownership. | Tracking references alone never link identities or authorize sensitive reads; follow the separate public tracking verification decision. | Blocked by separate policy; Core API/Product |
| WID-006 | Cross-customer identity linkage | A link race, mismatch, or operator error could attach a sender to the wrong customer. | Transactional link operation, row locks, unique identity ownership, conflict result, server-derived scope, and audit attribution. | Implementation pending; Core API |
| WID-007 | Duplicate first-contact or link race | Concurrent webhooks or link attempts could create multiple active conversations or split ownership. | Database uniqueness, idempotent event keys, one active conversation per identity, transaction-scoped message locking, ownership conflict checks, and isolated concurrency tests. | Ingress/first-contact controls implemented; link lifecycle pending |
| WID-008 | Malicious display name or message content | Untrusted text could influence matching, authorization, prompts, or staff decisions. | Treat all connector fields as untrusted metadata; never match or link by display name, message content, fuzzy inference, or LLM output. | Accepted direction; Messaging/Agent |
| WID-009 | Identity-hash enumeration or leakage | Deterministic external-identity hashes could become an oracle or be exposed in logs, APIs, prompts, or traces. | Keep hashes internal, expose no lookup endpoint, restrict projections, redact logs/traces, protect optional raw IDs, and rate-limit lookups. | Implementation pending; Core API/Platform |
| WID-010 | Staff mis-linking | An authorized operator could select the wrong customer or link without sufficient evidence. | Individual staff identity, scoped permission, confirmation/review, immutable audit attribution, conflict checks, and no bulk auto-linking. | Accepted direction; Auth/Core API |
| WID-011 | Customer merge mistake | Merging a shared/recycled identity could expose historical messages or booking data. | No automatic merge or relink; preserve history and provenance; require a separate reviewed merge workflow and customer-safe projections. | Deferred decision; Product/Core API |
| WID-012 | Unlink/relink ambiguity | A revoked or disputed link could continue granting access or silently move history. | Represent dispute/revocation through an audited workflow, block sensitive operations while unresolved, and never silently reassign history. | Implementation pending; Core API/Staff |
| WID-013 | Retention of unlinked contacts | Unknown contacts and messages may remain as personal data without an approved lifecycle. | Persist minimum fields, protect message/raw-ID fields, record retention/deletion as an explicit product/legal decision, and provide expiry/erasure before production. | Blocked by policy; Product/Legal/Platform |
| WID-014 | Spam and abuse from unknown identities | An attacker could flood unlinked conversations or cause expensive Agent/outbox work. | Connector and endpoint rate limits, payload limits, allow-listed unlinked tools, bounded queue work, dedupe, abuse monitoring, and no sensitive automation. | Implementation pending; Messaging/Platform |

## Required controls and evidence

The implementation maps the policy to the existing control roadmap. P4-T05 now provides the first ingress
controls, but this document is not a claim that customer verification or full lifecycle protection is complete:

- `CTRL-020` and `CTRL-021`: verify connector/webhook authenticity and replay protection before accepting
  direct messages.
- `CTRL-023`, `CTRL-024`, and `CTRL-026`: persist and deduplicate events/messages before queue work and
  make link and side-effect operations idempotent.
- `CTRL-027` and `CTRL-028`: preserve per-conversation ordering and safe ownership-token locking.
- `CTRL-034` through `CTRL-037`: protect the WAHA network/session boundary and monitor connector health.
- `CTRL-042`, `CTRL-047`, and `CTRL-049`: enforce customer scope, opaque internal IDs, attribution, and
  conversation isolation.
- `CTRL-045` and `CTRL-048`: keep tracking and Repair Chat verification separate from channel possession.
- `CTRL-054`, `CTRL-058`, `CTRL-059`, and `CTRL-061`: minimize staff/customer projections and resolve
  deletion, retention, and product/legal policy before production.

Required evidence for P4-T05 and the additive persistence prerequisite includes:

1. An unlinked direct identity and conversation can be created without a customer row.
2. An inbound message can be persisted in that unlinked conversation without widening customer reads.
3. Existing linked identity/conversation behavior remains unchanged.
4. An explicit link succeeds once, is idempotent for the same owner, and conflicts for a different owner.
5. Concurrent first contacts create one active conversation, and concurrent links do not split ownership.

P4-T05 evidence additionally covers exact raw-body HMAC verification, missing/invalid/conflicting header
rejection, event-hash conflict handling, session-status isolation, group-event isolation, JSON fail-closed
behavior, and transaction rollback. The test fixtures are synthetic and no real WhatsApp account or traffic
is used. Customer linking, authorization scopes, retention, erasure, encryption, and production registration
remain separate controls.
6. Group events do not create a customer, direct conversation, customer-scoped message, booking, or Agent
   business job.
7. Customer-sensitive repository/service operations reject unlinked scope.
8. Link/revoke/dispute actions carry actor, evidence type, internal IDs, and correlation in audit records
   without raw identifiers or message bodies.

## Privacy and data protection

An unlinked inbound contact is still durable personal data. The minimum planned record is a channel-scoped
external identity hash, an authenticated-encrypted direct WhatsApp recipient target when a valid direct
event provides one, server timestamps, bounded channel metadata, and the protected/sanitized message fields
needed for the approved workflow. Raw connector payloads, raw identifiers, credentials, and unrestricted
message text must not enter logs, OKF, prompts, or third-party traces. The legacy
`external_user_id_protected` column is not the recipient-target encryption store.

The project has not approved a lawful basis, consent/opt-in copy, retention period, deletion/erasure
workflow, external key-management platform, data residency, or provider-specific privacy terms here. The
implemented recipient-target envelope uses application-injected AES-256-GCM, but production key rotation,
backup handling, erasure semantics, and operational ownership remain open. Those are product, legal, and
operations decisions. Before production, the system must be able to expire or erase an unlinked identity
and its related messages according to the approved policy, and it must define how a later customer link
changes visibility and retention without exposing unrelated history.

## Deferred security decisions

- Exact evidence protocol and authenticated website handoff implementation.
- Staff link permission, review threshold, and dispute/revoke workflow.
- Whether a future customer-authenticated one-time code is added as a third approved mechanism.
- Customer merge and identity-transfer rules for shared or recycled numbers.
- Group-chat handling beyond initial rejection.
- Retention, deletion, erasure, key rotation/management operations, consent, and lawful-basis approval.
- Abuse thresholds, unknown-contact response budgets, and operational alerts.

## Evidence

- [ADR-012](../../architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
  selects the unlinked-first policy and defines the initial linking evidence.
- [CONTRACT-001](../../architecture/contracts/CONTRACT-001-normalized-inbound-message.md) keeps external
  identity separate from optional customer scope and internal conversation IDs.
- [Messaging persistence foundation](../../architecture/messaging-persistence.md) records the nullable
  ownership migration, repository behavior, and persist-first ingress boundary.
- [Outbox delivery-safety prerequisites](../../architecture/outbox-delivery-safety.md) records the separate
  deterministic identity hash, authenticated recipient-target envelope, and non-blocking stale-lease
  policy. It does not implement outbound delivery.
- Existing baseline risks include forged/replayed webhooks (THR-025), cross-conversation ordering and
  scope (THR-027, THR-033, THR-037), WAHA session exposure (THR-029), tracking verification (THR-059),
  PII/log leakage (THR-044, THR-062), and retention/deletion (THR-058).
