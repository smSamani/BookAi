# Telegram Admin Bot Skeleton

P4-T07 implements the Phase 4 Telegram administration-channel foundation. It is an implementation-pending
foundation for the admin allow-list, authenticated webhook, provider health checks, explicit webhook
registration, and one fixed connectivity test message. It does not implement the Phase 7 escalation
workflow.

## Boundary

`TelegramAdminAdapter` is a narrow provider boundary in
[`server/integrations/telegram/adapter.js`](../../server/integrations/telegram/adapter.js). Its native
`fetch` client owns the fixed official Bot API origin, token-bearing request path, bounded responses and
provider error mapping. The admin service in
[`server/services/telegramAdminService.js`](../../server/services/telegramAdminService.js) owns webhook
secret verification, exact User/Chat allow-list checks, bounded in-memory update deduplication, and the
non-business acknowledgment policy.

The shared inbound route is:

```text
POST /api/integrations/telegram/admin/webhook
```

It accepts only JSON, requires `X-Telegram-Bot-Api-Secret-Token`, and enforces the configured body and
single-process rate limits. Ordinary P4-T07 admin messages remain non-business acknowledgments. When the
separate P7-T04 notification feature is enabled, a reply to an exact sent escalation notification is
handed to the P7-T05 PostgreSQL correlation boundary described in
[telegram-admin-reply-correlation.md](telegram-admin-reply-correlation.md). P7-T05 does not send to a
customer or create an Outbox record.

An authenticated approved text update is acknowledged with a fixed JSON result. The skeleton does not
send an automatic Telegram reply, echo user text, interpret commands, or execute staff operations. This
keeps duplicate-update handling non-business and leaves the Phase 7 ticket workflow to its own durable
design.

## Configuration

The process environment owns Telegram configuration. The bot is disabled by default. Enabled mode requires
`TELEGRAM_ADMIN_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET_TOKEN`, `TELEGRAM_ALLOWED_USER_IDS`,
`TELEGRAM_ALLOWED_CHAT_IDS`, and `TELEGRAM_TEST_CHAT_ID`; the test Chat must be in the approved Chat list.
The token, webhook secret, exact allow-list values, and test Chat are non-enumerable configuration values.

IDs are canonical decimal strings. Inputs are checked with `BigInt`-backed range validation; unsafe
JavaScript `Number` values, malformed signs, decimals, and out-of-range values are rejected. User and Chat
approval requires both exact membership checks:

```text
message.from.id ∈ TELEGRAM_ALLOWED_USER_IDS
message.chat.id ∈ TELEGRAM_ALLOWED_CHAT_IDS
```

Username, display name, message text, and forwarded identity never authorize an update. Group and
supergroup behavior is explicit through the Chat allow-list; channel posts, callback queries, media, and
other update categories are unsupported.

## Provider operations

The adapter exposes these operations without exposing raw Telegram responses:

- `getBotHealth()` maps `getMe` to bounded reachability/authentication data and a hashed bot ID.
- `getWebhookHealth()` maps `getWebhookInfo` to configured state, expected-URL comparison, pending count,
  allowed updates, and sanitized provider-error categories.
- `registerWebhook()` calls `setWebhook` only when explicitly invoked by the operational command. It uses
  the configured HTTPS URL, secret, and `message` allow-list; dropping pending updates requires an explicit
  `--drop-pending-updates` flag.
- `sendTestMessage()` calls `sendMessage` only for `TELEGRAM_TEST_CHAT_ID` and only with the fixed text
  `iFixNow Telegram admin channel connectivity test.` There is no public send endpoint.

Run the explicit operational command from the repository root:

```bash
node scripts/telegram/admin-channel.mjs health
node scripts/telegram/admin-channel.mjs register-webhook
node scripts/telegram/admin-channel.mjs send-test-message
```

The command never prints the bot token, webhook secret, full API URL, full Telegram IDs, message payload,
or customer data. It does not automatically register a webhook during startup or import.

## Webhook security and lifecycle

Telegram secret-header comparison is constant-time-safe, including unequal-length and duplicate-header
handling. The route reads one bounded body, validates JSON, and returns controlled `401`, `413`, `415`,
`422`, `429`, or `503` responses without returning the update. A bounded in-memory `update_id` cache
prevents duplicate approved skeleton handling within one process. P7-T05 reply updates are passed to the
durable PostgreSQL handler before this cache; database uniqueness owns accepted-answer replay safety and
survives process restart.

Runtime composition creates the adapter and service without network activity. Disabled mode performs no
Telegram requests. Telegram health is included in the internal runtime projection and only a safe status
summary is included in readiness output; Telegram health does not make the Core API, WhatsApp ingress, or
Outbox readiness fail.

## Official contract references

The implementation follows the current official [Telegram Bot API](https://core.telegram.org/bots/api),
[webhook guide](https://core.telegram.org/bots/webhooks), and
[Bot API changelog](https://core.telegram.org/bots/api-changelog). In particular, the adapter uses the
`ok`/`result` response envelope, `update_id`-based update identity, `message` updates only, the
`X-Telegram-Bot-Api-Secret-Token` header, and `getMe`, `getWebhookInfo`, `setWebhook`, and `sendMessage`.

## Verification status

Synthetic configuration, client, ID, adapter, service, HTTP webhook, health, duplicate, allow-list, and
fixed-test-message tests are implemented in
[`server/tests/telegram-admin.test.js`](../../server/tests/telegram-admin.test.js). On 2026-08-04, a live
operator run with process-injected credentials passed `getMe` and `getWebhookInfo`; the latter reported no
Webhook configured. The existing CLI then sent exactly one fixed non-PII test message, and the Adapter
validated that Telegram's returned Chat matched the configured allow-listed test Chat. No public Webhook
was registered, no inbound Telegram Update was tested, and no unapproved Chat or customer data was used.
Secrets and full identifiers are not stored in this document.

Phase 7 escalation ticket creation, customer answer delivery, reminders, expiry, business hours, Agent
behavior, and customer-facing Outbox workflows remain outside this skeleton. P7-T04 adds a separate
disabled-by-default outbound notification intent and worker for pending escalation tickets; P7-T05 adds
the separate exact reply correlation and answer persistence boundary; see
[telegram-escalation-notification.md](telegram-escalation-notification.md). This P4-T07 document still
covers the admin skeleton, provider health, Webhook boundary, fixed connectivity test, and transport handoff.
P4-T08
conversation ordering is a separate infrastructure boundary and adds no Telegram behavior.
