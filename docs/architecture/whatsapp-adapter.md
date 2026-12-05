# WhatsApp Adapter Boundary

Status: Implemented adapter boundary, authenticated ingress, Outbox delivery orchestration, and a
verified disabled-by-default acceptance observer; production connector operation remains pending

P4-T04 adds a narrow, replaceable adapter for the digest-pinned WAHA Core / WEBJS pilot. P4-T05 adds a
separate authenticated ingress service that calls this adapter after raw-body verification; P4-T06A adds
protected storage for a valid direct `externalChatId`; P4-T06 adds the PostgreSQL-authoritative Outbox
delivery service and Worker that may call `sendText()` only after the durable submission boundary. The
adapter itself remains free of message persistence, queue, customer, conversation, and business logic.

## Interface

The public module is `server/integrations/whatsapp/index.js`. `createWhatsAppAdapter()` returns the
channel-neutral `WhatsAppAdapter` interface:

```ts
interface WhatsAppAdapter {
  normalizeInbound(payload: unknown, trustedContext?: AdapterNormalizationContext): Promise<NormalizedInboundMessage>;
  normalizeSessionStatus(payload: unknown): Promise<NormalizedChannelStatus>;
  normalizeDeliveryEvent(payload: unknown): Promise<NormalizedDeliveryEvent>;
  sendText(input: SendTextInput): Promise<SendTextResult>;
  getServiceHealth(): Promise<ChannelServiceHealth>;
  getSessionHealth(sessionName: string): Promise<ChannelSessionHealth>;
  close(): Promise<void>;
}
```

The implementation is JavaScript with Zod runtime schemas in `server/integrations/whatsapp/contracts.js`.
The interface has no database, queue, customer-resolution, booking, retry-orchestration, or webhook
signature-verification responsibilities. `close()` is idempotent and aborts active HTTP requests.

The adapter returns a boundary projection of [CONTRACT-001](contracts/CONTRACT-001-normalized-inbound-message.md).
The authoritative contract calls the untrusted channel sender `externalUserId`; it is not a customer ID or
conversation ID. P4-T05 assigns durable event/message and identity context after raw-body verification and
before persistence. P4-T06A keeps `externalUserId` as the deterministic lookup input and protects the
direct `externalChatId` separately for a future delivery boundary; neither value establishes customer
ownership.

## WAHA client

`server/integrations/whatsapp/wahaClient.js` is the only module that knows WAHA HTTP paths and provider
payload details. It uses native `fetch` with:

- `X-Api-Key` header authentication only; keys never appear in query parameters, errors, or logs.
- `GET /health` for service health.
- `GET /api/sessions/{session}` for read-only session health.
- `POST /api/sendText` for text sends.
- `redirect: "error"`, bounded response bodies, explicit `AbortController` timeouts, and safe JSON parsing.

The client does not expose provider response bodies. Only the documented success fields needed by the
adapter are mapped. The exact send shape is `{ session, chatId, text }` with optional `reply_to`; a successful
response must contain a provider message ID. WAHA WEBJS may return that identifier as a bounded raw Message
object rather than a string; the adapter accepts only its serialized ID fields and still applies the normal
external-ID validation.

The endpoint and response choices follow the [official send-text documentation](https://waha.devlike.pro/docs/how-to/send-messages/)
and the [official OpenAPI document](https://waha.devlike.pro/swagger/openapi.json). The selected engine is
WEBJS and an event from another engine is rejected at this boundary.

## Inbound normalization

Only the exact `message` event is accepted. The adapter validates the session, WEBJS engine, external
message ID, chat/sender identities, self-message flag, message timestamp, and text/media indicator. It
preserves direct versus group context, group participant identity, self-sent direction, and an allow-listed
reply reference. Unknown provider fields, including WAHA `_data`, are discarded.

`externalChatId` is the channel chat identifier and the only direct target eligible for future WhatsApp
delivery. `externalUserId` is the untrusted sender identifier; for group messages it is the validated
`participant`. Direct targets are validated as `digits@c.us` or `digits@lid` before authenticated encryption;
group `@g.us` targets are never made sendable. Neither value is used to infer a customer, conversation,
booking, or Agent thread.

Text is the only fully supported content type. Voice, image, document, and location are recognized as
future content categories but no media is downloaded or decoded. Video, audio-only, contact, sticker, and
unknown media are represented as `unsupported` with a small allow-listed recognized-content marker. No
transcription, file inspection, Base64 decoding, or external media request occurs.

## Session status and delivery acknowledgements

`session.status` is normalized without exposing QR/passkey data. Service reachability is separate from
session readiness. `WORKING` is the only operational state; `STARTING` is transitional; QR/passkey states
require user action; `STOPPED`, `FAILED`, and unknown future values remain explicit.

The official WEBJS `message.ack` event is normalized by provider message ID. The mapping is:

| WAHA ACK | Adapter status |
| --- | --- |
| `ERROR` / `-1` | `failed` |
| `PENDING` / `0` | `accepted` |
| `SERVER` / `1` | `sent` |
| `DEVICE` / `2` | `sent` |
| `READ` / `3` | `read` |
| `PLAYED` / `4` | `played` |
| Unknown value | `unknown` |

`SERVER` and `DEVICE` do not become `delivered`; the adapter does not invent a stronger receipt than the
provider supplies. `message.ack.group` is not subscribed or normalized in this task. No acknowledgement
updates PostgreSQL, and `message.ack` remains deferred from the P4-T05 ingress allow-list.

## Authenticated webhook ingress

`POST /api/integrations/whatsapp/waha/webhook` is a private WAHA callback boundary. It requires
`Content-Type: application/json`, the exact raw request bytes, `X-Webhook-Hmac-Algorithm: sha512`, and a
hexadecimal `X-Webhook-Hmac` value verified with HMAC-SHA-512 and a constant-time comparison. The route
reads the bounded body once and verifies authenticity before JSON parsing. Missing, malformed, unsupported,
or conflicting authentication headers are rejected; cookies, CORS, staff sessions, and service bearer
credentials do not authenticate this route.

Only `message` and `session.status` are accepted by the fixed event registry. A supported event requires a
stable envelope ID. Authenticated unsupported events, including `message.ack`, receive a controlled ignored
success and do not create business records. A direct inbound message is normalized through this adapter and
persisted in one PostgreSQL transaction as an inbox event, an identity, an active conversation, and an
inbound message. A new identity and conversation are unlinked (`customer_id = null`); an existing linked
identity retains its server-side customer ownership. No customer is created from the provider payload.

Group messages and self-sent messages retain only a processed inbound event and never create a customer,
direct conversation, customer-operational message, Outbox row, Redis job, or automatic reply. A
`session.status` event is normalized and persisted as an inbox event only. Exact event duplicates return
success without reprocessing; an event ID with a different raw-body hash returns `409`. Duplicate message
delivery under different event IDs is protected by the existing external-message lookup and a
transaction-scoped PostgreSQL advisory lock, with a conflict response for materially different content.

The JSON persistence runtime fails closed for this route. The P4-T05 transaction does not enqueue
Redis/BullMQ work or create outbound records. When PostgreSQL runtime conversation processing is explicitly
enabled, P4-T08 requests a best-effort opaque conversation wake-up only after that transaction commits; it
does not create an Outbox row or send a channel message. A separate fail-closed Phase 4 acceptance mode may
create one deterministic Outbox response for the first eligible direct sender while the run is armed. That
temporary claim is PostgreSQL-authoritative and is not a product sender allow-list; it still uses the existing
dispatcher and does not add general customer responses.

## Text-send semantics

`sendText()` validates a bounded session name, an approved WAHA chat ID, non-empty text, maximum text length
of 4,096 characters, Unicode content, optional reply ID, and optional future idempotency context. The
idempotency fields are not sent to WAHA; durable outbox idempotency belongs to P4-T06 and the PostgreSQL
boundary.

The result means only that WAHA accepted the API request and returned a provider message ID. It does not
mean transport sent, recipient delivery, read, or playback. A timeout after transmission is
`unknown_outcome`; the adapter never automatically retries a send. P4-T06 quarantines this uncertain
outcome through PostgreSQL and never automatically resends it.

## Configuration and errors

`server/config/whatsapp.js` validates:

- `WHATSAPP_ADAPTER_ENABLED`.
- `WAHA_BASE_URL` with no credentials, query, fragment, or injected path.
- Plain client `WAHA_API_KEY`, supplied only through the process environment.
- `WAHA_SESSION_NAME`.
- `WAHA_REQUEST_TIMEOUT_MS`, `WAHA_HEALTH_TIMEOUT_MS`, `WAHA_HEALTH_RETRY_COUNT`, and bounded retry delay.
- `WAHA_PROVIDER_VERSION` metadata, defaulting to the P4-T03 pinned ARM64 image reference.
- `WHATSAPP_INGRESS_ENABLED`, disabled by default.
- `WHATSAPP_HOOK_HMAC_KEY`, required when ingress is enabled and held as a non-enumerable process secret.
- `MESSAGING_IDENTITY_ENCRYPTION_KEY`, required when ingress is enabled and used only for protected direct
  recipient targets.
- `MESSAGING_IDENTITY_ENCRYPTION_KEY_VERSION`, a bounded non-secret envelope key-version label.
- `WHATSAPP_WEBHOOK_MAX_BODY_BYTES`, a dedicated bounded raw-body limit.
- `RATE_LIMIT_WHATSAPP_WEBHOOK_MAX` and `RATE_LIMIT_WHATSAPP_WEBHOOK_WINDOW_MS`, for the existing
  single-process route limiter.

Enabled production-like configurations fail closed. HTTP is accepted only for explicitly allowed local
development/test or a separately declared trusted internal boundary; external production endpoints must
use HTTPS. The WAHA Compose container's hashed `WAHA_API_KEY` and the plain client key are separate
configuration concerns; no key is committed here or in `server/.env.example`.

The adapter exposes stable internal error codes:

```text
adapter_disabled, invalid_configuration, invalid_input, unauthorized, forbidden,
session_not_found, session_not_ready, provider_unavailable, provider_timeout,
provider_rejected, provider_invalid_response, unknown_outcome, unsupported_event,
unsupported_content, internal_adapter_error
```

Messages are bounded and sanitized. Provider bodies, credentials, raw payloads, full identifiers, QR
contents, and stack traces are not returned as public application errors.

## Testing and workflow boundaries

`server/tests/whatsapp-adapter.test.js` uses synthetic, clearly fictional transport responses and covers
configuration, headers, redirects, bounded bodies, timeout/abort, no-retry send behavior, official event
shapes, malformed inputs, unsupported content, session states, ACK mappings, health errors, and safe read
retry. It does not require a WAHA container, a real secret, a database, Redis, a WhatsApp account, or a
real message.

The existing P4-T03 Compose service may be used for read-only adapter health/session verification with a
disposable key and stopped synthetic session. Do not pair an account or call `sendText` against it. P4-T05
owns raw-body HMAC verification, webhook ingress, deduplication, and PostgreSQL persistence; it deliberately
does not hand off to a queue yet.
P4-T06A owns the protected-target and durable lease/send-phase prerequisites; P4-T06 owns durable outbox
dispatch and provider delivery-state execution. P4-T08 owns the separate inbound conversation-processing
wake-up, lock, and batch boundary. A connector outage leaves persisted Outbox records recoverable, and a
post-submission timeout becomes `outcome_unknown` rather than triggering a blind resend.

The dispatcher uses the `outbound-dispatch` queue with an opaque `{ outboxId }` payload. It validates the
canonical outbound text and decrypts the protected direct target in the delivery service immediately before
the Adapter call. No message content, recipient plaintext/ciphertext, or Provider response enters the job
or logs. Its dedicated Redis/BullMQ integration gate passed against a disposable local target; no real
WhatsApp send was performed. See [outbox-dispatcher.md](outbox-dispatcher.md). The separate P4-T08
conversation-ordering boundary is documented in [conversation-ordering.md](conversation-ordering.md).

The corrective acceptance boundary is documented in
[phase4-messaging-acceptance.md](phase4-messaging-acceptance.md). Its focused PostgreSQL and disposable
Redis/BullMQ tests passed with zero skips. The live gate verified one real inbound acceptance path, one fixed
WAHA reply, WAHA restart and session stop/start recovery, and no automatic resend. The original provider
envelope is not retained, so the live duplicate replay used a safe reconstructed provider-shaped payload;
exact original-event byte replay remains a documented limit. No production account or customer workflow was
enabled.

## Replacement strategy

Business logic must consume this channel-neutral interface rather than WAHA payloads. Replacing WAHA with
the official WhatsApp Business Platform, Baileys, `whatsapp-web.js`, or another approved connector should
require a new adapter implementation and contract verification, not changes to booking, pricing, taxonomy,
conversation, or Agent business logic.

## Evidence

- [ADR-005: WAHA pilot behind a replaceable adapter](decisions/ADR-005-waha-whatsapp-adapter-pilot.md)
- [CONTRACT-001: Normalized inbound message](contracts/CONTRACT-001-normalized-inbound-message.md)
- [CONTRACT-002: Normalized outbound message](contracts/CONTRACT-002-normalized-outbound-message.md)
- [P4-T03 WAHA deployment runbook](../delivery/waha-deployment.md)
- [Official WAHA events documentation](https://waha.devlike.pro/docs/how-to/events/)
- [Official WAHA session documentation](https://waha.devlike.pro/docs/how-to/sessions/)
- [Official WAHA health documentation](https://waha.devlike.pro/docs/how-to/observability/)
