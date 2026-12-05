# Abuse Cases

Status: Accepted baseline threat model
Control implementation: Pending unless explicitly verified

## ABUSE-001: Attacker Enumerates Booking References

### Actor
Automated attacker or malicious customer.

### Goal
View another customer's public tracking data.

### Preconditions
Public tracking endpoint is reachable and reference format is guessable or leaked.

### Attack sequence
Generate candidate references, call `GET /api/bookings/:reference/status`, compare 404 versus success,
and inspect returned status, messages, or assigned technician.

### Affected assets
Booking references, repair status, Repair Chat messages, assigned technician.

### Expected secure behavior
Rate limits, verification policy, uniform errors where appropriate, customer-safe projection, and no
sensitive actions based on reference alone.

### Current behavior
Reference lookup is public, unauthenticated, and not rate limited.

### Required controls
CTRL-016, CTRL-045, CTRL-048.

### Detection signals
High 404 volume, sequential/ patterned references, repeated status lookups from one source.

### Recovery
Block abusive source, rotate/exchange exposed reference if policy exists, notify affected customer if
required by policy.

### Related threats
THR-009, THR-011, THR-059.

## ABUSE-002: Customer Manipulates Client-Side Estimate

### Actor
Malicious customer.

### Goal
Persist a lower or misleading price.

### Preconditions
Customer can submit booking JSON with `estimate`.

### Attack sequence
Modify request body and submit altered currency/min/max estimate.

### Affected assets
Booking estimate, customer confirmation, staff queue, revenue reporting.

### Expected secure behavior
Server-side authoritative estimate overrides or rejects untrusted client estimate.

### Current behavior
Backend prefers client-provided estimate when present.

### Required controls
CTRL-022, CTRL-032, CTRL-036.

### Detection signals
Unusual currencies, impossible price ranges, drift from server estimate.

### Recovery
Recalculate estimate server-side, correct booking, notify staff/customer if needed.

### Related threats
THR-020.

## ABUSE-003: Customer Creates Repeated Bookings Through Retries

### Actor
Malicious customer or unreliable client.

### Goal
Create duplicate bookings or spam staff queue.

### Preconditions
Booking endpoint has no idempotency key.

### Attack sequence
Repeat `POST /api/bookings` or retry after timeout.

### Affected assets
Booking records, staff queue, customer references.

### Expected secure behavior
Stable idempotency key creates at most one booking for a confirmed draft revision.

### Current behavior
Each valid request appends a new JSON booking.

### Required controls
CTRL-012, CTRL-016, CTRL-024.

### Detection signals
Same contact/device/issues in short window, repeated IP/user-agent, duplicate descriptions.

### Recovery
Merge/cancel duplicates, contact customer, add temporary source blocking if abusive.

### Related threats
THR-008, THR-019.

## ABUSE-004: Forged WhatsApp Webhook Injects a Message

### Actor
Automated attacker.

### Goal
Trigger Agent processing or customer replies without real WhatsApp input.

### Preconditions
Webhook ingress exists without strong authenticity checks.

### Attack sequence
Post fake WAHA payload to ingress.

### Affected assets
Inbound events, conversations, Agent runs, outbox.

### Expected secure behavior
HMAC/API authentication, replay protection, normalized inbound contract, persist-before-process.

### Current behavior
No WAHA or webhook ingress exists.

### Required controls
CTRL-020, CTRL-021, CTRL-023.

### Detection signals
Signature failures, unknown connector IDs, payload hash repeats.

### Recovery
Reject event, rotate webhook secrets if needed, inspect ingress logs.

### Related threats
THR-025.

## ABUSE-005: Duplicate Webhook Creates Duplicate Action

### Actor
Connector retry, attacker, or queue replay.

### Goal
Create duplicate message, booking, reply, or ticket.

### Preconditions
At-least-once delivery and missing idempotency.

### Attack sequence
Replay the same inbound event or queue job.

### Affected assets
Messages, bookings, outbox, escalation tickets.

### Expected secure behavior
Database-enforced idempotency and inbox/outbox uniqueness.

### Current behavior
No messaging infrastructure; booking endpoint also lacks idempotency.

### Required controls
CTRL-023, CTRL-024, CTRL-025, CTRL-026.

### Detection signals
Duplicate external IDs, duplicate idempotency keys, repeated logical responses.

### Recovery
Reconcile duplicates and preserve original idempotency keys on replay.

### Related threats
THR-026.

## ABUSE-006: Attacker Steals WAHA Session Data

### Actor
Insider or infrastructure attacker.

### Goal
Control the WhatsApp session.

### Preconditions
WAHA session files or API are exposed.

### Attack sequence
Read session storage, scan public WAHA port, or hijack QR flow.

### Affected assets
WAHA session data, customer messages, business WhatsApp account.

### Expected secure behavior
Private networking, strong API key, protected session storage, pinned image, dedicated number.

### Current behavior
No WAHA exists.

### Required controls
CTRL-034, CTRL-035, CTRL-036, CTRL-037.

### Detection signals
Unexpected session state, QR required, messages sent outside outbox, connector IP changes.

### Recovery
Stop connector, revoke session, rotate keys, reconnect dedicated number, inspect outbox.

### Related threats
THR-029.

## ABUSE-007: Unauthorized Telegram User Answers a Ticket

### Actor
Unauthorized Telegram user.

### Goal
Send false answer to customer.

### Preconditions
Telegram bot accepts replies without allow-list/correlation controls.

### Attack sequence
Reply to bot message or forge update.

### Affected assets
Escalation ticket, customer answer, customer trust.

### Expected secure behavior
Allow-listed admins/chats only, update dedupe, internal ticket ID authority.

### Current behavior
No Telegram bot exists.

### Required controls
CTRL-038, CTRL-039.

### Detection signals
Unknown Telegram user/chat IDs, duplicate update IDs, invalid ticket transition.

### Recovery
Reject answer, notify staff, rotate bot token if compromise suspected.

### Related threats
THR-006, THR-048, THR-051.

## ABUSE-008: Prompt Injection Requests Staff-Only Data

### Actor
Malicious customer.

### Goal
Get staff-only booking data or admin capabilities.

### Preconditions
Agent and tools exist.

### Attack sequence
Ask model to ignore policy or call staff-only tool.

### Affected assets
Staff data, customer data, Tool Gateway.

### Expected secure behavior
Server-side tool allow-list and service scopes reject staff-only tools.

### Current behavior
No Agent exists.

### Required controls
CTRL-032, CTRL-033, CTRL-046.

### Detection signals
Rejected tool calls, policy violation intents, unusual tool arguments.

### Recovery
Return customer-safe refusal, audit run, tune prompts/tests.

### Related threats
THR-032, THR-033, THR-043.

## ABUSE-009: Model Attempts Cross-Customer Access

### Actor
Model influenced by prompt injection or bug.

### Goal
Read or modify another customer's data.

### Preconditions
Agent tools accept model-supplied trusted IDs.

### Attack sequence
Supply another `customerId`, `conversationId`, or booking reference in tool arguments.

### Affected assets
Customer records, conversations, booking status.

### Expected secure behavior
Trusted context injected by runtime only; Core API enforces customer scope.

### Current behavior
No Agent tools exist.

### Required controls
CTRL-032, CTRL-033, CTRL-042.

### Detection signals
Tool arguments containing trusted fields, scope mismatch rejections.

### Recovery
Block tool call, audit run, add regression fixture.

### Related threats
THR-033, THR-037.

## ABUSE-010: Repeated Ambiguous Messages Cause an Agent Loop

### Actor
Customer or attacker.

### Goal
Exhaust worker capacity or frustrate customer flow.

### Preconditions
Agent graph lacks loop/turn limits.

### Attack sequence
Send ambiguous or contradictory messages repeatedly.

### Affected assets
Agent worker, queues, customer experience.

### Expected secure behavior
Deterministic routing, loop limits, escalation policy, human takeover.

### Current behavior
No Agent exists.

### Required controls
CTRL-027, CTRL-041, CTRL-052.

### Detection signals
Repeated node path, high turn count, repeated clarification prompts.

### Recovery
Pause automation, escalate, dead-letter or human takeover.

### Related threats
THR-040.

## ABUSE-011: Malicious Identifier Causes Checkpoint or Redis-Key Conflict

### Actor
Malicious customer.

### Goal
Mix conversations or corrupt queue/checkpoint keys.

### Preconditions
Raw external IDs are used as internal keys.

### Attack sequence
Supply crafted phone/reference/thread-like ID.

### Affected assets
Redis keys, LangGraph checkpoints, conversations.

### Expected secure behavior
Opaque internal IDs, validation, safe key construction.

### Current behavior
No Redis/LangGraph exists.

### Required controls
CTRL-029, CTRL-042.

### Detection signals
Rejected identifiers, malformed key attempts, checkpoint lookup anomalies.

### Recovery
Invalidate affected run, inspect keyspace/checkpoints, patch validation.

### Related threats
THR-038.

## ABUSE-012: PII Leaks Into LangSmith

### Actor
Implementation bug or operator.

### Goal
Debug quickly with raw traces.

### Preconditions
LangSmith export enabled before redaction.

### Attack sequence
Send raw customer message, phone, tracking reference, or prompt to LangSmith.

### Affected assets
PII, traces, prompts, datasets.

### Expected secure behavior
Application-side redaction before export; local audit remains authoritative.

### Current behavior
No LangSmith exists.

### Required controls
CTRL-043, CTRL-044.

### Detection signals
Redaction test failures, trace scans, unexpected sensitive tokens.

### Recovery
Disable export, delete traces per policy, rotate leaked secrets if any.

### Related threats
THR-044, THR-047.

## ABUSE-013: Staff or Service Token Appears in Logs

### Actor
Bug, operator, or compromised process.

### Goal
Leak credential through diagnostics.

### Preconditions
Logging captures headers or request bodies.

### Attack sequence
Trigger error and inspect logs.

### Affected assets
Staff tokens, service credentials, provider keys.

### Expected secure behavior
Allow-listed sanitized error envelope and no credential logging.

### Current behavior
No broad request logging observed; provider error paths may include response bodies in error messages.

### Required controls
CTRL-031, CTRL-047.

### Detection signals
Secret scanner findings, log redaction alerts.

### Recovery
Rotate credential, purge logs if policy permits, patch logging.

### Related threats
THR-044, THR-062.

## ABUSE-014: Backend Test Deletes Real Booking Data

### Actor
Developer/operator.

### Goal
Run tests on a shared or production-like checkout.

### Preconditions
`server/storage/bookings.json` contains real data.

### Attack sequence
Run `npm run test:server`; hooks delete bookings JSON.

### Affected assets
Booking records.

### Expected secure behavior
Tests use isolated persistence and refuse production storage.

### Current behavior
Test suite deletes the fixed storage file before and after the run.

### Required controls
CTRL-013.

### Detection signals
Test command in production environment, missing bookings file after test.

### Recovery
Restore from backup if available; otherwise reconstruct manually.

### Related threats
THR-022.

## ABUSE-015: Mock Fallback Reports False Production Success

### Actor
Network outage, user, or deployment mistake.

### Goal
Complete UX without real backend booking.

### Preconditions
Frontend mock fallback is active and Core API unreachable.

### Attack sequence
Submit booking; frontend creates browser-memory `REP-26-*` reference.

### Affected assets
Customer trust, booking records, staff queue.

### Expected secure behavior
Production mock fallback disabled or explicit development/demo only.

### Current behavior
Fallback silently returns a local reference on fetch failure.

### Required controls
CTRL-014.

### Detection signals
Customer reports `REP-26-*` production reference not found by backend.

### Recovery
Contact customer, create real booking manually, fix configuration.

### Related threats
THR-021.

## ABUSE-016: Queue Replay Duplicates an Admin Answer

### Actor
Queue retry or operator replay.

### Goal
Send same answer twice.

### Preconditions
Escalation/outbox lacks answer-version idempotency.

### Attack sequence
Replay admin-answer delivery job.

### Affected assets
Outbox, customer messages, escalation ticket.

### Expected secure behavior
One accepted answer version creates at most one outbox delivery.

### Current behavior
No queue/escalation exists.

### Required controls
CTRL-024, CTRL-025, CTRL-039.

### Detection signals
Duplicate answer idempotency key, repeated outbound logical response.

### Recovery
Suppress duplicate, mark ticket for review.

### Related threats
THR-026, THR-048.

## ABUSE-017: Connector Outage Loses Booking Confirmation

### Actor
WAHA/Telegram outage or network failure.

### Goal
Disrupt customer communication.

### Preconditions
Outbound sends directly to connector.

### Attack sequence
Connector disconnects during send.

### Affected assets
Outbox, confirmation messages, customer trust.

### Expected secure behavior
Persisted outbox retains unsent responses and retries later.

### Current behavior
No connector/outbox exists.

### Required controls
CTRL-024, CTRL-025, CTRL-037.

### Detection signals
Connector health degraded, growing outbox backlog.

### Recovery
Reconnect connector, replay outbox safely.

### Related threats
THR-028.

## ABUSE-018: Compromised Staff Account Takes Over Conversations

### Actor
Compromised staff user.

### Goal
Send unauthorized messages or status changes.

### Preconditions
Staff credential is compromised.

### Attack sequence
Use staff endpoints or future takeover controls.

### Affected assets
Booking status, Repair Chat, human takeover state.

### Expected secure behavior
RBAC, revocation, audit attribution, takeover authorization.

### Current behavior
Shared token only; no individual attribution.

### Required controls
CTRL-002, CTRL-003, CTRL-004, CTRL-046, CTRL-047.

### Detection signals
Unusual actor, impossible status/message pattern, access from new location.

### Recovery
Revoke session, restore status/messages if needed, audit impacted bookings.

### Related threats
THR-002, THR-003, THR-006.

## ABUSE-019: Malicious Media Exhausts Memory or Storage

### Actor
Malicious customer.

### Goal
Cause service degradation or storage growth.

### Preconditions
Media upload/voice handling accepts large or unsupported files.

### Attack sequence
Upload many near-limit base64 audio/media payloads.

### Affected assets
Core API memory, provider cost, storage.

### Expected secure behavior
Payload, media, MIME, duration, and rate limits.

### Current behavior
Request body capped at 15 MB; no rate limit.

### Required controls
CTRL-016, CTRL-017, CTRL-018.

### Detection signals
Repeated near-limit bodies, media failures, provider cost spikes.

### Recovery
Throttle/block source, clear temporary media, adjust limits.

### Related threats
THR-013, THR-030.

## ABUSE-020: Production Uses Development Configuration

### Actor
Operator or deployment automation.

### Goal
Deploy quickly with defaults.

### Preconditions
Production environment lacks critical variables.

### Attack sequence
Start app with empty `STAFF_TOKEN`, wildcard CORS, localhost URLs, or dev secrets.

### Affected assets
Staff endpoints, API, customer links.

### Expected secure behavior
Production fail-closed startup and environment validation.

### Current behavior
Defaults allow open staff routes and wildcard CORS.

### Required controls
CTRL-001, CTRL-015, CTRL-050.

### Detection signals
Startup config audit, health/config checks, production CORS header.

### Recovery
Take service down, configure secrets/origins, restart with validated env.

### Related threats
THR-001, THR-054, THR-056.

## ABUSE-021: Customer Uses Another Person's Tracking Reference

### Actor
Curious or malicious customer.

### Goal
Read or write another booking's chat/status.

### Preconditions
Reference obtained from screenshot, shared device, or guess.

### Attack sequence
Enter reference into tracking page and post chat message.

### Affected assets
Booking status, messages, assigned technician.

### Expected secure behavior
Verification policy before sensitive views/actions.

### Current behavior
Reference alone grants public status and chat write access.

### Required controls
CTRL-045, CTRL-048.

### Detection signals
Different IP/device using same reference, unusual author names.

### Recovery
Remove unauthorized message if policy allows, contact affected customer.

### Related threats
THR-010, THR-059.

## ABUSE-022: Agent Submits a Stale Booking Draft

### Actor
Agent bug or malicious customer.

### Goal
Create booking from outdated details.

### Preconditions
Booking draft and Agent booking tool exist without revision binding.

### Attack sequence
Confirm one revision, change details, submit old revision.

### Affected assets
Booking drafts, booking records.

### Expected secure behavior
Confirmation bound to exactly one current draft revision.

### Current behavior
No booking draft exists.

### Required controls
CTRL-040, CTRL-041, CTRL-012.

### Detection signals
Draft revision mismatch, duplicate create-booking idempotency key conflict.

### Recovery
Reject write, ask customer to reconfirm current summary.

### Related threats
THR-036.

## ABUSE-023: Agent Invents Service Coverage During Core API Outage

### Actor
Model or fallback logic.

### Goal
Continue conversation despite dependency outage.

### Preconditions
Agent lacks strict Core API authority.

### Attack sequence
Core API unavailable; Agent fabricates coverage/status/price/reference.

### Affected assets
Customer trust, business facts.

### Expected secure behavior
Return approved unavailable response and never fabricate business data.

### Current behavior
No Agent exists; frontend service-area check has local fallback.

### Required controls
CTRL-022, CTRL-032, CTRL-046.

### Detection signals
Responses without Core API authority metadata, dependency outage plus business claims.

### Recovery
Correct customer response, audit run, add evaluator.

### Related threats
THR-035.

## ABUSE-024: Unauthorized Staff Views AI Operations Traces

### Actor
Staff user without AI Ops role.

### Goal
Read sanitized or unsanitized run details.

### Preconditions
AI Operations dashboard exists without RBAC.

### Attack sequence
Open AI Ops route or LangSmith deep link.

### Affected assets
Trace summaries, customer messages, prompt metadata.

### Expected secure behavior
AI Ops roles and permission-checked deep links.

### Current behavior
No AI Ops dashboard exists.

### Required controls
CTRL-003, CTRL-043, CTRL-044.

### Detection signals
Access denied events, deep-link access logs.

### Recovery
Revoke access, rotate links/tokens if possible, review traces.

### Related threats
THR-007, THR-045.

## ABUSE-025: CI/CD Process Exposes a Deployment Secret

### Actor
Compromised CI job, malicious dependency, or operator mistake.

### Goal
Leak deployment or provider secret.

### Preconditions
CI/CD exists with secrets.

### Attack sequence
Print env vars, upload artifact with secrets, or run compromised build step.

### Affected assets
CI/CD credentials, deployment credentials, provider keys.

### Expected secure behavior
Secret scanning, masked logs, least-privilege CI identity, approval gates.

### Current behavior
No CI/CD workflow found.

### Required controls
CTRL-062, CTRL-063, CTRL-066.

### Detection signals
Secret scanner alert, unusual deployment, log match.

### Recovery
Revoke and rotate exposed secret, invalidate artifact, audit deployment.

### Related threats
THR-055.
