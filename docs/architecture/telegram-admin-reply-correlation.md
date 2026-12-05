# P7-T05 Telegram Admin Reply Correlation

P7-T05 adds the inbound, PostgreSQL-authoritative boundary that accepts one authorized Telegram reply to
an exact sent Telegram notification created by P7-T04 or P7-T08. It stops at `notified -> answered`. It does
not deliver the answer to a customer; that is P7-T06.

## Inbound boundary

The existing `POST /api/integrations/telegram/admin/webhook` route remains the only inbound transport. The
route verifies `X-Telegram-Bot-Api-Secret-Token`, parses a bounded JSON body, and passes the normalized
message to the existing Telegram admin service. There is no polling path and no second webhook stack.

Only text messages with a bounded `message.text` are accepted. The adapter extracts only these internal
values: canonical decimal `updateId`, user and chat IDs, message ID, optional `replyToMessageId`, text,
timestamp, chat type, and a safe username hint. The raw Telegram update is never persisted.

## Authorization and correlation

An answer is eligible only when all of these conditions hold:

1. The Telegram webhook secret is valid.
2. The sender is not a bot and its stable numeric ID is in `TELEGRAM_ALLOWED_USER_IDS`.
3. The message chat is in the configured allow-list and exactly equals `TELEGRAM_ESCALATION_CHAT_ID`.
4. `reply_to_message.message_id` is present.
5. The reply target exactly matches a PostgreSQL notification with `provider = 'telegram'`, the same
   external chat ID, and the same external message ID.
6. The notification status is `sent` and its ticket status is `notified`; the notification may be the
   initial occurrence or a bounded P7-T08 reminder occurrence.

Usernames, display names, message text, manually typed ticket IDs, customer identifiers, and fuzzy search
are never authority. A missing or unrelated reply target is ignored without guessing a ticket.

## Answer contract and persistence

Accepted content is normalized with NFC Unicode normalization, CRLF-to-LF line-ending normalization, and
surrounding trim. Empty, control-bearing, or over-4,000-character answers are rejected. The persisted
`escalation-admin-answer-v1` record contains the internal ticket/conversation/notification UUIDs, source
`telegram_admin`, bounded normalized answer text, an answer fingerprint, canonical external update/chat/
message/reply-target/user IDs, and UTC creation time. It contains no raw update, Telegram profile payload,
bot token, webhook secret, or customer data copied from the ticket.

Migration `0020_escalation_ticket_answers.sql` adds one-answer-per-ticket and provider update/message
uniqueness constraints. The answer insert, `accept_answer` event, and `notified -> answered` transition
run in one PostgreSQL transaction with notification and ticket row locks. The state machine remains the
authority; `pending -> answered`, `answered -> delivery_pending`, and `answered -> completed` are not
available here. Migration `0021_escalation_time_policy.sql` adds the initial/reminder notification kind and
ordinal used by P7-T08 without changing answer authority.

## Replay and concurrency

Database uniqueness, not the P4-T07 process-local cache, owns P7-T05 idempotency. Replaying the same update
or Telegram reply message returns a duplicate result without another answer or state transition. A replay
with different content is a safe conflict. Competing authorized replies serialize on the ticket; the first
committed answer wins and later replies cannot overwrite it. The accepted answer and answered state survive
a new service/repository instance.

The feature fails closed when `TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED` is false. Normal authorized
admin messages remain P4-T07 acknowledgments, and P7-T05 does not create an Outbox row, send a Telegram
message, call WAHA, or initiate customer delivery.

## Security and later boundaries

Logs contain only safe outcome codes and hashed Telegram IDs. Admin answer text and raw provider payloads
are excluded. Prompt-injection text is treated as untrusted answer content and cannot select a ticket,
change its state, or grant authority. Edited Telegram messages are not a separate supported workflow; a
new update must still satisfy exact reply correlation and one-answer constraints.

P7-T06 owns answer delivery to the customer. P7-T07 owns pending follow-up behavior, P7-T08 owns the
deterministic reminder/expiry/business-hours decision and reminder occurrence scheduling, and P7-T09 owns
dashboard/AI Operations views. No customer-facing response, Outbox delivery, WhatsApp send, Telegram
follow-up, or dashboard behavior is implemented here.

## Verification

`server/tests/telegram-admin-reply.test.js` covers the disabled boundary, reply-to requirement, answer
normalization/bounds, and authorization. The isolated PostgreSQL suite in
`server/tests/telegram-admin-reply-postgres.integration.test.js` covers migration application, exact sent
notification correlation including reminder rows, atomic persistence and transition, update/message replay, competing replies,
wrong chat/user, terminal/not-correlated tickets, and restart reload. Live Telegram operation is not
required for this task; synthetic webhook fixtures are used.
