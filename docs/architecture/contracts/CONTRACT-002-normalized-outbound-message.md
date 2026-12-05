# CONTRACT-002: Normalized Outbound Message

- Status: Accepted conceptual contract
- Implementation: Pending
- Date: 2026-08-02
- Owners: Application outbox
- Consumers: Agent runtime, Core API, outbox dispatcher, WhatsApp adapter, Telegram adapter, AI Operations
- Related ADRs:
  - [ADR-004: Redis and BullMQ asynchronous processing](../decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-005: WAHA WhatsApp adapter pilot](../decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-006: Telegram escalation tickets](../decisions/ADR-006-telegram-escalation-ticket-workflow.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-03, R-04, R-08, R-09, R-11, R-12, R-13, R-15, R-18, R-19, R-23, R-24, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; P4-T06 -- Outbox dispatcher

## Purpose

Define the channel-neutral message record that must be persisted before any customer or admin-facing
channel delivery attempt. Runtime implementation is pending.

## Ownership and authority

The application outbox owns this contract. Graph nodes, Core API operations, and admin-answer workflows
may request an outbound response, but the persisted outbox record is the authority for delivery attempts.
Connectors report delivery evidence; they do not own business state.

## Trust boundary

Message body, recipient identity, purpose, and idempotency are generated or approved by application
logic before dispatch. Connector delivery receipts are untrusted until normalized. Graph nodes must not
send directly to WhatsApp or Telegram.

## Contract shape

```ts
interface NormalizedOutboundMessageV1 {
  version: 1;
  internalMessageId: string;
  conversationId: string;
  recipientChannelIdentityId: string;
  channel: "whatsapp" | "telegram" | "web";
  contentType: "text" | "image" | "document" | "system";
  content: {
    text?: string;
    mediaReferenceId?: string;
    filename?: string;
    mimeType?: string;
  };
  messagePurpose:
    | "agent_reply"
    | "booking_confirmation"
    | "status_response"
    | "escalation_acknowledgement"
    | "admin_answer"
    | "staff_message"
    | "system_notice";
  replyContext?: {
    inboundMessageId?: string;
    externalMessageId?: string;
  };
  correlation: {
    requestId: string;
    agentRunId?: string;
    escalationTicketId?: string;
    logicalResponseId: string;
    idempotencyKey: string;
  };
  delivery: {
    status: "pending" | "processing" | "sent" | "delivered" | "read" | "failed" | "dead_letter";
    availableAt: string;
    attemptCount: number;
  };
  createdAt: string;
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `internalMessageId` | Server-generated | Server-generated trusted | internal | Outbound message ID, distinct from inbound IDs. |
| `conversationId` | Required | Server-generated trusted | internal | Opaque application conversation ID. |
| `recipientChannelIdentityId` | Required | Server-derived trusted | personal | Internal reference to a channel identity. |
| `channel` | Required | Server-derived trusted | internal | Selects adapter family. |
| `contentType` | Required | Server-generated trusted | customer-safe | Controls validation of `content`. |
| `content` | Required | Server-generated or staff-provided authenticated | customer-safe/personal | Text/media references only. |
| `messagePurpose` | Required | Server-generated trusted | internal | Used for policy, audit, and analytics. |
| `replyContext` | Optional | Mixed | internal | Correlates to inbound context without becoming authority. |
| `correlation` | Required | Server-generated trusted | internal | Carries request, run, ticket, logical response, and idempotency. |
| `delivery` | Required | Operational metadata | internal | Delivery lifecycle, not ticket/booking state. |
| `createdAt` | Server-generated | Server-generated trusted | internal | ISO 8601 UTC timestamp. |

## Required validation

- Require an internal conversation and recipient channel identity.
- Require `text` for text messages and `mediaReferenceId` for media messages.
- Validate message purpose against the allow-list.
- Enforce content safety, localization policy, and customer-safe projection before persistence.
- Require idempotency for every logical response.
- Reject connector-specific payload fields outside the adapter.

## Lifecycle and state rules

Outbound messages are created as `pending`, claimed as `processing`, and then transition to delivery
states reported by the dispatcher/adapter. `sent`, `delivered`, and `read` are delivery states only.
`failed` may retry; `dead_letter` requires manual or operational handling. Unsupported receipt
capabilities must not be fabricated.

## Privacy and data classification

Outbound text may be `customer-safe`, `personal`, or `sensitive` depending on content. Media references
are `personal` or `sensitive`. Delivery metadata is `internal`. Secrets must never be embedded in
content, correlation, or adapter payloads.

## Idempotency and correlation

One logical Agent response or admin answer version may create at most one outbound message. A typical key
is `outbound:{conversation_id}:{logical_response_id}`. `agentRunId`, queue job ID, outbox message ID,
conversation ID, ticket ID, booking ID, and request ID remain separate concepts.

## Compatibility and versioning

This contract is `version: 1`. Additive optional content metadata is compatible. Changing delivery
semantics, message-purpose meanings, idempotency behavior, or direct-send prohibitions is breaking.

## Invalid examples

- A graph node calls WAHA directly without creating an outbox record.
- `delivery.status: "delivered"` used to mean an escalation ticket was answered.
- A retry creates a second booking confirmation for the same logical response.
- Connector-specific send payload fields become part of the Agent output contract.

## Valid example

```json
{
  "version": 1,
  "internalMessageId": "out_01K0EXAMPLE0001",
  "conversationId": "conv_01K0EXAMPLE0001",
  "recipientChannelIdentityId": "chid_01K0EXAMPLE0001",
  "channel": "whatsapp",
  "contentType": "text",
  "content": {
    "text": "Your booking request has been received. Your reference is ATA-20260802-FICTION."
  },
  "messagePurpose": "booking_confirmation",
  "correlation": {
    "requestId": "req_01K0EXAMPLE0002",
    "agentRunId": "run_01K0EXAMPLE0001",
    "logicalResponseId": "booking-confirmation-draft-42-v3",
    "idempotencyKey": "outbound:conv_01K0EXAMPLE0001:booking-confirmation-draft-42-v3"
  },
  "delivery": {
    "status": "pending",
    "availableAt": "2026-08-02T00:12:00Z",
    "attemptCount": 0
  },
  "createdAt": "2026-08-02T00:12:00Z"
}
```

## Failure behavior

Transient connector errors retry with backoff. Permanent errors become inspectable dead-letter records.
Uncertain send outcomes require reconciliation before retrying a side effect. Connector disconnection
must not lose outbound records.

## Deferred decisions

- Exact outbox schema.
- Delivery receipt mapping by connector.
- Retry counts and backoff.
- Dead-letter retention and replay UI.
- Media outbox model.
- Localization and template strategy.
- Receipt support for future connectors.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- P4-T02 -- Messaging database tables.
- P4-T06 -- Outbox dispatcher.
- P4-T08 -- Conversation ordering.
- Phase 7 admin-answer delivery.
- AI Operations dead-letter views.

## Evidence

- [ADR-007](../decisions/ADR-007-explicit-langgraph-stategraph.md) prohibits graph nodes from sending
  directly to WhatsApp or Telegram.
- [ADR-010](../decisions/ADR-010-inbox-outbox-idempotency.md) requires every outbound customer message to
  be written to an outbox before delivery.
- [P0-T01 audit](../current-system-baseline-audit.md) records that no outbox or dispatcher exists today.
