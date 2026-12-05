# P7-T04 Telegram Ticket Notification

P7-T04 adds the asynchronous notification boundary for escalation tickets created by P7-T01 through
P7-T03. It sends a bounded, safe operational message to one configured Telegram administration Chat and
records the provider message identity. P7-T05 consumes that exact provider identity through the existing
Telegram Webhook and accepts an authorized admin answer; P7-T04 itself does not deliver customer messages
or keep an Agent run open.

## Boundary and authority

P7-T02 decides whether a customer turn is escalation-worthy. P7-T03 creates or reuses the
conversation-owned ticket. P7-T04 creates the initial PostgreSQL notification intent for that ticket and
queues only the opaque notification UUID. P7-T08 may later create a bounded reminder occurrence through
the same boundary. P7-T05 consumes the sent provider correlation through the existing Telegram Webhook and
atomically stores an authorized answer:

    policy -> ticket create/reuse -> notification intent -> telegram-notification job
           -> notifier adapter -> provider identity -> pending -> notified
           -> exact admin reply -> answer row + notified -> answered

The queue and Telegram are operational dependencies. PostgreSQL remains authoritative for the ticket,
notification intent, attempt count, lease, provider Chat/message identity, and notification status. The
customer graph does not wait for a human answer or a Telegram provider call. The P7-T03 deduplication path
may best-effort enqueue the notification intent without awaiting provider delivery; a queue outage does
not change ticket state.

## Configuration

Notifications are disabled by default. Enabling them requires:

- TELEGRAM_ADMIN_BOT_ENABLED=true;
- the existing validated Bot token, Webhook secret, and User/Chat allow-lists;
- TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED=true;
- TELEGRAM_ESCALATION_CHAT_ID present in TELEGRAM_ALLOWED_CHAT_IDS;
- PostgreSQL persistence and enabled Redis/BullMQ infrastructure.

The destination Chat is resolved from server configuration. Callers cannot supply a Chat ID, message
text, ticket status, or provider payload. Retry attempts, exponential backoff, lease duration, worker
concurrency, and shutdown grace are bounded configuration values.

## Notification contract

escalation_ticket_notifications is an additive 0019 migration extended by additive migration 0021. A ticket
has at most one initial Telegram intent and a bounded set of uniquely ordinal reminder occurrences. The row
contains the ticket and trusted conversation UUIDs, configured destination Chat ID, notification kind and
ordinal, pending/sending/sent/failed delivery state, PostgreSQL attempt count, a lease token and expiry,
sanitized failure code/category, and nullable external Chat/message IDs. It does not store the message body,
Bot token, Webhook secret, customer phone, WhatsApp identifier, or raw provider response.

Workers claim with FOR UPDATE and a bounded lease. A second worker observes busy and cannot invoke
the adapter for the same active intent. Expired leases can be claimed by a later worker. The stable
BullMQ job ID is telegram-notification-<notification-UUID> and its exact payload is:

    { "notificationId": "<opaque UUID>" }

The queue owns wake-up and bounded retry mechanics; PostgreSQL owns business attempts and status. A
successful provider result is persisted before the existing escalation state-machine service applies
pending -> notified. If a process fails after provider acceptance and before the transition response,
the persisted sent row is reconciled without sending again. Distributed exactly-once delivery is not
claimed; the provider/DB crash window remains an operational limitation.

## Message template and source

The notifier loads the source normalized turn through the trusted conversation-owned repository. It
includes only bounded customer-authored text and safe ticket metadata:

    New iFixNow escalation

    Ticket: <internal UUID>
    Category: <bounded category>
    Language: <en|tr|unknown>
    Created: <UTC timestamp>

    Customer question (untrusted text):
    > <bounded text>

Customer text is treated as untrusted plain text, control characters are removed, obvious email/phone
values and provider-key patterns are redacted, and the content is bounded. The template does not include
the configured destination Chat ID, provider URL, customer channel identity, or unnecessary customer
profile data. Final localization and administrator reply copy belong to later tasks.

## Failure handling

Telegram timeouts, temporary unavailability, and rate limits are classified as bounded transient work.
The notification row returns to pending with a future retry time until the configured attempt limit is
reached, then becomes failed. HTTP authentication/authorization failures, malformed responses, invalid
configuration, source ownership failures, and other permanent errors fail the notification without
retrying. Error logs contain only safe internal codes and opaque UUIDs.

Initial notification failure leaves the escalation ticket pending; P7-T04 does not silently mark a ticket
notified when Telegram did not confirm acceptance. Reminder failure leaves an already-notified ticket
notified and is handled by the same bounded delivery retry state. P7-T08 decides when another reminder
occurrence is eligible; it does not change the notification worker's provider retry protocol.

## Deliberate exclusions

P7-T04 adds no polling path or customer delivery. P7-T05 owns the existing Telegram Webhook handoff,
stable-ID admin authorization, exact sent-notification reply correlation, bounded answer storage, and the
atomic `notified -> answered` transition. P7-T06 owns `answered -> delivery_pending`, customer Outbox
delivery, and completion reconciliation. P7-T07 consumes a reused-ticket result and reads current state
to render fixed pending or delivery-in-progress copy; it does not resend Telegram notifications, mutate
tickets, or create duplicate Outbox work. P7-T08 adds the disabled-by-default reminder, expiry, and
business-hours policy without adding a lifecycle `reminded` state. Dashboard behavior, global routing, and
live Telegram operation remain outside this document.

## Verification

Focused unit tests cover disabled-by-default configuration, fixed-destination adapter behavior, strict
queue payloads, safe template rendering, provider-error classification, bounded retries, permanent
failure, idempotency, and P7-T03 reuse. Isolated PostgreSQL tests cover migration 0019, durable
intent creation, unique ticket correlation, competing-worker claims, provider identity persistence,
source-turn ownership, restart-safe reprocessing, and no second provider call after sent. P7-T05 focused
unit and isolated PostgreSQL tests cover webhook reply extraction, stable user/chat authorization, exact
sent-notification lookup, one-answer idempotency, competing replies, terminal guards, and restart reload.
P7-T08 adds policy-unit and isolated PostgreSQL evidence for reminder occurrence uniqueness, bounded reminder
count, restart rediscovery, and reminder reply correlation.
