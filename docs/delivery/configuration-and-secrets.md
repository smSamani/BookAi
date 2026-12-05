# Configuration and Secrets

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define configuration categories, ownership, secret-handling rules, domain/URL responsibilities, and
future feature flags. This document does not create or modify environment files, secrets, runtime config
loaders, or validation code.

## Current State

- Root `.env.example` documents public frontend build-time configuration:
  - `VITE_API_BASE_URL`
  - `VITE_GOOGLE_MAPS_API_KEY`
- `server/.env.example` documents backend process configuration:
  - AI provider keys, model alias, runtime, HTTP security settings, and queue foundation settings.
- `server/index.js` loads `server/.env` when present.
- `server/app.js` applies validated exact-origin CORS, proxy-aware HTTPS, security headers, bounded
  request limits, and single-process category rate limits through `server/config/httpSecurity.js`.
- `src/api/client.ts` defaults the API base URL to a local backend.
- Provider values are injected through the application secret boundary; ordinary settings do not accept or
  return provider values.

Accepted delivery direction and implementation pending:

- Production configuration must be validated at startup or deployment time.
- Production startup must fail closed for missing critical configuration.
- Secrets must be injected by the deployment platform or secret-management system.
- Production secrets must not be stored in JSON.
- Production deployment must supply an explicit exact-origin allow-list, trusted proxy policy, and HTTPS
  termination. The application-side checks are implemented; deployment evidence and distributed/edge limits
  remain pending.
- P8-T09 pull-request and main-branch release-gate jobs use no production secrets, staging credentials, or
  live providers. The verifier scrubs production-like child-process environment variables and emits only a
  bounded evidence manifest; trusted release profiles require explicitly supplied, schema-validated evidence.

## Configuration Categories

| Category | Current state | Accepted delivery direction |
| --- | --- | --- |
| Public frontend configuration | `VITE_*` build-time values. | Public only; no secrets; environment-specific artifact configuration. |
| Server runtime configuration | `server/.env` and process env. | Validated on startup; fail closed in production. |
| Database configuration | No runtime PostgreSQL config. | Secret database credentials from platform; no production defaults. |
| Redis/queue configuration | `server/config/queues.js` validates the optional local queue foundation; no Redis service is provisioned. | Secret Redis credentials from platform; Redis is operational only and production startup fails closed when queues are required. |
| Staff authentication configuration | Optional shared `STAFF_TOKEN`. | Individual staff auth and RBAC required in production. |
| Service identity configuration | Not implemented. | Separate revocable service credentials with least privilege. |
| WAHA configuration | Not implemented. | Private internal URL, secret API key, pinned version, protected session. |
| Telegram configuration | Not implemented. | Secret bot token, webhook secret, allow-listed admin chats/users. |
| Model-provider configuration | Env keys or admin JSON. | Secrets from platform; no plaintext production JSON keys. |
| LangSmith configuration | Not implemented. | Environment-specific project and secret key after redaction controls. |
| URL/domain configuration | Local defaults. | Environment-specific, HTTPS in production, validated before release. |
| Logging configuration | Console only. | Structured logs with request IDs, release SHA, env identity, secret masking. |
| Feature flags | Not implemented. | Explicit flags, fail-safe defaults, audit for security-critical flags. |
| Operational thresholds | Not implemented. | Environment-specific thresholds reviewed before production. |

## Required Rules

1. Secrets must not be committed.
2. Production secrets must not be stored in JSON.
3. Secrets must be injected by the deployment platform.
4. Environment variables must be validated at startup.
5. Production startup must fail when critical configuration is missing.
6. Development may use safe local defaults only where explicitly allowed.
7. Production must not use wildcard CORS.
8. Production must not use localhost URLs.
9. Production must not use staging URLs.
10. Tracking links must come from validated configuration.
11. WAHA API keys are secret.
12. WAHA session data is secret.
13. Telegram bot token is secret.
14. Model provider keys are secret.
15. LangSmith API key is secret.
16. Database credentials are secret.
17. Redis credentials are secret.
18. Service credentials are secret.
19. Staff session-signing keys are secret.
20. Secrets must not be logged.
21. Secret rotation must be supported.
22. Secret revocation must be supported.
23. CI/CD must mask secrets.
24. Secret changes must not require source-code changes.
25. `.env.example` may contain names and safe descriptions, never real values.
26. Frontend-exposed variables must never contain secrets.
27. Browser-delivered configuration must be treated as public.

## Configuration Ownership

Exact production values and hosting remain deferred. The implemented queue foundation uses the variable
names below and future messaging work must preserve their ownership and startup behavior.

| Variable/category | Owner | Secret? | Required environments | Startup requirement | Rotation requirement |
| ----------------- | ----- | ------: | --------------------- | ------------------- | -------------------- |
| Public website URL | Platform/Frontend | No | Staging, production | Validate absolute HTTPS outside local/dev. | Change requires smoke tests. |
| Core API base URL | Platform/Frontend/Core API | No | All | Validate environment-specific host; production cannot use localhost/staging. | Change requires frontend/API smoke tests. |
| Tracking URL base | Platform/Core API | No | All customer-facing envs | Validate customer-facing base and URL encoding behavior. | Change requires tracking-link smoke test. |
| Staff dashboard URL | Platform/Auth | No | Staging, production | Validate HTTPS and staff auth protection. | Change requires staff smoke test. |
| CORS allowed origins | Platform/Core API | No | All | Development may be broad; production must be explicit and non-wildcard. | Review on every public domain change. |
| Core API host/port | Platform/Core API | No | All | Validate bind address for environment. | Not secret; deployment restart required. |
| PostgreSQL connection | Platform/Core API | Yes | Test, staging, production | Required once PostgreSQL is implemented; production fails closed if absent. | Platform-managed credential rotation. |
| Redis connection | Platform/Workers | Yes | Test, staging, production once queues exist | Required for worker readiness; production queues fail closed if absent. | Platform-managed credential rotation. |
| Staff auth provider/session config | Auth/Core API | Secret/mixed | Staging, production | Production fails closed if absent or weak. | Revocation and key rotation required. |
| Agent service identity | Auth/Agent/Core API | Yes | Test, staging, production once Agent exists | Required for Agent startup and Core API tool access. | Revocation and rotation required. |
| WAHA internal URL | Platform/Messaging | No internal | Staging, production once WAHA exists | Must be private/internal, never customer-facing. | Change requires connector health tests. |
| WAHA API key | Platform/Messaging | Yes | Staging, production once WAHA exists | Required; missing key disables connector. | Rotation and revocation required. |
| WAHA session storage | Platform/Messaging | Yes | Staging, production once WAHA exists | Persistent protected storage required. | Backup/restore policy pending. |
| Telegram bot token | Platform/Escalation | Yes | Staging, production once Telegram exists | Required for bot startup. | Rotation and revocation required. |
| Telegram webhook secret | Platform/Escalation | Yes | Staging, production once Telegram exists | Required for webhook validation. | Rotation required. |
| Telegram admin allow-list | Product/Auth/Escalation | Sensitive | Staging, production once Telegram exists | Required before accepting admin replies. | Reviewable without source changes. |
| Model provider keys | Platform/Agent/Core API | Yes | Staging, production when external AI enabled | Required only for enabled providers; no plaintext production JSON. | Rotation and revocation required. |
| LangSmith project/environment | Agent/AI Ops | No internal | Staging, production when tracing enabled | Must be environment-specific. | Review on tracing policy changes. |
| LangSmith API key | Platform/Agent | Yes | Staging, production when tracing enabled | Required only when tracing enabled. | Rotation and revocation required. |
| Logging level and sink | Platform/Ops | Mixed | Staging, production | Must not log secrets or raw PII. | Change requires log review. |
| Operational thresholds | Platform/AI Ops | No internal | Staging, production | Required before alerting gates. | Review after incidents. |
| Feature flags | Product/Platform/Ops | No internal | All | Security-critical flags fail safe. | Changes must be audited. |

## Domain and URL Responsibilities

- Public website URL: owned by Platform/Frontend; production must use HTTPS.
- Core API base URL: owned by Platform/Core API; public route goes through reverse proxy.
- Tracking URL base: owned by Core API/Platform; all references are URL-encoded.
- Staff dashboard URL: owned by Platform/Auth; must be protected by staff auth.
- WAHA internal URL: owned by Platform/Messaging; private network only.
- Telegram webhook URL: owned by Platform/Escalation; public only through verified webhook boundary.
- LangSmith project/environment: owned by Agent/AI Ops; staging and production are separate.
- CORS allowed origins: owned by Platform/Core API; production is explicit and non-wildcard.
- Callback/webhook URLs: owned by Platform/Messaging/Escalation; environment-specific.
- Health-check URLs: owned by Platform/Ops; public checks expose minimal data.

Required URL rules:

1. URLs must be environment-specific.
2. Production URLs must use HTTPS.
3. Customer-facing URLs must never use internal service names.
4. Internal URLs must not be exposed to customers.
5. Tracking references must be URL-encoded.
6. Staff or service credentials must never appear in URLs.
7. Production URLs must be validated at startup or deployment time.
8. Localhost is prohibited in production configuration.
9. Staging domains are prohibited in production messages.
10. URL changes require smoke tests.

## Feature Flags

Future flags:

| Flag | Owner | Production default | Required behavior |
| --- | --- | --- | --- |
| Agent globally enabled | Product/AI Ops | False until gates pass | When false, website booking and tracking remain available. |
| WhatsApp intake enabled | Product/Messaging | False until connector gates pass | When false, inbound connector messages are not accepted for automation. |
| Outbound WhatsApp enabled | Messaging/Ops | False until outbox gates pass | When false, outbox retains unsent responses. |
| Telegram escalation enabled | Product/Escalation | False until allow-list gates pass | When false, Agent uses approved non-Telegram fallback response. |
| Production mock fallback enabled | Frontend/Ops | Always false | Production must fail safe, not create browser-only successful bookings. |
| Human takeover enabled | Product/Support | True when Agent automation is enabled | Staff takeover path must remain available. |
| LangSmith tracing enabled | Agent/AI Ops | False until redaction gates pass | When false, local audit remains authoritative. |
| Voice-note processing enabled | Product/Core API | False until provider/privacy gates pass | Disabled state must be customer-safe. |
| Media processing enabled | Product/Core API | False until media policy gates pass | Unsupported media must be rejected safely. |

Security-critical flags must fail safe. A missing, malformed, or ambiguous production value must disable
automation rather than broaden access or claim successful delivery.

## Open Configuration Decisions

- Secret-management platform.
- Auth provider and session-signing mechanism.
- Exact production variable names.
- Secret rotation schedule.
- Revocation workflow.
- DNS provider.
- Exact staging and production domains.
- Tracking URL policy.
- Model-provider and LangSmith regions.
- Operational thresholds.
- Feature-flag storage and audit mechanism.
