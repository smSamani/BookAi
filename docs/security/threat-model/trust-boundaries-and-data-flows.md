# Trust Boundaries and Data Flows

Status: Accepted baseline threat model
Control implementation: Pending unless explicitly verified

## Boundary Register

| Boundary | Data crossing | Direction | Authentication | Integrity protection | Confidentiality protection | Replay risk | Availability dependency | Current state | Required future control |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Customer browser <-> Public internet | SPA assets, form input, references, chat | Both | None | HTTPS assumed only in production | TLS assumed only in production | Medium | Browser/network | Local/dev only; no deployment defined | TLS, secure headers, public rate limits |
| Public internet <-> Reverse proxy | HTTP requests | Both | None/public | Proxy controls pending | TLS termination assumed | Medium | Proxy | Not implemented | Hardened proxy, TLS, headers, request limits |
| Reverse proxy <-> Frontend | Static assets | Outbound | None | Build integrity pending | Internal/private origin | Low | Hosting | Not implemented | Deployment plan, artifact integrity |
| Reverse proxy <-> Core API | `/api/*` JSON | Both | Public or staff token today | App validation only | Internal network assumed | Medium | API host | Not implemented as proxy | Private upstream, mTLS or network controls where appropriate |
| Staff browser <-> Staff endpoints | Staff booking/admin data | Both | Optional shared `STAFF_TOKEN` | Limited server validation | Depends on deployment TLS | High | Core API | Open when token absent | Individual staff auth, RBAC, revocation, fail-closed startup |
| WAHA <-> Webhook ingress | WhatsApp events/receipts | Inbound | Not implemented | Not implemented | Not implemented | High | Connector/API | No WAHA | Private WAHA, API key, HMAC, replay protection |
| Telegram <-> Telegram webhook ingress | Updates/admin replies | Inbound | Not implemented | Not implemented | Not implemented | High | Telegram/API | No bot | Secret token, allow-list, update dedupe |
| Webhook ingress <-> PostgreSQL | Inbound events/messages | Both | Service identity pending | Transactions/constraints pending | DB controls pending | Medium | PostgreSQL | Not implemented | Persist-before-process, constraints, encryption policy |
| Webhook ingress <-> Redis/BullMQ | Job references | Outbound | Redis auth pending | Queue job integrity pending | Redis network/secret pending | High | Redis | Not implemented | Jobs reference DB records, Redis private/authenticated |
| Queue <-> Agent worker | Job IDs, run triggers | Both | Worker identity pending | Locks/idempotency pending | Internal network pending | High | Redis/worker | Not implemented | Per-conversation ordering, safe locks, retries |
| Agent worker <-> Typed Tool Gateway | Tool requests/results | Both | Service identity pending | Typed schemas pending | Internal/API auth pending | Medium | Core API | Not implemented | Allow-list, trusted context, customer scope |
| Typed Tool Gateway <-> Core API | Customer-safe API calls | Both | Service identity pending | API validation pending | Internal/API auth pending | Medium | Core API | Not implemented | Least-privilege scopes, audit, idempotency |
| Core API <-> PostgreSQL | Business records | Both | DB credentials pending | Transactions/constraints pending | DB/network encryption pending | Low | DB | Not implemented; JSON active | Migrations, constraints, backup/restore |
| Application <-> External AI provider | Voice/text prompts/results | Both | API key/env/admin JSON today | Provider response parsing | HTTPS to provider | Medium | Provider | Voice service calls Gemini/OpenAI when configured | Secret management, prompt minimization, error sanitization |
| Application <-> LangSmith | Traces/evaluations | Outbound | API key pending | Redaction pending | HTTPS/vendor controls | Low | LangSmith | Not implemented | App-side redaction, sampling, local audit fallback |
| Application <-> Secret-management platform | Secrets/config | Both | Platform identity pending | Platform controls pending | Platform encryption pending | Low | Platform | Env files and plaintext admin JSON today | Secret injection, rotation, no plaintext JSON secrets |
| Operators <-> Production infrastructure | Admin/ops actions | Both | Platform auth pending | Audit pending | Platform controls pending | Medium | Platform | Not documented | Least privilege, audit, break-glass, runbooks |
| CI/CD <-> Deployment environment | Artifacts, secrets | Both | CI identity pending | Artifact signing/checks pending | CI secrets pending | Medium | CI/platform | No CI/CD found | Deployment approval, secret scanning, rollback |
| Production <-> Backup storage | Database/backups | Outbound/inbound | Backup identity pending | Backup integrity checks pending | Encryption pending | Low | Backup provider | Not implemented | Encrypted backups, restore tests, retention |

## Current Prototype Architecture

```mermaid
flowchart LR
  Browser["Customer/staff browser"] --> SPA["React SPA"]
  SPA --> Client["src/api/client.ts"]
  Client --> API["server/app.js Core API"]
  API --> Catalog["catalogService"]
  API --> Estimate["estimateService"]
  API --> Area["serviceAreaService"]
  API --> Voice["voiceService"]
  API --> BookingJSON[("server/storage/bookings.json")]
  API --> SettingsJSON[("server/storage/admin-settings.json")]
  Voice --> AI["Gemini/OpenAI when configured"]
  SPA -. "fallback" .-> Mock["mockApi in-memory repairStore"]
```

## Target Production Architecture

```mermaid
flowchart LR
  Browser["Customer browser"] --> Proxy["Reverse proxy/TLS"]
  Staff["Staff browser"] --> Proxy
  Proxy --> Frontend["Frontend"]
  Proxy --> API["Core API"]
  API --> PG[("PostgreSQL")]
  API --> Secrets["Secret platform"]
  WAHA["WAHA private connector"] --> Ingress["Webhook ingress"]
  Telegram["Telegram bot"] --> Ingress
  Ingress --> PG
  Ingress --> Redis["Redis/BullMQ"]
  Redis --> Agent["Agent worker / LangGraph"]
  Agent --> Tools["Typed Tool Gateway"]
  Tools --> API
  Agent --> Outbox[("PostgreSQL outbox")]
  Outbox --> Dispatcher["Outbox dispatcher"]
  Dispatcher --> WAHA
  Dispatcher --> Telegram
  Agent --> Audit[("Local audit")]
  Agent -. "redacted" .-> LangSmith["LangSmith"]
  Ops["AI Operations"] --> API
  Ops --> LangSmith
```

## Website Booking Creation

```mermaid
sequenceDiagram
  participant Browser
  participant Frontend
  participant API as Core API
  participant Store as JSON Store
  Browser->>Frontend: Enter customer/device/issue details
  Frontend->>Frontend: Compute USD preview estimate
  Frontend->>API: POST /api/bookings with client estimate
  API->>API: Validate minimal required fields
  API->>Store: Append booking JSON
  Store-->>API: Booking with ATA reference
  API-->>Frontend: Public booking projection
  Frontend-->>Browser: Show reference
  Frontend-. "if API unreachable" .-> Frontend: Create browser-only REP-26 reference
```

## Public Tracking

```mermaid
sequenceDiagram
  participant Browser
  participant API as Core API
  participant Store as JSON Store
  Browser->>API: GET /api/bookings/{reference}/status
  API->>Store: Lookup by id or reference
  Store-->>API: Booking record
  API-->>Browser: publicBooking projection including status, history, messages, assignedTechnician
  Browser->>API: POST /api/bookings/{reference}/messages
  API->>Store: Append customer message
  API-->>Browser: Updated public booking projection
```

## WhatsApp Inbound Flow

```mermaid
sequenceDiagram
  participant WAHA
  participant Ingress
  participant DB as PostgreSQL
  participant Q as BullMQ
  participant Agent
  WAHA->>Ingress: Webhook event
  Ingress->>Ingress: Verify connector auth and replay protection
  Ingress->>DB: Persist inbound event/message
  Ingress->>Q: Enqueue job with DB record reference
  Q->>Agent: Process ordered conversation job
```

## WhatsApp Outbound Flow

```mermaid
sequenceDiagram
  participant Agent
  participant DB as PostgreSQL
  participant Q as BullMQ
  participant Dispatcher
  participant WAHA
  Agent->>DB: Create outbox message
  Agent->>Q: Queue dispatch job
  Q->>Dispatcher: Claim pending outbox work
  Dispatcher->>WAHA: Send via adapter
  Dispatcher->>DB: Record delivery attempt/state
```

## Telegram Escalation

```mermaid
sequenceDiagram
  participant Agent
  participant DB as PostgreSQL
  participant Q as BullMQ
  participant Telegram
  participant Admin
  Agent->>DB: Create durable escalation ticket
  Agent->>DB: Create customer acknowledgement outbox message
  Agent->>Q: Queue Telegram notification
  Q->>Telegram: Notify allow-listed admin chat
  Admin->>Telegram: Reply to ticket message
  Telegram->>DB: Correlate update to ticket
  DB->>Q: Queue customer answer delivery
```

## Agent Tool Call

```mermaid
sequenceDiagram
  participant Graph as LangGraph node
  participant Tool as Typed Tool Gateway
  participant API as Core API
  participant DB as PostgreSQL
  Graph->>Tool: ToolRequest with trustedContext + untrusted modelArguments
  Tool->>Tool: Validate tool, scope, arguments, idempotency
  Tool->>API: Customer-safe authenticated request
  API->>DB: Authoritative read/write
  API-->>Tool: Customer-safe result
  Tool-->>Graph: ToolResult with authority and audit metadata
```

## LangSmith Trace Export

```mermaid
sequenceDiagram
  participant Agent
  participant Audit as Local audit
  participant Redactor
  participant LangSmith
  Agent->>Audit: Store local run summary
  Agent->>Redactor: Prepare trace candidate
  Redactor->>Redactor: Remove PII, secrets, tracking references, chain-of-thought
  Redactor-->>LangSmith: Export sanitized trace if enabled
  LangSmith-->>Agent: Trace reference
```

## Current Versus Required Controls

Current controls are limited to application validation, an optional staff token, response masking for key
previews, gitignored local data, and request-size limiting. Required future controls include
fail-closed auth, RBAC, service identity, secret management, PostgreSQL transactions and constraints,
webhook verification, inbox/outbox, idempotency, queue locking, adapter boundaries, redaction, local
audit, health/readiness, deployment hardening, and backup/restore testing.
