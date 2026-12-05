# P7-T09 Escalation Dashboard Queue Foundation

P7-T09 adds the first staff-facing read boundary for Phase 7 escalation work. It is a PostgreSQL-backed
queue projection and a read-only HTTP endpoint; it is not a dashboard UI and it does not add ticket
management actions.

## Boundary

The Core API exposes:

```text
GET /api/staff/ai/escalations
```

The route reuses the existing cookie-backed staff session and requires the existing
`ai_operations.read` permission. PostgreSQL is the source of truth. JSON compatibility mode remains
fail-closed for staff authentication. Redis, BullMQ, Telegram, and WAHA are not consulted to answer a
queue read.

The implementation is split into a read-only `escalationQueueRepository`, a strict
`escalationQueueService`, and a shared Zod contract. The repository aggregates ticket, notification,
answer, and delivery metadata in one bounded query. It does not return raw question/answer text,
provider identifiers, recipient identifiers, leases, or provider payloads.

## Projection

The projection version is `escalation-queue-v1`. Each item contains only:

- opaque internal `ticketId` and `conversationId`;
- category, lifecycle status, safe locale, and UTC timestamps;
- initial-notification sent state and timestamp;
- sent-reminder count and last sent-reminder timestamp;
- answer presence and answer timestamp;
- bounded delivery state (`not_started`, `pending`, `sent`, or `failed`);
- a coarse age bucket and terminal-expired flag.

The projection intentionally has no question preview or answer body. A future detail contract must make a
separate least-privilege decision before adding any customer content.

## Query contract

The request is strict and bounded. Supported query parameters are:

| Parameter | Meaning |
| --- | --- |
| `limit` | 1-100 items; default 25 |
| `cursor` | Opaque cursor returned by the previous page |
| `status` | Repeated or comma-separated lifecycle statuses |
| `category` | Repeated or comma-separated escalation categories |
| `locale` | `en` or `tr` |
| `createdFrom` | Inclusive UTC lower bound |
| `createdTo` | Exclusive UTC upper bound |
| `hasAnswer` | `true` or `false` |
| `deliveryState` | `not_started`, `pending`, `sent`, or `failed` |
| `sort` | `oldest_first` (default) or `newest_first` |

The default queue includes `pending`, `notified`, `answered`, `delivery_pending`, and `failed`. Terminal
history is excluded unless a caller explicitly filters for `completed`, `cancelled`, or `expired`.
Ordering is stable on `(created_at, id)` with the selected direction. The cursor contains only a version,
query fingerprint, timestamp, opaque ticket UUID, and an integrity digest over those fields. It is bound to
the filters and sort direction, so a malformed or tampered cursor fails validation and a valid cursor cannot
be reused under a different query.

The endpoint currently omits summary counts. This keeps the first read model bounded and avoids adding an
unbounded count query to the queue path; a future version may add an explicitly authorized summary.

## Security and authorization

The route is read-only and is protected by the existing staff session/RBAC boundary. It does not accept
customer identifiers, answer text, reminder commands, expiry commands, reopen commands, reassignment,
delivery controls, or human-takeover requests. The customer cannot select the query scope beyond the
allow-listed filters, and no filter changes authorization.

The response excludes phone, email, address/postcode, WhatsApp JID, Telegram user/chat IDs, raw provider
payloads, tokens, lease fields, question text, answer text, and model reasoning. Logs and errors use the
existing redaction/error envelope boundary.

## Persistence and performance

No migration was required. The read model uses the existing P7-T08 time-policy index for the bounded
status/created-time scan and joins notification and answer summaries without exposing their sensitive
columns. The repository returns at most `limit + 1` rows to determine `hasMore`; the service emits at most
100 items and one opaque next cursor. A future evidence-driven migration may add a specialized index if
production query plans demonstrate a need.

## Phase boundaries

P7-T01 remains the ticket state-machine authority. P7-T02 through P7-T08 retain ownership of policy,
deduplication, Telegram notification, admin-answer correlation, customer delivery, follow-up behavior, and
time policy. P7-T09 does not implement React dashboard pages, staff management actions, manual reminders or
expiry, reassignment, human takeover, AI Operations navigation, or Phase 8/9 work.

## Verification

Focused tests cover strict query parsing, unknown-key rejection, bounded limits, date-range validation,
cursor/filter binding, safe projection, staff authentication, `ai_operations.read`, read-only method
handling, and PII/provider-field exclusion. An isolated PostgreSQL integration suite applies the complete
migration chain, verifies default and explicit status queues, filters, stable cursor pagination, reminder
aggregation, answer/delivery metadata, and terminal-history behavior. No live Telegram or WAHA operation is
required for a PostgreSQL-authoritative queue read.
