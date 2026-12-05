# P7-T06 Background Customer Answer Delivery

P7-T06 delivers one accepted P7-T05 administrator answer to the customer as a durable, asynchronous
WhatsApp operation. It is disabled by default and does not add a provider call to the Telegram webhook.

## Boundary

```text
P7-T05 accepted answer
        -> server-side answer/ticket/conversation lookup
        -> trusted WhatsApp identity resolution
        -> PostgreSQL Outbox message + answered -> delivery_pending
        -> existing outbound-dispatch queue and Worker
        -> existing WhatsApp Adapter
        -> Outbox provider acceptance
        -> delivery_pending -> completed
```

The scheduling command contains only `ticketId`, `answerId`, `conversationId`, a server-generated operation
UUID, and a timestamp. It cannot supply answer text, locale, recipient, status, confirmation, or provider
data. The service loads the immutable `escalation-admin-answer-v1` row and verifies that it belongs to the
same ticket and conversation.

## Recipient authority

The recipient is resolved from the ticket conversation's current channel identity. The identity must be an
active WhatsApp conversation identity with a matching customer association and an encrypted protected
recipient target. The target is decrypted only inside the existing Outbox delivery boundary. Telegram IDs,
answer content, customer-provided numbers, stale cached JIDs, queue payloads, and logs never select a
recipient. A missing or mismatched identity fails closed without a fallback to another customer.

## Rendering and language

The code-controlled template version is `escalation-customer-answer-v1`. The approved wrappers are:

- English: `Here's the update from our support team:`
- Turkish: `Destek ekibimizden gelen yanıt:`

The conversation's persisted `en` or `tr` language selects the wrapper. There is no translation, rewriting,
LLM call, customer-provided template, or silent locale fallback. The stored P7-T05 answer is normalized,
control/direction characters are removed, markup and links are rejected, and the complete rendered message
must fit the WAHA 4096-character limit and 24-line limit. Oversized content is rejected; it is never
silently truncated.

## Durable intent and idempotency

P7-T06 deliberately reuses the existing PostgreSQL-authoritative customer Outbox and `outbound-dispatch`
queue. It does not create a parallel queue or delivery worker. The deterministic Outbox idempotency key is
`escalation-answer-delivery-v1:<answer UUID>`, so one accepted answer can create only one canonical outbound
message and one Outbox row. The Outbox content contains only the rendered text; the queue job still contains
only the opaque Outbox UUID. The message metadata contains safe internal UUIDs, locale, answer schema
version, and delivery/template versions, not a provider target or secret.

Scheduling creates the Outbox row and applies `answered -> delivery_pending` in one PostgreSQL transaction.
If the process stops before that transaction commits, no provider call occurred. Startup recovery finds
accepted answers in `answered` without an Outbox row and schedules them again by the same idempotency key.
If the worker stops before provider submission, the Outbox lease can be recovered and the row remains
eligible. If provider acceptance is persisted before ticket completion and the process stops, a later
outcome hook or startup reconciliation completes the ticket without another provider call.

## Delivery state and failures

The ticket transition is explicit:

```text
answered -> delivery_pending -> completed
```

Only an already persisted Outbox `sent` result can trigger completion. Provider timeouts, invalid or
ambiguous responses, permanent rejection, missing recipient protection, and persistence failures do not
fabricate completion. The existing Outbox dispatcher retains its PostgreSQL attempt, lease, retry,
dead-letter, and outcome-unknown rules. A ticket remains `delivery_pending` while delivery has not been
confirmed. P7-T07 reads `answered` and `delivery_pending` as answer-delivery-in-progress states and never
creates a duplicate Outbox row or sends a waiting-for-admin response. P7-T08 owns reminders, expiry, and
business hours; P7-T09 owns dashboard/AI Operations views.

This design is duplicate-resistant, not a distributed exactly-once guarantee. A crash after a provider
accepts a message but before PostgreSQL records that acceptance remains an external-provider ambiguity. The
existing Outbox send-phase protocol quarantines that case and does not blindly resend it.

## Security and audit

PostgreSQL is authoritative for the answer, ticket, conversation, canonical message, Outbox state, leases,
attempts, provider message ID, and lifecycle events. Redis/BullMQ is operational wake-up infrastructure only.
Logs contain safe outcome categories and opaque internal IDs; they do not contain answer text, phone numbers,
WhatsApp IDs, Telegram IDs, tokens, provider URLs, recipient plaintext, or raw provider payloads. The
feature is disabled unless `ESCALATION_ANSWER_DELIVERY_ENABLED=true` and the existing PostgreSQL Outbox
dispatcher is enabled with the WhatsApp adapter.

## Verification

The focused contract suite verifies strict caller input, fixed EN/TR wrappers, content safety, size limits,
and disabled-by-default configuration. The isolated PostgreSQL suite verifies atomic scheduling, one-answer-
one-Outbox idempotency, trusted recipient binding, competing workers, restart-before-send recovery,
restart-after-send reconciliation, duplicate no-op behavior, and provider-timeout quarantine using only a
synthetic Adapter. No live Telegram or WhatsApp provider call is part of these tests.
