# Assets and Data Classification

Status: Accepted baseline threat model
Control implementation: Pending unless explicitly verified

Classifications: `public`, `customer-safe`, `internal`, `personal`, `sensitive`, `secret`.

## Rules

- Authentication tokens are `secret`.
- Provider keys are `secret`.
- WhatsApp session data is `secret`.
- Raw personal contact data is `personal` or `sensitive`.
- Tracking references are not strong identity proof.
- Agent prompts and traces may become `sensitive` through customer content.
- Queue payloads must not become uncontrolled copies of business data.
- LangGraph checkpoints are not business authority.
- LangSmith traces are not audit authority.
- Telegram is not escalation-ticket authority.
- Backups inherit the highest contained classification.
- Logs must not become uncontrolled PII or secret stores.
- Test and staging data must follow explicit data rules.

## Asset Table

| Asset | Owner | Classification | Current location | Future location | Confidentiality impact | Integrity impact | Availability impact |
| ----- | ----- | -------------- | ---------------- | --------------- | ---------------------- | ---------------- | ------------------- |
| Customer name | Core API | personal | `server/storage/bookings.json` | PostgreSQL customers/bookings | High | Medium | Medium |
| Phone number | Core API | personal/sensitive | bookings JSON | PostgreSQL, channel identity store | High | High | Medium |
| Email | Core API | personal | bookings JSON | PostgreSQL | Medium | Medium | Low |
| Address | Core API | personal/sensitive | partial appointment/service fields | Protected address records | High | High | Medium |
| Postcode | Core API | personal | booking/service-area fields | PostgreSQL | Medium | Medium | Low |
| Device details | Core API | customer-safe/internal | frontend/backend catalog and booking JSON | PostgreSQL catalog/booking snapshot | Low | High | Medium |
| Repair issues | Core API | customer-safe/personal | catalog and booking JSON | PostgreSQL taxonomy/snapshots | Medium | High | Medium |
| Booking records | Core API | sensitive | bookings JSON | PostgreSQL | Critical | Critical | High |
| Booking references | Core API | customer-safe/internal | generated in booking JSON | PostgreSQL unique reference | Medium | High | Medium |
| Repair status | Core API | customer-safe/internal | booking JSON/statusHistory | PostgreSQL status events | Medium | High | Medium |
| Repair Chat messages | Core API | personal/sensitive | embedded booking messages | PostgreSQL messages | High | High | Medium |
| WhatsApp external user ID | Messaging ingress | personal | not implemented | Channel identity table | High | High | Medium |
| Telegram user/chat IDs | Escalation domain | sensitive | not implemented | Escalation/admin identity tables | High | High | Medium |
| Conversation messages | Messaging ingress | personal/sensitive | not implemented | PostgreSQL messages | High | High | High |
| Booking drafts | Core API | personal/sensitive | PostgreSQL `booking_drafts` foundation (P6-T03), not production-routed | PostgreSQL booking drafts with controlled Agent integration | High | Critical | High |
| Escalation questions/answers | Escalation domain | personal/sensitive | not implemented | PostgreSQL protected ticket text | High | High | Medium |
| Staff accounts | Auth | sensitive | not implemented | Auth store/provider | High | Critical | High |
| Roles | Auth | internal | not implemented | Auth/RBAC store | Medium | Critical | High |
| Permissions | Auth | internal | not implemented | Auth/RBAC store | Medium | Critical | High |
| Service identities | Platform/Auth | secret/internal | not implemented | Secret platform/auth store | Critical | Critical | High |
| Staff session tokens | Auth | secret | optional localStorage staff token | Session/token store | Critical | Critical | High |
| Provider API keys | Platform | secret | env and optional plaintext admin JSON | Secret-management platform | Critical | Critical | Medium |
| WAHA API key | Platform | secret | not implemented | Secret-management platform | Critical | High | Medium |
| WAHA session credentials/data | Platform/Messaging | secret | not implemented | Protected connector storage | Critical | Critical | High |
| Telegram bot token | Platform/Escalation | secret | not implemented | Secret-management platform | Critical | High | Medium |
| LangGraph checkpoints | Agent | sensitive/internal | not implemented | PostgreSQL checkpoint schema | High | High | Medium |
| Agent run summaries | Agent/AI Ops | internal/sensitive | not implemented | Local audit tables | High | High | Medium |
| Tool-call records | Tool Gateway | internal/sensitive | not implemented | Local audit tables/PostgreSQL | High | High | Medium |
| LangSmith traces | Agent/AI Ops | sensitive | not implemented | LangSmith after redaction | High | Medium | Medium |
| Audit events | Core/API/Ops | internal/sensitive | limited statusHistory actor strings | PostgreSQL audit tables | High | Critical | High |
| Idempotency keys | Core/API/Ops | internal | not implemented | PostgreSQL unique constraints | Medium | Critical | High |
| Queue jobs | Platform | internal/sensitive | not implemented | Redis/BullMQ operational state | Medium | High | High |
| Inbound events | Messaging ingress | personal/sensitive | not implemented | PostgreSQL inbox | High | High | High |
| Outbox records | Outbox | personal/sensitive | not implemented | PostgreSQL outbox | High | High | High |
| Admin settings | Core API | internal/sensitive/secret | admin settings JSON | PostgreSQL plus secret platform | Critical | Critical | Medium |
| Source code | Maintainers | internal | repository | repository/CI | Medium | High | Medium |
| Environment configuration | Platform | internal/secret | `.env*`, examples | secret/config platform | Critical | Critical | High |
| Deployment configuration | Platform | internal | not implemented | infra/deployment repo | Medium | Critical | High |
| Backups | Platform | highest-contained | not implemented | encrypted backup storage | Critical | Critical | Critical |
| CI/CD credentials | CI/CD | secret | not implemented | CI secret store | Critical | Critical | High |

## Notes

Current storage inspection confirmed that `server/storage/bookings.json` exists with booking-shaped data
and `server/storage/admin-settings.json` exists with AI key fields. This document records the risk
category and component only; it does not reproduce customer data, secrets, or real tracking references.
