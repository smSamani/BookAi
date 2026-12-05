# ADR-006: Telegram Escalation as a Durable Asynchronous Ticket Workflow

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-09, R-10, R-11, R-12, R-13, R-15, R-18, R-20, R-21, R-22, R-23, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-001: PostgreSQL as durable production persistence](ADR-001-postgresql-durable-persistence.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [ADR-004: Redis and BullMQ for durable asynchronous processing](ADR-004-redis-bullmq-asynchronous-processing.md)
  - [OKF system overview](../../../okf/architecture/system-overview.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
- Supersedes: None
- Superseded by: None

## Context

The future customer Agent may not know every reliable answer. It must not guess about non-authoritative
questions, technician-specific questions, policies, or details that are outside approved content and Core
API tools. The customer must be told that the question was escalated, the conversation must remain
usable, and the answer must be sent later when an approved admin responds.

There is no Telegram bot, escalation ticket store, escalation workflow, queue, Agent runtime, or outbox
today. ADR-001 selects PostgreSQL as durable persistence, ADR-003 requires the Agent to run separately,
and ADR-004 selects BullMQ/Redis for operational asynchronous work. This ADR defines the escalation
workflow boundary.

## Decision drivers

- The Agent must not hallucinate answers when no reliable source exists.
- Waiting for a human admin can take minutes or hours.
- Customer conversations must not be blocked by an unresolved escalation.
- Repeated follow-up should not create duplicate tickets or notification loops.
- Admin replies must be correlated, authorized, idempotent, and auditable.
- Telegram should be replaceable as a notification channel.
- PII exposure in Telegram must be minimized.

## Decision

Unknown or non-authoritative customer questions will be escalated through a durable application-level
ticket. Telegram will be the initial admin-notification and reply channel. The LangGraph run must end
normally and must not remain blocked while waiting for an administrator.

This ADR does not add Telegram code, bot configuration, migrations, ticket tables, queues, Agent code, or
dashboard UI. Implementation is pending.

## Detailed rules

1. Escalations are durable application records.
2. Telegram is a notification and response channel, not the authoritative ticket store.
3. PostgreSQL stores ticket state.
4. The current Agent run ends after ticket creation, notification queueing, and customer
   acknowledgement.
5. Do not keep a LangGraph run or HTTP request open for hours.
6. Admin response starts a new asynchronous delivery workflow.
7. One active ticket should exist per normalized question and conversation within a configured
   deduplication window.
8. Repeated customer follow-ups attach to the existing ticket.
9. Repeated follow-ups must not send repeated Telegram notifications by default.
10. The customer must receive a pending-status response when no answer exists.
11. Admin replies must be correlated using internal ticket ID and Telegram message/reply metadata.
12. Internal ticket ID remains authoritative.
13. Telegram update IDs must be deduplicated.
14. Only approved admin users and chats may answer.
15. Duplicate admin replies must not trigger duplicate customer messages.
16. Ticket transitions must be validated.
17. At minimum support pending, notified, answered, delivered, expired, and closed.
18. A ticket cannot return from answered to pending without explicit reopening.
19. Customer answer delivery must use the outbox.
20. Delivery failures must be retried.
21. Ticket status and delivery status must remain separate.
22. PII shown in Telegram must be minimized.
23. The admin message must provide enough context without exposing unnecessary customer data.
24. Business hours and response expectations must be configurable.
25. The Agent must not promise an immediate answer.
26. Expired tickets must remain auditable.
27. Human takeover may later be triggered from an escalation.
28. LangGraph interrupts may be used for short confirmations but not long-lived admin waiting.

Conceptual ticket fields:

```text
id
conversation_id
customer_id
source_message_id
question_text_protected
question_summary_sanitized
status
category
priority
telegram_chat_id
telegram_message_id
answer_text_protected
answered_by_admin_id
created_at
notified_at
answered_at
delivered_at
expires_at
```

Conceptual customer-response policies:

Initial escalation:

```text
I do not have a reliable answer to that question. I have asked the responsible person and will message you here as soon as I receive a response.
```

Pending follow-up:

```text
I still have not received an answer to your earlier question. I will send it here as soon as it is provided.
```

Answer delivery:

```text
Regarding the question you asked earlier, I have been informed that: ...
```

Localization and final wording remain implementation/product tasks.

## Alternatives considered

### Agent guesses an answer

Rejected. Guessing violates the requirement that the customer must never receive hallucinated prices,
statuses, coverage claims, or unsupported business answers.

### Agent waits synchronously

Rejected. Synchronous waiting would block a customer interaction on an unknown admin response time and
would not survive process restarts or webhook timeouts.

### LangGraph run remains interrupted indefinitely

Rejected. Long-lived waiting belongs in durable application state, not a graph run held open for hours.
LangGraph interrupts remain appropriate only for short interactive confirmations.

### Customer is told to contact support manually

Rejected as the primary architecture. Manual support can remain a fallback, but it does not meet the
requirement that the Agent asks the configured admin and returns with the answer.

### Email escalation

Rejected for the initial admin channel. Email can be added later, but Telegram better supports quick
reply correlation and bot allow-lists for the pilot workflow.

### Slack escalation

Rejected for the initial admin channel. Slack may be useful in another organization, but the Master Plan
selects Telegram for admin escalation.

### Telegram notification without durable ticket

Rejected. Telegram alone cannot be the authoritative ticket store, deduplication layer, retry state, or
audit record.

### Durable ticket with Telegram adapter

Selected. PostgreSQL stores the ticket and state transitions, BullMQ/Redis handle asynchronous delivery,
and Telegram provides the first admin notification/reply channel.

## Consequences

### Positive consequences

- No blocking loop.
- Customer can continue.
- Durable status tracking.
- Auditable admin response.
- Retryable delivery.
- Future replacement of Telegram.
- Clear pending state.

### Negative consequences

- More tables and workflows.
- Admin allow-list required.
- Correlation complexity.
- Business-hours policy needed.
- Expiry and reminders required.
- More dashboard states.
- Potential PII exposure in Telegram.

### Risks

- Telegram update duplication could send duplicate customer answers.
- Unauthorized Telegram users could attempt to answer.
- Ticket deduplication could merge distinct questions if normalization is too broad.
- Ticket expiry or reminders could be poorly tuned.
- Telegram previews could expose more customer data than necessary.

### Mitigations

- Deduplicate Telegram updates and admin-answer side effects in PostgreSQL.
- Enforce admin user/chat allow-lists before accepting answers.
- Keep internal ticket ID authoritative.
- Store protected question/answer text separately from sanitized summaries.
- Use outbox delivery and retry tracking for customer answers.
- Keep ticket status and delivery status separate.
- Add business-hours, expiry, reminder, and reopening policies before production.

## Implementation implications

Future implementation must add escalation ticket persistence, state transition validation, Telegram
webhook verification, admin allow-listing, reply correlation, deduplication, outbox-based customer
delivery, pending follow-up behavior, expiry, and AI Operations visibility. The Agent should create or
find a ticket, acknowledge the customer, and end the current run normally.

## Validation and enforcement

- Tests must prove unknown questions create one active ticket within the deduplication window.
- Tests must prove the graph run ends after customer acknowledgement.
- Tests must prove repeated follow-up reports pending status without repeated Telegram notification.
- Tests must prove unauthorized Telegram users cannot answer.
- Tests must prove duplicate Telegram updates and duplicate admin replies do not send duplicate customer
  messages.
- Tests must prove answer delivery uses the outbox and is retryable.

## Deferred decisions

- One admin versus group.
- Telegram topics.
- Ticket categories.
- Priority rules.
- SLA.
- Business hours.
- Reminder policy.
- Expiration duration.
- Claim workflow.
- Reopen workflow.
- Human takeover integration.
- Final localized copy.
- Whether unanswered tickets become staff dashboard tasks.

## Follow-up tasks

- P4-T07 -- Telegram bot skeleton.
- P7-T01 -- Escalation schema and state machine.
- P7-T02 -- Unknown-answer policy.
- P7-T03 -- Ticket deduplication.
- P7-T04 -- Telegram ticket notification.
- P7-T05 -- Admin reply correlation.
- P7-T06 -- Background customer answer delivery.
- P7-T07 -- Pending follow-up handling.
- P7-T08 -- Reminder, expiry, and business-hours policy.
- P7-T09 -- Dashboard escalation queue foundation.
- AI Operations escalation queue.
- Human takeover.

## Evidence

- P0-T01 records no Agent, queue, Telegram bot, escalation workflow, or durable messaging pipeline in
  the current repository.
- `package.json` has no Telegram bot or queue dependencies and no worker/bot startup scripts.
- The Master Plan requires Telegram escalation for unknown questions, customer acknowledgement, normal
  graph completion, pending follow-up behavior, admin reply correlation, deduplication, and authorized
  admin replies.
- ADR-001 makes PostgreSQL the future authoritative persistence layer, and ADR-004 makes BullMQ/Redis
  operational infrastructure rather than the ticket store.
