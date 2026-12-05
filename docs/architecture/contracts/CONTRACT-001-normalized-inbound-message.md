# CONTRACT-001: Normalized Inbound Message

- Status: Accepted conceptual contract
- Implementation: Partial — authenticated WAHA persistence is implemented; queue/Agent handoff remains pending
- Date: 2026-08-02
- Owners: Messaging ingress / channel normalization boundary
- Consumers: WhatsApp adapter, Telegram adapter, inbox, Agent worker, AI Operations, audit tooling
- Related ADRs:
  - [ADR-003: Agent runtime boundary](../decisions/ADR-003-agent-runtime-boundary.md)
  - [ADR-004: Redis and BullMQ asynchronous processing](../decisions/ADR-004-redis-bullmq-asynchronous-processing.md)
  - [ADR-005: WAHA WhatsApp adapter pilot](../decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
  - [ADR-012: WhatsApp customer identity and conversation bootstrap](../decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
- Related requirements: Master Plan R-03, R-04, R-08, R-09, R-11, R-12, R-15, R-18, R-19, R-23, R-24, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; P4 messaging ingress and deduplication

## Purpose

Define the channel-neutral shape for customer or admin events accepted from WhatsApp, Telegram, web, or a
future connector before Agent processing. P4-T05 implements the authenticated WAHA persistence boundary;
Telegram, queue, and Agent processing remain pending.

For a direct WhatsApp first contact, `identityContext.customerId` is optional by design: an authenticated
event may resolve to an unlinked channel identity and unlinked conversation. The absence of a customer ID
is an explicit narrower authorization scope, not permission to infer or create a customer. Group events are
rejected before they become an accepted customer/Agent message under this contract.

## Ownership and authority

The messaging ingress / channel normalization boundary owns this contract. Channel connectors supply
untrusted external payloads; the application assigns internal event, message, identity, and conversation
identifiers. PostgreSQL inbox/message records become authoritative after persistence.

## Trust boundary

Connector-provided IDs, timestamps, sender handles, content, locale hints, media metadata, and reply
metadata are untrusted until normalized and validated. `customerId` and `conversationId` are trusted only
when server-generated or derived by the Core API identity layer. Raw phone numbers and external
user-controlled values must never become internal conversation IDs or LangGraph thread IDs.

## Contract shape

```ts
interface NormalizedInboundMessageV1 {
  version: 1;
  internalEventId: string;
  internalMessageId: string;
  channel: "whatsapp" | "telegram" | "web";
  connector: "waha_webjs" | "telegram_bot" | "web_form" | "unknown";
  externalEventId?: string;
  externalMessageId: string;
  externalUserId: string;
  externalChatId?: string;
  chatType?: "direct" | "group" | "unknown";
  receivedAt: string;
  providerTimestamp?: string;
  contentType: "text" | "voice" | "image" | "document" | "location" | "system" | "unsupported";
  text?: string;
  media?: {
    mediaReferenceId?: string;
    filename?: string;
    mimeType?: string;
    sizeBytes?: number;
    transcriptionText?: string;
    transcriptionProvider?: string;
    transcriptionAt?: string;
  };
  replyContext?: {
    externalMessageId?: string;
    internalMessageId?: string;
  };
  localeHint?: string;
  identityContext: {
    channelIdentityId: string;
    customerId?: string;
    conversationId: string;
  };
  authenticity: {
    signatureVerified: boolean;
    connectorAuthenticated: boolean;
  };
  correlation: {
    requestId: string;
    traceId?: string;
    idempotencyKey: string;
  };
  providerMetadata?: Record<string, unknown>;
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `internalEventId` | Server-generated | Server-generated trusted | internal | Durable inbound event ID; distinct from message ID. |
| `internalMessageId` | Server-generated | Server-generated trusted | internal | Durable normalized message ID. |
| `channel` | Required | Derived from adapter | internal | Channel family, not connector engine. |
| `connector` | Required | Derived from adapter | internal | Connector-specific values stop here. |
| `externalEventId` | Optional | Connector-provided untrusted | internal | Used for dedupe when available. |
| `externalMessageId` | Required | Connector-provided untrusted | personal | Required for message correlation and dedupe. |
| `externalUserId` | Required | Connector-provided untrusted | personal | Not a customer ID. |
| `externalChatId` | Optional | Connector-provided untrusted | personal | Not a conversation ID. |
| `chatType` | Optional | Derived from connector payload, untrusted until validated | internal | `group` is rejected from the customer/Agent contract in the initial release. |
| `receivedAt` | Server-generated | Server-generated trusted | internal | ISO 8601 UTC timestamp. |
| `providerTimestamp` | Optional | Connector-provided untrusted | internal | Preserve provenance separately from `receivedAt`. |
| `contentType` | Required | Derived after validation | customer-safe | Unsupported content must be explicit. |
| `text` | Conditionally required | Customer-provided untrusted | personal | Required only for text messages. |
| `media` | Conditionally required | Customer-provided untrusted | personal/sensitive | Metadata/reference only; raw bytes are protected elsewhere. |
| `replyContext` | Optional | Connector-provided untrusted until correlated | internal | Internal match is server-derived. |
| `localeHint` | Optional | Connector/customer-provided untrusted | customer-safe | May guide localization, not authority. |
| `identityContext` | Required | Mixed; internal IDs trusted | internal/personal | Separates external identity from customer/conversation IDs. |
| `authenticity` | Required | Server-derived trusted | internal | Must be true enough for the channel before acceptance. |
| `correlation` | Required | Server-generated trusted | internal | Carries request, trace, and idempotency values. |
| `providerMetadata` | Optional | Connector-provided untrusted | sensitive | Allow-listed metadata only. |

## Required validation

- Verify connector authentication and webhook authenticity before accepting the message.
- Require `externalMessageId`, `externalUserId`, `channel`, `contentType`, `receivedAt`, and correlation
  fields.
- Require text for `contentType: "text"`; do not silently treat voice transcription as original text.
- Validate media size, MIME type, and metadata before download or Agent processing.
- Reject or safely represent unsupported content without dropping the auditable inbound record.
- Restrict `providerMetadata` to an allow-list and keep unrestricted raw payloads out of prompts,
  traces, and customer responses.

## Lifecycle and state rules

An accepted direct inbound event is authenticated, persisted, deduplicated, normalized, resolved to an
internal channel identity, and assigned an active conversation before any future queue handoff. P4-T05
commits the inbox event, identity, conversation, and inbound message together but does not enqueue work. The internal
identity and conversation may be unlinked to a customer. Customer linkage is a separate Core API action
requiring explicit approved evidence under ADR-012. Every original inbound message remains auditable even
if rapid messages are later combined into one Agent turn. Debounce may delay processing but must not alter
the stored original messages.

Known group events are not accepted customer messages under this contract. Ingress may retain a minimal
rejected event for deduplication/audit, but must not create a direct customer conversation, customer record,
customer-scoped message, booking, or Agent business job. A group chat ID is never an individual customer
identity.

## Privacy and data classification

External user IDs, chat IDs, raw text, media metadata, and transcription text are `personal`; some media
may be `sensitive`. Internal IDs and operational metadata are `internal`. Secrets must never be included.
Customer-safe projections must be separately generated.

## Idempotency and correlation

The stable idempotency key should include channel and external event/message identity, for example
`inbound:{channel}:{external_message_id}`. Duplicate external IDs must not create duplicate normalized
messages or Agent runs. Request, trace, event, message, conversation, customer, queue job, and Agent run
IDs remain distinct.

## Compatibility and versioning

This contract is `version: 1`. Additive optional fields are compatible. Renaming identity fields,
changing trust semantics, weakening authenticity requirements, or allowing connector payloads past the
adapter boundary is breaking. Unknown security-sensitive fields fail closed.

## Invalid examples

- A message with no `externalMessageId`.
- `conversationId` set to a raw phone number or WhatsApp JID.
- `signatureVerified: false` accepted for processing.
- A connector-provided `customerId` treated as trusted.
- WAHA-specific payload fields read directly by an Agent node.

## Valid example

```json
{
  "version": 1,
  "internalEventId": "evt_01K0EXAMPLE0001",
  "internalMessageId": "msg_01K0EXAMPLE0001",
  "channel": "whatsapp",
  "connector": "waha_webjs",
  "externalMessageId": "wamid.fictional.123",
  "externalUserId": "whatsapp-user-fictional",
  "externalChatId": "whatsapp-chat-fictional",
  "receivedAt": "2026-08-02T00:10:00Z",
  "contentType": "text",
  "text": "Can you repair an iPhone 14 screen?",
  "identityContext": {
    "channelIdentityId": "chid_01K0EXAMPLE0001",
    "customerId": "cus_01K0EXAMPLE0001",
    "conversationId": "conv_01K0EXAMPLE0001"
  },
  "authenticity": {
    "signatureVerified": true,
    "connectorAuthenticated": true
  },
  "correlation": {
    "requestId": "req_01K0EXAMPLE0001",
    "idempotencyKey": "inbound:whatsapp:wamid.fictional.123"
  }
}
```

## Failure behavior

Invalid, unauthenticated, duplicate, oversized, or unsupported events must be handled without triggering
Agent processing or duplicate side effects. Failure context should be retained in protected operational
records when safe.

## Deferred decisions

- Additive nullable channel-identity/conversation ownership migration and direct foreign-key/index design.
- Exact customer-link evidence and website/staff handoff implementation.
- Raw payload retention and encryption.
- Media storage provider.
- Voice transcription provider and confidence thresholds.
- Debounce duration.
- Final locale-detection strategy.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- P4-T02 -- Messaging database tables.
- P4-T05 -- Ingress deduplication.
- P4-T05A -- WhatsApp customer identity and conversation bootstrap policy.
- P4-T08 -- Conversation ordering.
- WAHA and Telegram adapter implementations.
- LangGraph conversation intake.

## Evidence

- [ADR-005](../decisions/ADR-005-waha-whatsapp-adapter-pilot.md) requires WAHA-specific payloads to stop
  at the adapter boundary.
- [ADR-010](../decisions/ADR-010-inbox-outbox-idempotency.md) requires inbound events to be persisted
  before processing.
- [ADR-012](../decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md) allows
  authenticated direct first contact to remain unlinked while prohibiting customer-sensitive operations
  before explicit verification.
- [P0-T01 audit](../current-system-baseline-audit.md) records that no messaging inbox, Agent runtime, or
  queue currently exists.
