---
type: concept
description: P5-T05 deterministic status lookup subgraph over finalized turns and the customer-safe Tool Gateway boundary.
generated:
  by: codex/gpt-5
  at: 2026-08-06T19:44:31Z
status: stable
stale_after: 2026-11-04
sources:
  - resource: ../../../agent/src/status/workflow.js
    role: implementation
  - resource: ../../../agent/src/status/input.js
    role: implementation
  - resource: ../../../agent/src/status/state.js
    role: implementation
  - resource: ../../../agent/src/status/config.js
    role: implementation
  - resource: ../../../shared/contracts/statusConversation.js
    role: contract
  - resource: ../../../shared/contracts/agentTools.js
    role: public-status-contract
  - resource: ../../../docs/architecture/status-conversation-flow.md
    role: architecture
  - resource: ../../../agent/tests/status-flow.test.js
    role: verification
  - resource: ../../../agent/tests/status-flow-postgres.integration.test.js
    role: verification
---

# Status Conversation Flow

P5-T05 adds a deterministic, disabled-by-default status subgraph. It consumes finalized `NormalizedTurn`
input only after trusted `status` intent or explicit internal invocation. Production routing and customer
channel response generation remain pending.

## Current status

The flow supports strict collecting, reference clarification, lookup, completion, not-verified,
cancellation, failure, and expiry states. `awaiting_verification` is represented for lifecycle completeness
but is not reachable because the current authoritative `publicStatusRequestSchema` accepts only a booking
reference. No verification value is invented locally.

The parser accepts only customer-authored text and selected media captions, and only exact
`ATA-YYYYMMDD-ABC123` references. It does not search by name, prefix, fuzzy text, raw provider identifier,
or conversation history. Generated transcripts and image descriptions cannot establish a reference.

## Authority and security

The flow calls only `get_public_status` through the fixed Tool Gateway. The Core API remains authoritative
for reference validation and status projection. The flow has no direct Core API client, repository,
PostgreSQL business access, staff access, status mutation, Outbox, or channel-send behavior.

The public directive contains opaque workflow/conversation IDs and, only for a found result, the existing
`publicStatusResultSchema` projection. It omits references and does not return the result boolean for
not-verified outcomes. Internal checkpoint state stores the exact reference only as the bounded lookup input
plus a one-way fingerprint; no phone, email, address, postcode, provider payload, token, secret, or staff
data is accepted.

## Persistence and operations

The status checkpoint namespace is `ifixnow.status.v1`, separate from foundation and booking namespaces.
PostgreSQL checkpoint setup is explicit and no business migration is required. Duplicate normalized turns
are no-ops, completed workflows are immutable on resume, and a new explicit start may create a new workflow
after a terminal result. Read failures are bounded and require an explicit later retry; expiry is persisted.

The flow is configured through bounded `STATUS_FLOW_*` variables and is disabled by default. It produces
internal response directives only. The separate P5-T07 response boundary can render its public projection
and enumeration-safe directives, but is not registered here or in global routing. Global production
routing, response activation, public tracking verification policy, status mutation, WhatsApp/Telegram
sending, repair guidance, and escalation remain implementation-pending work.
