# Security Control Roadmap

Status: Accepted baseline threat model
Control implementation: Pending unless explicitly verified

Status vocabulary: Verified current control, Partially implemented, Accepted direction,
Implementation pending, Blocked by decision, Not planned.

| Control ID | Control | Threats mitigated | Current status | Target phase/task | Owner | Verification |
| ---------- | ------- | ----------------- | -------------- | ----------------- | ----- | ------------ |
| CTRL-001 | Fail-closed production authentication when staff auth config is missing. | THR-001, THR-054 | Implementation pending | P3-T01, P3-T05 | Auth/Core API | Production startup test rejects missing auth config. |
| CTRL-002 | Individual staff accounts. | THR-002, THR-003, THR-018 | Accepted direction | P3-T01 | Auth | Login/session tests and staff identity audit events. |
| CTRL-003 | Server-side RBAC and permission checks. | THR-003, THR-005, THR-007, THR-045, THR-061, THR-068 | Accepted direction | P3-T01, P9-T01 | Auth/Core API | Role matrix tests for each staff action. |
| CTRL-004 | Session/token revocation and disabled-account enforcement. | THR-002, THR-003 | Implementation pending | P3-T01 | Auth | Revocation/disabled-account integration tests. |
| CTRL-005 | Dedicated Agent service identity. | THR-004 | Accepted direction | P3-T02 | Auth/Agent | Agent authenticates with service credential, not staff token. |
| CTRL-006 | Least-privilege customer-safe Agent scopes. | THR-004 | Accepted direction | P3-T02, P5-T02 | Auth/Agent | Staff-only tool calls rejected in tests. |
| CTRL-007 | Platform/environment secret management. | THR-018, THR-024, THR-051, THR-054, THR-064 | Accepted direction | P3-T03, P10-T02 | Platform | Secrets injected from platform and absent from files/logs. |
| CTRL-008 | Provider-key migration out of plaintext admin JSON. | THR-018 | Accepted direction | P3-T03 | Core API/Platform | Admin key storage test proves no plaintext JSON key persistence. |
| CTRL-009 | PostgreSQL persistence for production business data. | THR-016, THR-017, THR-019, THR-023, THR-024, THR-057 | Accepted direction | P2-T02, P2-T03 | Core API | Repository tests use PostgreSQL; JSON no longer parallel writable. |
| CTRL-010 | Explicit transactions for related writes. | THR-016, THR-019 | Implementation pending | P2-T02, P2-T03 | Core API | Failure injection proves rollback/atomicity. |
| CTRL-011 | Unique constraints and database integrity constraints. | THR-016, THR-019 | Implementation pending | P2-T02 | Core API | Duplicate reference/idempotency tests fail safely. |
| CTRL-012 | Booking idempotency key for booking creation. | THR-019, THR-036 | Accepted direction | P1-T06, P2-T02 | Core API | Duplicate create request returns same booking. |
| CTRL-013 | Isolated test persistence and destructive-test guard. | THR-022 | Accepted direction | P2-T05 | Testing/Core API | Test suite refuses production/live storage and uses disposable DB. |
| CTRL-014 | Restrict/remove production mock booking fallback. | THR-021 | Accepted direction | P1-T04 | Frontend/Core API | Production build cannot return mock success silently. |
| CTRL-015 | Restricted CORS, TLS, and secure headers. | THR-015, THR-053 | Implementation pending | P3-T04, P10 | Platform/Core API | Header scan and CORS tests in production-like env. |
| CTRL-016 | Public rate limits. | THR-008, THR-009, THR-010, THR-012, THR-019, THR-059 | Implementation pending | P3-T04 | Core API/Platform | Rate-limit tests for booking/tracking/chat/voice. |
| CTRL-017 | Payload-size limits. | THR-013 | Partially implemented | P3-T04 | Core API | Existing 15 MB cap plus tests for all body endpoints. |
| CTRL-018 | Media limits, MIME validation, and media retention policy. | THR-013, THR-030, THR-058 | Implementation pending | Media policy, P4/P10 | Product/Core API | Media fixtures rejected/accepted by policy and purged by retention job. |
| CTRL-019 | Channel adapter boundary and normalized inbound validation. | THR-030 | Accepted direction | P4-T04, P1-T05 | Messaging | WAHA/Telegram payload fixtures normalize to CONTRACT-001. |
| CTRL-020 | Webhook HMAC/API authenticity verification. | THR-025 | Accepted direction | P4-T03, P4-T05 | Messaging | Forged webhook tests rejected. |
| CTRL-021 | Replay protection for webhooks. | THR-025 | Accepted direction | P4-T05 | Messaging | Duplicate external event IDs ignored. |
| CTRL-022 | Core API authority for prices, references, status, and service coverage. | THR-020, THR-035, THR-064 | Accepted direction | P1-T01 to P1-T03, P5 | Core API | Contract tests prove frontend/Agent values are not authoritative. |
| CTRL-023 | Persist-before-process for inbound events. | THR-025, THR-026 | Accepted direction | P4-T02, P4-T05 | Messaging | Webhook accepted only after DB record is durable. |
| CTRL-024 | Durable inbox/outbox records. | THR-026, THR-028, THR-031, THR-041, THR-051 | Accepted direction | P4-T02, P4-T06 | Messaging/Core API | Restart/replay tests resume pending work. |
| CTRL-025 | Retry and dead-letter handling with manual inspection. | THR-026, THR-028, THR-040 | Accepted direction | P4-T06, P9-T05 | Messaging/AI Ops | Failed jobs enter inspectable dead-letter state. |
| CTRL-026 | Database-backed idempotency for side effects. | THR-026 | Accepted direction | P4-T05, P4-T06, P7 | Core API/Messaging | Duplicate queue jobs do not duplicate bookings/messages/tickets. |
| CTRL-027 | Per-conversation ordering. | THR-027, THR-040 | Accepted direction | P4-T08 | Messaging/Agent | Concurrent message tests preserve conversation order. |
| CTRL-028 | Distributed locking with ownership tokens and safe release. | THR-027 | Accepted direction | P4-T08 | Messaging/Platform | Lock tests cover stale owner and safe release. |
| CTRL-029 | Redis private networking/auth and non-authoritative queue design. | THR-030, THR-031, THR-038 | Accepted direction | P4-T01 | Platform | Redis unavailable tests prove DB authority remains intact. |
| CTRL-030 | Connector-specific payload allow-list and unsupported content handling. | THR-030 | Accepted direction | P4-T04, P1-T05 | Messaging | Unsupported media produces safe normalized event/error. |
| CTRL-031 | Stable sanitized error envelope and safe logging. | THR-014, THR-034, THR-044, THR-062, THR-064 | Accepted direction | P1-T05, P8 | Core API/Platform | Error tests prove no stacks, SQL, secrets, raw provider bodies, or PII. |
| CTRL-032 | Typed tool schemas and Tool Gateway allow-list. | THR-004, THR-032, THR-033, THR-034, THR-035, THR-043, THR-060 | Accepted direction | P1-T05, P5-T02 | Agent/Core API | Unknown/staff tools rejected; schema tests pass. |
| CTRL-033 | Trusted-context injection separate from model arguments. | THR-004, THR-027, THR-033, THR-034, THR-041 | Accepted direction | P5-T02 | Agent/Core API | Model-supplied trusted IDs/scopes rejected. |
| CTRL-034 | WAHA private networking and no public dashboard/API. | THR-029, THR-053 | Accepted direction | P4-T03 | Platform/Messaging | Network scan from public side cannot reach WAHA. |
| CTRL-035 | WAHA strong API key and session protection. | THR-029 | Accepted direction | P4-T03 | Platform/Messaging | API key required; session files protected. |
| CTRL-036 | Dedicated WhatsApp number and production mock/connector fallback policy. | THR-020, THR-029, THR-035 | Accepted direction | P4-T03, P1-T04 | Product/Messaging | Runbook verifies dedicated number and website fallback. |
| CTRL-037 | Connector health monitoring. | THR-028, THR-029 | Accepted direction | P4-T03, P9-T02 | Messaging/AI Ops | Health shows working/stopped/failed/QR states. |
| CTRL-038 | Telegram allow-list and webhook secret validation. | THR-006, THR-048, THR-049, THR-051 | Accepted direction | P4-T07, P7 | Escalation | Unknown user/chat/update tests rejected. |
| CTRL-039 | Durable Telegram escalation ticket state machine. | THR-048, THR-049, THR-050, THR-051 | Accepted direction | P7 | Escalation | State-transition and reply-correlation tests. |
| CTRL-040 | Booking confirmation gate. | THR-032, THR-036 | Accepted direction | P5-T04 | Agent/Core API | Booking write impossible before confirmation. |
| CTRL-041 | Draft revision validation. | THR-036, THR-040, THR-048 | Accepted direction | P5-T04, P6-T03 | Agent/Core API | Stale revision submit is rejected. |
| CTRL-042 | Customer-scope validation and opaque internal conversation/thread IDs. | THR-033, THR-037, THR-038, THR-039 | Accepted direction | P5-T01, P5-T02, P6 | Agent/Core API | Raw phone/reference cannot become thread/customer scope. |
| CTRL-043 | PII redaction before LangSmith/export and local audit records. | THR-044, THR-046, THR-047 | Accepted direction | P8-T01 to P8-T03 | Agent/AI Ops | Redaction tests and LangSmith outage tests. |
| CTRL-044 | Trace access control and permission-checked deep links. | THR-007, THR-042, THR-044, THR-045, THR-047 | Accepted direction | P8, P9-T09 | AI Ops/Auth | Unauthorized staff cannot open trace detail/deep link. |
| CTRL-045 | Public tracking verification policy. | THR-009, THR-010, THR-011, THR-059 | Blocked by decision | P3-T04, P5-T05 | Product/Core API | Approved policy and tests for status/chat operations. |
| CTRL-046 | Human takeover authorization and Agent kill switch. | THR-006, THR-032, THR-035, THR-043, THR-060 | Accepted direction | P9-T07, P6-T05 | Agent/AI Ops/Auth | Only authorized roles can pause/take over; disabled shows health state. |
| CTRL-047 | Staff/service audit attribution. | THR-002, THR-024, THR-062, THR-067, THR-068 | Accepted direction | P3-T01, P8-T01 | Core API/Auth | Sensitive actions include staff/service identity in audit. |
| CTRL-048 | Public Repair Chat verification/provenance. | THR-009, THR-010, THR-011, THR-059 | Blocked by decision | P5-T06 | Product/Core API | Chat write tests enforce approved customer verification. |
| CTRL-049 | Conversation/checkpoint isolation tests. | THR-037 | Accepted direction | P5-T01, P6 | Agent | Cross-customer fixture proves no state mixing. |
| CTRL-050 | Environment validation and safe production URL/domain config. | THR-001, THR-054, THR-056, THR-066 | Implementation pending | P0-T05, P3-T05 | Platform | Production config validation and link generation tests. |
| CTRL-051 | Telegram/WhatsApp opt-in and legal copy review. | THR-049, THR-050, THR-060 | Blocked by decision | P0-T05, P7, P10 | Product/Legal | Approved copy and channel policy documented. |
| CTRL-052 | Liveness/readiness and operational health. | THR-028, THR-039, THR-040, THR-046, THR-063 | Accepted direction | P9-T02 | Platform/AI Ops | Health distinguishes live/ready/degraded/disabled. |
| CTRL-053 | AI Operations queue/dead-letter/escalation monitoring. | THR-028, THR-040, THR-047 | Accepted direction | P9-T05, P9-T06 | AI Ops | Dashboard shows queue depths, failures, stale tickets. |
| CTRL-054 | Data minimization in Telegram previews and dashboards. | THR-049, THR-061 | Accepted direction | P7, P9 | Product/Escalation | Review fixtures show only necessary context. |
| CTRL-055 | Backup encryption, access control, and retention. | THR-017, THR-023, THR-057, THR-058 | Implementation pending | P10 | Platform | Backup access tests and encrypted backup verification. |
| CTRL-056 | Backup restore testing and rollback exercises. | THR-017, THR-023, THR-057 | Implementation pending | P10 | Platform | Restore drill and rollback exercise pass. |
| CTRL-057 | JSON import dry-run, validation, backup, duplicate handling, cutover, and recovery. | THR-023, THR-057 | Accepted direction | P2-T04 | Core API | Dry-run report and rollback/recovery instructions reviewed. |
| CTRL-058 | Customer deletion process. | THR-058 | Blocked by decision | P0-T05, P10 | Product/Legal/Core API | Deletion request workflow approved and tested. |
| CTRL-059 | Data-retention policy for bookings, messages, media, traces, audit, backups. | THR-047, THR-058 | Blocked by decision | P0-T05, P8, P10 | Product/Legal | Retention matrix approved and enforced by jobs/config. |
| CTRL-060 | Staging isolation and no production customer data in staging. | THR-056 | Implementation pending | P0-T05, P3, P10 | Platform | Staging config/data-source checks pass. |
| CTRL-061 | Product/legal policy review for privacy, consent, estimates, warranty/refund, SLA. | THR-047, THR-049, THR-050, THR-058, THR-060, THR-061, THR-064, THR-065 | Blocked by decision | P0-T05, P7, P10 | Product/Legal | Signed-off policy docs and customer-copy tests. |
| CTRL-062 | CI secret scanning and masked CI logs. | THR-055 | Implementation pending | P3-T06 | CI/CD | Secret scanner blocks commit/build; logs mask secrets. |
| CTRL-063 | Dependency scanning and package review. | THR-052, THR-055, THR-066 | Implementation pending | P3-T06, P10 | Maintainers/CI | Dependency audit/scan gates run in CI. |
| CTRL-064 | Version pinning and compatibility testing for LangGraph/LangChain/WAHA/Redis/BullMQ. | THR-038, THR-052 | Implementation pending | P4, P5, P8, P10 | Maintainers | Lockfile/image version reviews and integration tests. |
| CTRL-065 | Major dependency upgrade review. | THR-052, THR-065 | Implementation pending | Ongoing | Maintainers | Upgrade PR includes changelog/security review. |
| CTRL-066 | Deployment approval and artifact integrity. | THR-053, THR-055 | Implementation pending | P3-T06, P10 | CI/CD/Platform | Only approved artifact can deploy; deploy audit exists. |
| CTRL-067 | Canary rollout and rollback runbook. | THR-053, THR-055 | Implementation pending | P10 | Platform | Canary/rollback exercise completed. |
| CTRL-068 | Incident runbooks and ownership. | THR-053, THR-055 | Implementation pending | P10 | Platform/Product | Incident exercises cover auth, data leak, connector compromise. |

## Coverage Notes

Every Critical and High threat in [threat-register.md](threat-register.md) maps to at least one control
above. Controls marked Accepted direction or Implementation pending are not current runtime controls.
