# CONTRACT-006: Escalation Ticket State Machine

- Status: Accepted conceptual contract
- Implementation: Pending
- Date: 2026-08-02
- Owners: Application escalation-ticket domain
- Consumers: Agent runtime, Telegram adapter, Core API, outbox dispatcher, AI Operations
- Related ADRs:
  - [ADR-001: PostgreSQL durable persistence](../decisions/ADR-001-postgresql-durable-persistence.md)
  - [ADR-006: Telegram escalation tickets](../decisions/ADR-006-telegram-escalation-ticket-workflow.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-04, R-08, R-09, R-11, R-12, R-13, R-15, R-18, R-19, R-23, R-24, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; Phase 7 escalation lifecycle

## Purpose

Define the durable lifecycle for unknown-answer escalation. Runtime implementation is pending.

## Ownership and authority

The application escalation-ticket record stored in PostgreSQL owns escalation state. Telegram is a
notification and reply channel, not the authoritative ticket store.

## Trust boundary

Customer questions are untrusted until normalized and deduplicated. Telegram reply metadata is
correlation evidence, not state authority. Only allow-listed admins may answer. Agent runs must not wait
open for hours.

## Contract shape

```ts
interface EscalationTicketV1 {
  version: 1;
  id: string;
  conversationId: string;
  customerId: string;
  sourceMessageId: string;
  status: "pending" | "notified" | "answered" | "delivered" | "expired" | "closed";
  category?: string;
  priority?: string;
  question: {
    protectedTextReference: string;
    sanitizedSummary: string;
    normalizedFingerprint: string;
  };
  telegram?: {
    chatIdProtected?: string;
    messageId?: string;
    notifiedAt?: string;
  };
  answer?: {
    protectedTextReference?: string;
    sanitizedSummary?: string;
    answeredByAdminId?: string;
    answerVersion?: number;
    answeredAt?: string;
  };
  delivery?: {
    outboundMessageId?: string;
    deliveredAt?: string;
  };
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  closedAt?: string;
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `id` | Server-generated | Server-generated trusted | internal | Authoritative ticket ID. |
| `conversationId` | Required | Server-generated trusted | internal | Opaque internal conversation ID. |
| `customerId` | Required | Server-generated trusted | internal | Internal customer ID. |
| `sourceMessageId` | Required | Server-generated trusted | internal | Normalized inbound message ID. |
| `status` | Required | Server-generated trusted | internal | Ticket lifecycle, not delivery status. |
| `category` / `priority` | Optional | Staff/system-derived | internal | Exact taxonomy deferred. |
| `question` | Required | Mixed | personal/sensitive/internal | Protected text plus sanitized summary/fingerprint. |
| `telegram` | Optional | Connector/admin metadata | sensitive/internal | Protected chat ID; correlation only. |
| `answer` | Optional until answered | Staff-provided authenticated | personal/sensitive/internal | Protected answer plus sanitized summary. |
| `delivery` | Optional until queued/delivered | Outbox-derived trusted | internal | Delivery reference only. |
| timestamps | Required/optional | Server-generated trusted | internal | ISO 8601 UTC timestamps. |

## Required validation

- Enforce one active ticket per normalized question and conversation within the configured window.
- Deduplicate Telegram update IDs.
- Accept answers only from allow-listed admins/chats.
- Validate state transitions.
- Require protected references for question and answer text.
- Keep sanitized summaries suitable for operations views.

## Lifecycle and state rules

Permitted transitions:

```text
pending -> notified
pending -> expired
pending -> closed
notified -> answered
notified -> expired
notified -> closed
answered -> delivered
answered -> closed
delivered -> closed
expired -> closed
```

Not permitted without an explicit reopen operation:

```text
answered -> pending
delivered -> pending
closed -> pending
expired -> pending
```

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> notified
  pending --> expired
  pending --> closed
  notified --> answered
  notified --> expired
  notified --> closed
  answered --> delivered
  answered --> closed
  delivered --> closed
  expired --> closed
  closed --> [*]
```

Ticket creation ends the current Agent run normally after customer acknowledgement. Admin response starts
a new asynchronous workflow.

## Privacy and data classification

Protected question and answer text is `personal` or `sensitive`. Sanitized summaries are `internal` and
may be `customer-safe` only after review. Telegram chat IDs are `sensitive`. Ticket IDs and state are
`internal`.

## Idempotency and correlation

One active ticket exists per normalized question and conversation within a configured dedupe window.
Repeated follow-ups attach to the existing ticket and do not send repeated Telegram notifications by
default. One accepted answer version creates at most one customer delivery through the outbox. Internal
ticket ID remains authoritative.

## Compatibility and versioning

This contract is `version: 1`. Adding optional metadata is compatible. Changing terminal-state behavior,
reopen rules, answer idempotency, or Telegram authority is breaking.

## Invalid examples

- A LangGraph run remains interrupted indefinitely while waiting for an admin.
- Telegram message ID is treated as the ticket ID.
- A follow-up customer message creates repeated Telegram notifications for the same question.
- Ticket `status: "delivered"` is used to mean the outbound adapter read receipt arrived.

## Valid example

```json
{
  "version": 1,
  "id": "esc_01K0EXAMPLE0001",
  "conversationId": "conv_01K0EXAMPLE0001",
  "customerId": "cus_01K0EXAMPLE0001",
  "sourceMessageId": "msg_01K0EXAMPLE0005",
  "status": "notified",
  "question": {
    "protectedTextReference": "protected://questions/esc_01K0EXAMPLE0001",
    "sanitizedSummary": "Customer asks whether a fictional accessory repair is supported.",
    "normalizedFingerprint": "sha256-fictional-fingerprint"
  },
  "telegram": {
    "chatIdProtected": "protected://telegram/chats/admin-main",
    "messageId": "tg-fictional-100",
    "notifiedAt": "2026-08-02T00:40:00Z"
  },
  "createdAt": "2026-08-02T00:39:30Z",
  "updatedAt": "2026-08-02T00:40:00Z",
  "expiresAt": "2026-08-04T00:39:30Z"
}
```

## Failure behavior

Notification failures preserve the ticket and retry through queue/outbox workflows. Admin reply
correlation failures are rejected or routed for manual inspection. Expired tickets remain auditable and
do not disappear.

## Deferred decisions

- One admin versus group.
- Telegram topics.
- Ticket categories.
- Priority rules.
- SLA and business hours.
- Reminder policy.
- Expiration duration.
- Claim workflow.
- Reopen workflow.
- Human takeover integration.
- Final localized copy.
- Whether unanswered tickets become staff dashboard tasks.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- P4-T07 -- Telegram bot skeleton.
- Phase 7 escalation ticket lifecycle.
- Telegram reply correlation.
- Pending follow-up behavior.
- Admin-answer delivery.
- AI Operations escalation queue.
- Human takeover.

## Evidence

- [ADR-006](../decisions/ADR-006-telegram-escalation-ticket-workflow.md) selects durable application
  tickets with Telegram as non-authoritative notification/reply channel.
- [ADR-007](../decisions/ADR-007-explicit-langgraph-stategraph.md) requires long-running admin waits not
  to hold a graph run open.
- [ADR-010](../decisions/ADR-010-inbox-outbox-idempotency.md) requires admin-answer delivery idempotency.
