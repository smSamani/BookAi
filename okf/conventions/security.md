---
type: Engineering Convention
title: Security Conventions and Known Tradeoffs
description: Current auth model, secret handling, and explicitly-acknowledged security tradeoffs — read before touching auth, keys, or staff routes.
resource: ../../
tags: [conventions, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T19:24:11Z
sources:
  - id: server-app
    resource: ../../server/app.js
    title: Staff authentication middleware and protected route boundary
  - id: http-security-config
    resource: ../../server/config/httpSecurity.js
    title: Validated transport, origin, proxy, TLS, header, body, and rate-limit policy
  - id: client-address
    resource: ../../server/security/clientAddress.js
    title: Trusted-proxy and client-address validation
  - id: rate-limiter
    resource: ../../server/security/rateLimiter.js
    title: Bounded in-process rate-limit implementation
  - id: http-security-docs
    resource: ../../server/security/HTTP_SECURITY.md
    title: HTTP transport and abuse-control security contract
  - id: http-security-test
    resource: ../../server/tests/http-security.test.js
    title: Focused HTTP security boundary tests
  - id: admin-settings-store
    resource: ../../server/services/adminSettingsStore.js
    title: Non-secret settings and provider metadata boundary
  - id: runtime-config
    resource: ../../server/config/runtime.js
    title: Explicit persistence-driver and production-like environment validation
  - id: runtime-cutover
    resource: ../../server/db/RUNTIME_CUTOVER.md
    title: Runtime failure, readiness, and rollback rules
  - id: api-contracts
    resource: ../../docs/API_CONTRACTS.md
    title: "'What a real system still needs' — hardening items already tracked"
  - id: adr-001
    resource: ../../docs/architecture/decisions/ADR-001-postgresql-durable-persistence.md
    title: Accepted direction for production persistence and secret-storage constraints
  - id: adr-003
    resource: ../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md
    title: Accepted direction for future Agent service boundary
  - id: adr-005
    resource: ../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted direction for WAHA WhatsApp pilot adapter security
  - id: adr-006
    resource: ../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md
    title: Accepted direction for Telegram escalation authorization
  - id: adr-008
    resource: ../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted direction for LangSmith observability and redaction
  - id: adr-009
    resource: ../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md
    title: Accepted direction for staff auth and service identities
  - id: adr-010
    resource: ../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md
    title: Accepted direction for inbox/outbox idempotency
  - id: adr-012
    resource: ../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md
    title: Accepted WhatsApp unlinked-first identity policy
  - id: media-policy
    resource: ../../server/media/validation/mediaPolicy.js
    title: Bounded media MIME, signature, filename, and image policy
  - id: media-storage
    resource: ../../server/media/storage/protectedFileStorage.js
    title: Private opaque-key media storage boundary
  - id: media-source
    resource: ../../server/media/source/inboundMediaSource.js
    title: Internal provider-media reference boundary
  - id: media-providers
    resource: ../../server/media/providers/imageDescriptionProvider.js
    title: Strict non-diagnostic generated-result validation
  - id: media-doc
    resource: ../../docs/architecture/media-processing-foundation.md
    title: P5-T01C media security and privacy controls
  - id: turn-assembly-doc
    resource: ../../docs/architecture/presence-aware-turn-assembly.md
    title: P5-T01D turn-assembly security and privacy boundary
  - id: turn-assembly-service
    resource: ../../server/services/turnAssembly.js
    title: PostgreSQL-authoritative normalized-turn assembly service
  - id: turn-assembly-tests
    resource: ../../server/tests/turn-assembly.test.js
    title: Turn-assembly security and lifecycle tests
  - id: agent-tool-gateway
    resource: ../../agent/src/tools/gateway.js
    title: P5-T02 fixed Tool Gateway authorization and redacted audit boundary
  - id: agent-tool-client
    resource: ../../agent/src/tools/coreApiClient.js
    title: P5-T02 authenticated fixed-route Core API client
  - id: agent-tool-core-service
    resource: ../../server/services/agentToolCoreService.js
    title: Customer-safe Core API Agent tool service
  - id: agent-tool-tests
    resource: ../../agent/tests/tool-gateway.test.js
    title: P5-T02 Tool Gateway security and redaction tests
  - id: intent-classifier
    resource: ../../agent/src/classification/classifier.js
    title: P5-T03 classifier orchestration and safe audit metadata
  - id: intent-classifier-projection
    resource: ../../agent/src/classification/projection.js
    title: P5-T03 bounded input projection and PII redaction
  - id: intent-classifier-tests
    resource: ../../agent/tests/intent-classifier.test.js
    title: P5-T03 injection, multimodal, provider, and log-redaction tests
  - id: booking-flow
    resource: ../../agent/src/booking/workflow.js
    title: P5-T04 booking workflow authorization and Tool Gateway boundary
  - id: booking-flow-input
    resource: ../../agent/src/booking/input.js
    title: P5-T04 bounded customer-authored input projection
  - id: booking-flow-tests
    resource: ../../agent/tests/booking-flow.test.js
    title: P5-T04 confirmation, restart, and directive redaction tests
  - id: status-flow
    resource: ../../agent/src/status/workflow.js
    title: P5-T05 status workflow authorization and Tool Gateway boundary
  - id: status-flow-input
    resource: ../../agent/src/status/input.js
    title: P5-T05 exact-reference and authored-content projection
  - id: status-flow-tests
    resource: ../../agent/tests/status-flow.test.js
    title: P5-T05 status parsing, lifecycle, retry, restart, and redaction tests
  - id: repair-guidance-input
    resource: ../../agent/src/guidance/input.js
    title: P5-T06 bounded multimodal projection, safety detection, and PII redaction
  - id: repair-guidance-contract
    resource: ../../shared/contracts/repairGuidance.js
    title: P5-T06 strict evidence, plan, state, and directive contracts
  - id: repair-guidance-tests
    resource: ../../agent/tests/guidance-flow.test.js
    title: P5-T06 safety, prompt-injection, boundary, and redaction tests
  - id: telegram-config
    resource: ../../server/config/telegram.js
    title: Telegram token, secret, exact ID, and allow-list validation
  - id: telegram-service
    resource: ../../server/services/telegramAdminService.js
    title: Telegram Webhook authentication and no-side-effect authorization
  - id: telegram-test
    resource: ../../server/tests/telegram-admin.test.js
    title: Synthetic Telegram security boundary tests
  - id: telegram-security-doc
    resource: ../../server/security/SECRETS.md
    title: Telegram secret injection and redaction rules
  - id: staff-auth-docs
    resource: ../../server/security/STAFF_AUTH.md
    title: Implemented staff authentication and RBAC boundary
  - id: staff-passwords
    resource: ../../server/security/passwords.js
    title: Node scrypt password hashing and verification
  - id: staff-permissions
    resource: ../../server/security/permissions.js
    title: Central staff role and permission registry
  - id: staff-cookies
    resource: ../../server/security/cookies.js
    title: Opaque staff session cookie policy
  - id: staff-user-repository
    resource: ../../server/repositories/postgres/postgresStaffUserRepository.js
    title: PostgreSQL staff users, roles, and final-admin protections
  - id: staff-session-repository
    resource: ../../server/repositories/postgres/postgresStaffSessionRepository.js
    title: Hashed PostgreSQL staff sessions
  - id: staff-auth-migration
    resource: ../../server/db/migrations/0004_staff_authentication.sql
    title: Staff users, roles, and sessions migration
  - id: staff-auth-test
    resource: ../../server/tests/staff-auth.test.js
    title: Focused staff authentication and RBAC tests
  - id: service-identity-docs
    resource: ../../server/security/SERVICE_IDENTITIES.md
    title: Implemented scoped service identity and credential boundary
  - id: service-auth
    resource: ../../server/security/serviceAuth.js
    title: Service token generation, parsing, authentication, and scope middleware helpers
  - id: service-identity-repository
    resource: ../../server/repositories/postgres/postgresServiceIdentityRepository.js
    title: PostgreSQL service identity, scope, and credential lifecycle repository
  - id: service-identity-migration
    resource: ../../server/db/migrations/0005_service_identities.sql
    title: Service identity and hashed credential schema migration
  - id: service-identity-test
    resource: ../../server/tests/service-identities.test.js
    title: Focused isolated service identity lifecycle and security tests
  - id: secret-config
    resource: ../../server/config/secrets.js
    title: Central private provider-secret injection and validation
  - id: redaction
    resource: ../../server/security/redaction.js
    title: Recursive secret, header, URL, and error redaction
  - id: secret-docs
    resource: ../../server/security/SECRETS.md
    title: Secret classification and manual migration boundary
  - id: recipient-protector
    resource: ../../server/security/recipientTargetProtector.js
    title: Authenticated recipient-target protection
  - id: recipient-target-config
    resource: ../../server/config/recipientTarget.js
    title: Protected recipient-target configuration
  - id: secret-tests
    resource: ../../server/tests/secrets.test.js
    title: Fictional-secret configuration, settings, redaction, and scanner tests
  - id: secret-audit
    resource: ../../scripts/security/audit-secrets.js
    title: Read-only redacted secret audit command
  - id: database-config
    resource: ../../server/db/config.js
    title: Fail-closed database URL, SSL, and test-target guards
  - id: database-migrations
    resource: ../../server/db/migrations/0003_create_message_and_settings_schema.sql
    title: Non-secret admin settings schema and migration safety
  - id: json-import
    resource: ../../server/db/JSON_IMPORT.md
    title: JSON import backup, target, and secret-handling controls
  - id: contracts-index
    resource: ../../docs/architecture/contracts/README.md
    title: Accepted conceptual contract index
  - id: contract-001
    resource: ../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md
    title: Accepted conceptual contract for normalized inbound messages
  - id: contract-004
    resource: ../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md
    title: Accepted conceptual contract for Tool Gateway requests and results
  - id: contract-005
    resource: ../../docs/architecture/contracts/CONTRACT-005-error-envelope.md
    title: Accepted conceptual contract for error envelopes
  - id: shared-contract-runtime
    resource: ../../shared/contracts/index.js
    title: Shared Zod runtime contract exports
  - id: shared-contract-test
    resource: ../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
  - id: threat-model
    resource: ../../docs/security/threat-model/README.md
    title: Accepted baseline system threat model
  - id: identity-threat-analysis
    resource: ../../docs/security/threat-model/whatsapp-identity-linking.md
    title: Focused WhatsApp identity-linking threat analysis
  - id: security-roadmap
    resource: ../../docs/security/threat-model/security-control-roadmap.md
    title: P0-T04 security control roadmap
  - id: delivery-config
    resource: ../../docs/delivery/configuration-and-secrets.md
    title: Accepted delivery baseline for configuration and secrets
  - id: delivery-readiness
    resource: ../../docs/delivery/operational-readiness-checklist.md
    title: Accepted delivery baseline for production readiness gates
  - id: queue-config
    resource: ../../server/config/queues.js
    title: Fail-closed Redis and BullMQ queue configuration
  - id: queue-connections
    resource: ../../server/queues/redisConnection.js
    title: Centralized Redis connection lifecycle and redacted failures
  - id: queue-runtime
    resource: ../../server/queues/runtime.js
    title: Internal queue health and bounded shutdown
  - id: queue-tests
    resource: ../../server/tests/queue-config.test.js
    title: Queue configuration and test-target safety coverage
  - id: conversation-lock
    resource: ../../server/queues/conversationLock.js
    title: Token-owned Redis conversation lock
  - id: conversation-jobs
    resource: ../../server/queues/conversationJobs.js
    title: Opaque conversation-processing queue payload
  - id: conversation-tests
    resource: ../../server/tests/conversation-ordering.test.js
    title: Conversation-ordering security and isolation verification
  - id: conversation-doc
    resource: ../../docs/architecture/conversation-ordering.md
    title: Conversation-ordering privacy and recovery boundary
  - id: messaging-persistence
    resource: ../../docs/architecture/messaging-persistence.md
    title: P4-T02 messaging persistence sensitive-data boundary
  - id: messaging-repositories
    resource: ../../server/repositories/postgres/messagingValidation.js
    title: Messaging metadata validation and failure redaction
  - id: messaging-migration
    resource: ../../server/db/migrations/0006_messaging_persistence.sql
    title: Messaging protected-field and ownership constraints
  - id: waha-deployment
    resource: ../../docs/delivery/waha-deployment.md
    title: P4-T03 WAHA deployment security boundary and local verification
  - id: waha-compose
    resource: ../../infra/compose/compose.waha.yml
    title: WAHA localhost binding, secret injection, and container hardening
  - id: waha-config-test
    resource: ../../infra/tests/waha-config.test.mjs
    title: Static WAHA security configuration tests
  - id: whatsapp-adapter-doc
    resource: ../../docs/architecture/whatsapp-adapter.md
    title: WhatsApp adapter transport and normalization security boundary
  - id: whatsapp-adapter-test
    resource: ../../server/tests/whatsapp-adapter.test.js
    title: Synthetic WhatsApp adapter security tests
  - id: whatsapp-ingress
    resource: ../../server/services/whatsappIngressService.js
    title: Raw-body HMAC verification and persist-first ingress boundary
  - id: whatsapp-ingress-test
    resource: ../../server/tests/whatsapp-ingress.test.js
    title: Synthetic WhatsApp ingress security and PostgreSQL tests
  - id: unlinked-messaging-migration
    resource: ../../server/db/migrations/0007_unlinked_messaging_identity.sql
    title: Nullable unlinked WhatsApp ownership migration
  - id: delivery-safety-migration
    resource: ../../server/db/migrations/0008_outbound_delivery_prerequisites.sql
    title: Protected recipient and Outbox delivery-safety constraints
  - id: delivery-safety-doc
    resource: ../../docs/architecture/outbox-delivery-safety.md
    title: Protected recipient and Outbox delivery-safety design
  - id: outbox-dispatcher-doc
    resource: ../../docs/architecture/outbox-dispatcher.md
    title: Outbox dispatcher privacy, recovery, and redaction boundary
  - id: outbox-dispatcher-service
    resource: ../../server/services/outboundDeliveryService.js
    title: Outbox delivery failure classification and protected-target boundary
  - id: outbox-dispatcher-test
    resource: ../../server/tests/outbox-dispatcher.test.js
    title: Outbox dispatcher security and queue-payload tests
  - id: master-plan
    resource: ../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Current production hardening and Agent Master Plan
  - id: agent-foundation-doc
    resource: ../../docs/architecture/langgraph-foundation.md
    title: P5-T01 Agent foundation security boundary
  - id: agent-thread-identity
    resource: ../../agent/src/graph/threadIdentity.js
    title: Opaque internal thread and checkpoint namespace validation
  - id: agent-security-tests
    resource: ../../agent/tests/security.test.js
    title: P5-T01 malicious identifier regression tests
  - id: approved-knowledge-doc
    resource: ../../docs/architecture/approved-knowledge-gateway.md
    title: P5-T01A approved knowledge governance and customer-safe gateway
  - id: approved-knowledge-service
    resource: ../../server/services/knowledgeService.js
    title: PostgreSQL-authoritative knowledge lifecycle, authorization, and gateway service
  - id: approved-knowledge-contracts
    resource: ../../shared/contracts/knowledge.js
    title: Bounded knowledge content, request, and customer-safe projection contracts
  - id: approved-knowledge-migration
    resource: ../../server/db/migrations/0011_approved_knowledge_gateway.sql
    title: Additive versioned knowledge and audit schema
  - id: approved-knowledge-permissions
    resource: ../../server/security/permissions.js
    title: Knowledge staff permission and role grants
  - id: approved-knowledge-tests
    resource: ../../server/tests/knowledge-gateway.test.js
    title: Knowledge lifecycle, visibility, audit, and concurrency tests
  - id: langsmith-tracing
    resource: ../../docs/architecture/langsmith-tracing.md
    title: P8-T02 metadata-only LangSmith tracing privacy boundary
  - id: langsmith-tests
    resource: ../../server/tests/langsmith-tracing.test.js
    title: P8-T02 strict trace payload and provider-isolation tests
  - id: trace-redaction-policy
    resource: ../../server/security/tracePiiRedaction.js
    title: Application-owned bounded trace PII redaction policy
  - id: trace-redaction-doc
    resource: ../../docs/architecture/pii-redaction.md
    title: Trace PII redaction and provider-boundary privacy rules
  - id: trace-redaction-tests
    resource: ../../server/tests/trace-pii-redaction.test.js
    title: Trace PII redaction, bounds, determinism, and leak-guard tests
  - id: version-metadata
    resource: ../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 strict safe behavior-version metadata contract
  - id: version-metadata-doc
    resource: ../../docs/architecture/agent-version-metadata.md
    title: P8-T04 provenance, release, and no-content boundary
---

## Current auth model

P3-T01 implements individual staff authentication for the PostgreSQL runtime. Staff sign in through
`POST /api/staff/auth/login`; the server verifies a Node `crypto.scrypt` password hash, creates a database
session containing only a SHA-256 token hash, and sets an opaque `HttpOnly`, `SameSite=Lax` cookie. Protected
staff routes resolve the cookie to a principal and enforce the central permission registry in
[`server/security/permissions.js`](../../server/security/permissions.js). Mutating staff operations attribute
status, assignment, settings, and staff messages to the authenticated principal rather than a client-supplied
actor. The JSON compatibility runtime has no staff-user store and therefore fails closed with a service
unavailable response for protected staff operations; it does not fall back to the former shared token.

This is **Implemented** and **Verified** for the PostgreSQL runtime by the focused auth/RBAC tests and the
safe PostgreSQL API suites. Production account provisioning, external identity integration, MFA, password
recovery, and distributed login-rate limiting remain open decisions. No `STAFF_TOKEN` bearer gate is part of
the current runtime contract.

## Service identities and machine authentication

P3-T02 implements the separate service-principal boundary for future internal services. PostgreSQL stores
service identity names, explicit scopes, credential lifecycle metadata, and only SHA-256 hashes of opaque
`ifix_agent_` tokens. Creation and rotation return plaintext once; normal projections, logs, JSON storage,
and error envelopes do not contain tokens or hashes. Rotation revokes the previous credential immediately,
identity disablement revokes active credentials, and a bounded expiry/cleanup path preserves expired rows for
auditability.

The Core API accepts service credentials only through a single `Authorization: Bearer ...` header. The
server rejects malformed, multiple, empty, oversized, query-string, cookie, and body-based credential
forms, and `requireServiceScope`/`requireAnyServiceScope` enforce scopes server-side. Service principals
remain distinct from `StaffPrincipal`; no service ID is written into existing staff actor foreign keys.
Staff-only management routes use dedicated service-identity and service-credential permissions. JSON mode
fails closed with `service_authentication_unavailable` and has no token store. This is **Implemented** and
**Verified** by the focused isolated PostgreSQL suite. No current Agent/internal business endpoint consumes
the middleware yet; endpoint integration and service-action audit records remain pending.

See [SERVICE_IDENTITIES.md](../../server/security/SERVICE_IDENTITIES.md) for the operational contract.
Environment-based provider-secret injection and service-token transfer rules are **Implemented** for the
application boundary; production platform binding and external rotation remain operator work. See
[SECRETS.md](../../server/security/SECRETS.md).

## Secret storage

P3-T03 makes `GEMINI_API_KEY` and `OPENAI_API_KEY` process-injected provider secrets. The private secret
provider is created during runtime composition and is not enumerable through normal configuration
diagnostics. Missing provider keys disable only the affected voice/model feature; no provider value is
required merely to start unrelated PostgreSQL booking and tracking traffic.

Known secret-bearing settings are rejected by both settings validation paths. Safe references are bounded,
non-credential identifiers and are stored separately from `value_json`; they are metadata only and are not
resolved by repositories. Staff settings responses expose configured/source/reference metadata but never
previews, prefixes, lengths, hashes, or values. Existing non-empty JSON legacy values are detected and
protected from destructive settings writes; no production value was migrated or rotated by this task.

The JSON import tool skips plaintext provider values, preserves explicit safe references where valid, and
redacts report findings. `server/security/redaction.js` handles nested objects, arrays, cycles, headers,
URLs, provider-key-shaped strings, and public error/diagnostic messages. The local `secrets:audit` command
reports paths and classifications without values; platform binding, external rotation, and committed-secret
incident response remain operational work.

## Queue infrastructure boundary

P4-T01 implements the Redis/BullMQ foundation as operational infrastructure only. PostgreSQL remains the
authoritative store for business and future messaging records; Redis keys must not become the sole copy of
bookings, customers, messages, idempotency records, or audit data. Queue URLs and credentials are process
configuration, never committed values, and the validated configuration keeps the raw URL non-enumerable and
reports only a redacted endpoint. Production-like queue startup fails closed when the required Redis URL or
TLS configuration is absent or invalid.

Worker failures are converted to bounded sanitized errors before BullMQ can retain failed-job metadata.
P4-T06 jobs contain only an opaque Outbox ID; message content, recipient identifiers/ciphertext, customer
IDs, keys, and Provider responses never enter Redis. Queue health and dispatcher health are internal
operational results with sanitized connection/failure categories and bounded counts only; public health
projections do not expose Redis endpoints, credentials, payloads, or unrestricted queue controls.
Integration tests require an explicit isolated `TEST_REDIS_URL`, never fall back to runtime Redis, and delete
only generated namespace keys. The corrective run verified all 23 queue cases against a disposable
localhost-only Redis instance; this does not verify production or multi-instance monitoring. Redis
provisioning, multi-instance isolation, and operational monitoring remain pending. The P4-T06 dedicated
Dispatcher suite additionally verified real queue processing, two-Worker competition, PostgreSQL-owned
retry/exhaustion, stale recovery, namespace cleanup, and Redis stop/start recovery; a hard stop requires a
fresh queue runtime and dispatcher restart.

P4-T08 conversation jobs contain only an opaque internal `conversationId`; message text, phone-like values,
channel/external identities, customer data, lock tokens, keys, and Provider responses never enter Redis.
Per-conversation locks use random ownership tokens and compare-and-release/renew operations, so a non-owner
cannot release or extend another Worker lock. PostgreSQL remains authoritative for batch membership, ordering,
lease state, and recovery. The focused live suite verified namespace-scoped cleanup with an outside sentinel,
lock renewal and ownership protection, two-Worker serialization, and Redis stop/start recovery without
`FLUSHALL` or `FLUSHDB`.

## Messaging persistence boundary

P4-T02 adds PostgreSQL records for channel identities, conversations, messages, inbound events, and outbox
messages. P4-T06A adds migration `0008_outbound_delivery_prerequisites.sql` for protected direct WhatsApp
recipient targets, canonical outbound-message enforcement, explicit lease ownership, send phases, and stale
recovery. Raw connector identifiers and recipient plaintext are not stored; channel-neutral projections
expose hashes, presence flags, sanitized text, and bounded redacted failure codes. Metadata rejects
secret-shaped keys, and test fixtures use fictional values only.

`server/security/recipientTargetProtector.js` uses application-injected AES-256-GCM with a random IV and
identity-bound authenticated context. `MESSAGING_IDENTITY_ENCRYPTION_KEY` is distinct from the webhook HMAC
key, never persisted, and required when protected ingress is enabled. General mappings omit ciphertext;
only an explicit delivery-context projection may return the encrypted envelope. Encryption does not settle
retention, erasure, key rotation, or legal policy.

P4-T05 adds connector authentication and webhook verification at the application boundary: raw request
bytes are HMAC-verified before JSON parsing, supported events are persisted in PostgreSQL, duplicate
event/message deliveries are controlled, and JSON mode fails closed when ingress is enabled. The route does
not expose customer existence, enqueue work, create outbox records, or call WAHA. P4-T06 adds the
disabled-by-default scanner/Worker path; its delivery service decrypts the protected target only immediately
before `sendText`, commits `submission_started` first, and quarantines uncertain outcomes. Redis/BullMQ
integration is verified only against the disposable local test target; provider receipt reconciliation,
production operation, and real delivery remain pending.

[ADR-012](../../docs/architecture/decisions/ADR-012-whatsapp-customer-identity-and-conversation-bootstrap.md)
accepts an unlinked-first policy for direct WhatsApp contacts. A connector-authenticated event may be
stored against an unlinked identity and conversation after the future additive migration, but channel
possession, HMAC validity, display name, phone equality, tracking reference, message content, and model
inference are not customer ownership proof. Until an explicit website handoff or audited staff link is
accepted, the Core API must reject booking commits, existing booking reads/changes, Repair Chat access,
sensitive status history, and customer-link operations. Group chats remain outside the initial customer
workflow. This is an accepted direction with implementation pending, not a current runtime control.

## WhatsApp adapter boundary

P4-T04 keeps the WAHA adapter disabled by default and separates connector transport from business logic. The
plain `WAHA_API_KEY` is held as non-enumerable configuration, sent only in the `X-Api-Key` header, and never
placed in a URL, request payload, provider error, or diagnostic output. The adapter rejects unsafe endpoint
URLs, uses bounded response bodies and abortable timeouts, refuses redirects, and maps provider failures to
bounded categories without retaining response bodies.

Inbound normalization uses an explicit allow-list for channel-neutral fields and does not expose WAHA's raw
`_data`, QR/passkey material, or arbitrary provider metadata. Unsupported media is represented as a controlled
unsupported result; it is not guessed into text. P4-T05 verifies raw-body SHA-512 HMAC before parsing, limits
body/header sizes, deduplicates supported event IDs and message IDs, keeps direct first contacts unlinked,
and records group/session-status events without customer records. P4-T06A protects a valid direct
`externalChatId` separately from the identity hash; group `@g.us` targets cannot become sendable. The focused
adapter, protector, ingress, and Outbox tests use fictional payloads only and perform no account pairing or
real send. P4-T06 adds synthetic opaque queue jobs, PostgreSQL delivery verification, and a live disposable
Redis integration gate; ACK processing, production operations, and real outbox delivery remain pending.

## P5-T01 Agent foundation boundary

[ADR-003](../../docs/architecture/decisions/ADR-003-agent-runtime-boundary.md) requires the future Agent
to use a narrowly scoped service identity and typed authenticated Core API interfaces. P5-T01 adds only a
production-disabled deterministic graph module and a test-injected read-only PostgreSQL batch adapter; it
does not create a service identity, public route, model call, tool call, channel send, or direct Agent access
to Core API persistence. The graph state excludes raw phone numbers, external channel IDs, secrets, message
text, media, and customer-facing output. Thread IDs are derived from validated internal conversation UUIDs
with a fixed `conv_` prefix, and checkpoint namespace is application-controlled.

## Approved knowledge security boundary

P5-T01A implements an internal PostgreSQL-backed knowledge boundary, not a generic CMS. Knowledge entries
have stable key/locale identity, immutable-after-review versions, explicit lifecycle transitions, and
same-transaction audit summaries attributed to the authenticated staff principal. The staff API reuses the
existing cookie session and central RBAC registry; actor IDs in request bodies are rejected, and no Agent or
customer identity can mutate knowledge.

The shared contract accepts only bounded structured policy or explanatory guidance JSON. It rejects HTML,
unsafe URLs, secret-like assignments, phone-like values, UUIDs, booking references, oversized content, and
unbounded object keys. Customer-safe gateway results contain only exact-locale, currently effective,
published content and bounded public metadata; drafts, review notes, staff IDs, internal IDs, archived,
future, and expired records remain hidden. The gateway has no public HTTP route and does not use Redis
caching. Content is revalidated before customer-safe projection so malformed persisted content fails closed.

The additive `0011_approved_knowledge_gateway.sql` migration introduces the knowledge and generic audit
tables without seeds or tenant shortcuts. It is verified against isolated PostgreSQL; production migration,
content authoring, review separation-of-duties policy, retention, and Agent integration remain pending.

## Multimodal contract and planned media controls

P5-T01B implements the strict normalized message contract before any future Agent or media processing. It
accepts only opaque internal UUIDs for turn/conversation/batch/part/media/reply references, bounds MIME,
size, duration, text, filenames, and metadata, rejects unknown properties and prototype-pollution keys, and
does not accept phone numbers, provider IDs, raw payloads, secrets, paths, or database URLs as fields. It
does not inspect or transform media.

Any later media pipeline must additionally validate extension, content boundaries, quarantine suspicious
inputs, avoid arbitrary execution, keep original messages durable, bound retries, enforce retention/deletion,
and redact raw media/generated content from external traces by default. No current Agent or media processor
implements those processing controls.

## Future messaging connectors

[ADR-005](../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md) requires the future
WAHA pilot to run privately, use a strong API key, verify webhook authenticity, pin the image version,
persist sensitive session data safely, use a dedicated business number, and keep WAHA-specific payloads
inside the adapter boundary.

[ADR-006](../../docs/architecture/decisions/ADR-006-telegram-escalation-ticket-workflow.md) requires the
future Telegram escalation workflow to accept admin answers only from approved users/chats, deduplicate
Telegram update IDs, minimize PII in Telegram messages, and keep PostgreSQL as the authoritative ticket
store. P4-T07 implements the disabled-by-default admin adapter/Webhook skeleton and synthetic boundary
tests, but not the durable Phase 7 escalation workflow. Real credentials, public registration, real message
verification, WhatsApp connector deployment, real-account pairing, customer linking, and outbox/queue
processing remain separate operational concerns. The 2026-08-04 live gate verified the injected Telegram
Bot with `getMe`, `getWebhookInfo`, and exactly one fixed non-PII test message; public registration and
inbound delivery remain pending.

## Telegram admin skeleton boundary

P4-T07 implements a disabled-by-default native Telegram admin adapter and one private Webhook route. The
Bot token and Webhook secret are process-injected, non-enumerable, bounded, and never placed in ordinary
settings, logs, errors, or command output. The official API URL containing the token is never logged. The
`X-Telegram-Bot-Api-Secret-Token` header is bounded, duplicate values are rejected, and comparison is
constant-time-safe.

Only normalized `message` text updates are supported. Authorization requires both exact canonical decimal
User and Chat IDs from the configured allow-lists; usernames, display names, forwarded identity, and text
are not authority. Unauthorized, bot-authored, unsupported, or duplicate updates have no business side
effects. A bounded process-local cache is acceptable only because this skeleton creates no tickets,
customer state, Redis jobs, Outbox records, or automatic replies. The fixed test-message command can target
only the configured allow-listed test Chat. Live credential, Bot health, Webhook health, and fixed test-message
verification passed on 2026-08-04; public Webhook registration and inbound delivery remain pending.

## WAHA local deployment controls

P4-T03 implements and locally verifies the deployment controls for the pilot container: an official
digest-pinned ARM64 image, `WEBJS`, localhost-only port binding, mandatory injected API and HMAC secrets,
disabled dashboard and Swagger, a named protected session volume, bounded health/restart/resource/log
settings, `no-new-privileges`, capability dropping, and no privileged mode or Docker socket. The pinned
official image retains its default/root identity because it declares no non-root user; the local hardening
does not claim non-root execution. Production HTTPS, reverse-proxy exposure, session backup, secret
platform, real-account pairing, connector monitoring, and production ingress registration remain pending.
The application webhook accepts only authenticated events in PostgreSQL mode; it does not make WAHA live
or accept real traffic by itself.

[ADR-008](../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md) requires future
LangSmith trace export to redact PII and secrets before data leaves the application boundary, while local
audit records remain authoritative. P8-T02 implements the metadata-only profile: only fixed safe metadata is
exported, inputs and outputs are empty, and customer content, provider payloads, secrets, and raw errors are
excluded. P8-T03 adds the mandatory bounded recursive redaction policy and final leak guard before the
provider call; rejection is telemetry-only and does not alter local state. P8-T04 adds only bounded
allow-listed behavior-version identifiers from the PostgreSQL local-run snapshot. Ambient LangChain tracing
enablement fails closed at server/Agent boundaries, and compiled graph execution is guarded before the
installed runtime can export graph state. [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
requires individual staff identities, RBAC, revocable service identities, and production secret
management. [ADR-010](../../docs/architecture/decisions/ADR-010-inbox-outbox-idempotency.md) requires
sensitive inbox/outbox payloads to be protected or minimized. Implementation is pending.

[Shared contracts](../../docs/architecture/contracts/README.md) now define accepted conceptual trust and
privacy boundaries for future runtime schemas. [CONTRACT-001](../../docs/architecture/contracts/CONTRACT-001-normalized-inbound-message.md)
keeps raw connector IDs and payloads at the adapter boundary, [CONTRACT-004](../../docs/architecture/contracts/CONTRACT-004-tool-request-result.md)
separates trusted Tool Gateway context from untrusted model arguments, and [CONTRACT-005](../../docs/architecture/contracts/CONTRACT-005-error-envelope.md)
requires stable sanitized error envelopes. P1-T05 now enforces the current HTTP error envelope and
allow-listed public/staff projections through shared Zod schemas. Future Agent/tool connector boundaries
remain implementation pending.

## P5-T01C media security boundary

P5-T01C keeps provider-media access behind an internal message/asset reference boundary. It does not expose
an arbitrary URL downloader, does not accept `file:`, `data:`, private-host, or customer-controlled fetch
targets, and keeps provider authentication inside the WhatsApp adapter. Downloads are streamed through a
bounded private temporary file, enforce a deadline and hard byte limit, compute a SHA-256 hash, reject unsafe
filenames and MIME/signature mismatches, and quarantine executable/archive or otherwise unsupported content.
Queue payloads contain only an internal processing-job UUID. Media bytes, provider references, generated text,
phone numbers, WhatsApp IDs, credentials, local paths, and raw provider payloads are excluded from normal
logs and result summaries.

The transcription and image-description boundaries accept only validated media and strict bounded outputs.
Image descriptions reject diagnostic, parts, price, warranty, timing, identity, and safety claims. Local
storage and deterministic fake providers are development/test-only; no approved production provider or
object-storage deployment is claimed. Retention and deletion are explicit services, delete bytes before
marking the asset deleted, preserve the canonical message, and use a separate quarantine retention class.
See [media-processing-foundation.md](../../docs/architecture/media-processing-foundation.md).

## P5-T01D turn-assembly security boundary

Presence-aware assembly stores only opaque internal conversation, message, media, and turn identifiers.
The PostgreSQL turn tables are authoritative; the `turn-assembly` queue payload contains only the internal
normalized-turn UUID and no message text, recipient, provider payload, credential, phone number, or local
path. Original message and media provenance is retained through internal foreign keys, while generated
transcript/image-description parts are accepted only from the validated media-result boundary. Presence is
advisory, freshness-bounded, and disabled by default; no live WAHA presence verification is claimed. The
assembler creates no customer reply, Outbox action, or Agent route. See
[presence-aware-turn-assembly.md](../../docs/architecture/presence-aware-turn-assembly.md).

## P5-T02 Agent Tool Gateway security boundary

The Agent Tool Gateway is disabled by default and accepts only the six fixed customer-safe operations in
`agent/src/tools/registry.js`. The Core API validates a PostgreSQL-backed service credential before checking
the least-privilege scope and invoking existing catalog, issue, estimate, service-area, booking, or public
status services. The Agent package has no PostgreSQL, JSON-storage, repository, staff, file, shell, channel,
or generic HTTP tool. The service token is injected through non-enumerable runtime configuration and is not
placed in graph state or logs.

Tool arguments are strict and customer-safe. Booking creation requires trusted confirmation and a stable
idempotency key; the Core API generates the booking reference and owns persistence/replay. Gateway audit
metadata contains only opaque internal IDs, tool/policy status, duration, retry count, idempotency outcome,
and safe error codes. Customer text, contact data, address, postcode, tracking/reference values, tokens,
authorization headers, database URLs, raw responses, SQL, and stack traces are excluded. Read-only calls use
bounded retries; booking writes do not blindly retry uncertain outcomes. No production graph routing, LLM
selection, or customer response is enabled.

## P5-T03 intent-classifier security boundary

The classifier accepts only a validated finalized `NormalizedTurn` projection. It excludes raw media,
provider/channel identifiers, phone numbers, addresses, secrets, URLs, booking-like references, and local
paths; only bounded opaque internal UUID provenance remains. Voice transcripts and image descriptions are
marked generated and untrusted, documents are not parsed, and quarantined generated results are ignored.
Strict enum/result schemas reject unknown intents, extra fields, tool arguments, customer responses, and
private reasoning. Audit metadata contains no customer content or raw provider request/response. The
classifier is disabled by default, has no provider credentials, no database/Core API/Tool Gateway access,
and no production LangGraph or customer-response path.

## P5-T04 booking-flow security boundary

The booking flow accepts only a trusted booking intent or explicit internal invocation and consumes a
validated `NormalizedTurn`, never raw channel/provider payloads. Only customer-authored text and captions
can fill slots or confirm; generated voice transcripts and image descriptions cannot create a trusted
confirmation. Corrections clear the review and marker, cancellation wins over confirmation, and completed
or cancelled workflows cannot submit another booking.

The flow calls only fixed Tool Gateway operations. It does not access Core API persistence directly, calculate
prices, generate references, use `get_public_status`, send channel messages, or create Outbox records. The
review directive masks the phone and omits booking IDs/provider values. The stable booking idempotency key
contains only opaque workflow/review/version values. Address, consent, payment, staff fields, and arbitrary
customer-provided prices are rejected by the current booking tool contract. The flow is disabled by default
and is not registered in global production routing; final customer response generation and delivery remain
pending.

## P5-T05 status-flow security boundary

The status flow accepts only a trusted status intent or explicit internal invocation and consumes a
validated finalized `NormalizedTurn`. Only customer-authored text and selected captions can establish an
exact booking reference; generated transcripts, image descriptions, filenames, provider metadata, and raw
channel payloads are ignored. Partial, wildcard, fuzzy, prefix, name, UUID-like, and ambiguous references
are rejected without a storage search.

The flow calls only the fixed `get_public_status` Tool Gateway operation. It has no direct Core API client,
repository, PostgreSQL business access, staff access, status mutation, Outbox, or channel-send path. The
customer-safe directive omits the reference and suppresses the `found` boolean for not-verified results.
Internal checkpoint state stores the reference only as the bounded lookup input and a one-way fingerprint;
it accepts no phone, email, address, postcode, provider identifier, provider payload, secret, or staff data.
The current gateway contract has no verification field, so `awaiting_verification` is reserved but unreachable
and no local verification value is invented. The flow is disabled by default, has bounded retry/timeout/expiry
controls, and completed workflows cannot perform a second lookup on resume.

## P5-T06 repair-guidance security boundary

The repair-guidance flow accepts only a finalized normalized turn and a trusted repair-guidance intent (or
explicit internal invocation). It projects authored text/captions and usable generated transcript/image
observations into bounded claims, marks generated evidence untrusted, and excludes raw media, provider
payloads, channel IDs, filenames, paths, URLs, phone/email/address values, secrets, failed/quarantined
outputs, and private reasoning. Durable claims redact identifier-like and contact-like content; structured
logs must not record customer content.

Safety signals are narrow and authored-signal precedence is fail-closed. Urgent or unclear safety suppresses
routine guidance, does not generate handling instructions, and uses only fixed approved policy keys. Prompt
injection, unsupported price/warranty/diagnosis/parts/time requests, and high-risk handling requests cannot
select tools or knowledge sources. The flow has no direct Core API, repository, business Tool Gateway,
booking, status mutation, Outbox, WhatsApp, or Telegram access. Checkpoint state is isolated under
`ifixnow.guidance.v1` and remains orchestration state rather than business authority.

[P0-T04 threat model](../../docs/security/threat-model/README.md) is now the baseline security-risk
inventory. It documents risks and maps mitigations in
[security-control-roadmap.md](../../docs/security/threat-model/security-control-roadmap.md). P3-T04 now
verifies the application HTTP controls described below; deployment, edge, certificate, distributed, and
operational controls remain pending unless explicitly verified here.

[P0-T05 delivery configuration](../../docs/delivery/configuration-and-secrets.md) and
[operational readiness](../../docs/delivery/operational-readiness-checklist.md) add accepted delivery
direction for production fail-closed startup, platform secret injection, no production secrets in JSON,
restricted production CORS, HTTPS-only production URLs, environment-specific connector credentials,
CI/CD secret masking, health/readiness gates, incident ownership, and backup/restore gates.
Implementation is pending.

## HTTP transport and abuse controls

P3-T04 implements a centralized Node HTTP boundary in `server/app.js` with validated configuration from
`server/config/httpSecurity.js`. `ALLOWED_ORIGINS` is an exact scheme/host/port allow-list; wildcard origins,
origin suffix matching, arbitrary reflection, and credentialed wildcard responses are rejected in
production-like environments. Public requests may be originless, while production-like staff login and cookie
mutations require an approved `Origin` (or an explicitly enabled safe `Referer` fallback). Preflight responses list only
the approved methods and headers, include `Vary: Origin`, and expose credentials only on approved staff/admin
cookie routes. `CORS_ORIGIN` remains a legacy exact-origin alias for compatibility, not a wildcard policy.

Trusted proxy hops are explicitly configured. Host, forwarding headers, and effective protocol are validated
before routing; production-like traffic requires HTTPS, and HSTS is emitted only for secure requests when
explicitly enabled behind a trusted TLS-terminating proxy. The server emits `nosniff`, frame, referrer,
permissions, CSP, cache, request-ID, and production COOP headers, and rejects `TRACE` plus unsupported methods.
The CSP is intentionally aligned with current Google Maps/fonts and inline-style dependencies; removing
`unsafe-inline` requires a separate frontend asset decision.

Request headers and JSON bodies have bounded limits by endpoint category. Login, service-auth failures, staff
administration, service identity, booking, estimate, Repair Chat, and voice traffic have distinct in-process
limits; `429` responses use the standard error envelope and bounded `Retry-After`. A general limiter rule is
available for a future public fallback but is not applied to all routes today. Keys are hashed
and contain no raw email, token, or IP. Health/liveness/readiness paths remain available when ordinary public
categories are saturated. Redis/BullMQ, shared/distributed counters, edge/WAF limits, and production proxy
provisioning remain implementation or operations work.

## What NOT to do

- Don't log request bodies wholesale on staff routes — `intake`/`customer` fields carry PII (name, phone,
  email) and are only meant to reach staff-facing responses (`technicianBooking()`), never the public
  ones (`publicBooking()`).
- Don't add a new secret-bearing field to `BookingData`/`BackendBooking` without checking whether
  `publicBooking()` needs to explicitly exclude it — the public/staff split is manual (two functions in
  `server/app.js`), not automatic.
- Don't reintroduce a shared bearer token or accept client-supplied staff identity/role fields. Staff routes
  must resolve an authenticated PostgreSQL principal and enforce a named permission.
- Don't commit anything to `server/storage/*.json` or `.env`/`.env.local` — all are gitignored on purpose;
  verify `git status` before staging if you've been editing config locally.
- Don't add a route-specific CORS response, trust arbitrary forwarding headers, disable production HTTPS,
  or use raw identity values as limiter keys. Reuse the centralized transport configuration and helpers.

## If asked to change auth or secret handling

Treat the implemented PostgreSQL staff auth model and [ADR-009](../../docs/architecture/decisions/ADR-009-staff-auth-service-identities.md)
as the current boundary. Changes to identity providers, MFA, password recovery, session policy, service
credentials, or secret migration require a focused task and explicit security review.
