# Deployment Architecture

Status: Accepted delivery baseline
Implementation: Pending

## Purpose

Define the target deployment architecture for iFixNow without creating infrastructure. The repository now
has a P8-T09 CI release-verification workflow, but still has no Dockerfile, production IaC, production
reverse proxy, production database/Redis service, deployment job, Agent service, production connector,
monitoring stack, or backup system.

## Target Deployable Units

| Component | Current state | Target role | Public/private | Persistent volume | Backup requirement |
| --- | --- | --- | --- | --- | --- |
| Reverse proxy | Not implemented | Public edge, TLS, routing, rate limits, secure headers, webhook paths. | Public edge | No | Config backed up with deployment records. |
| Frontend static application | Vite app, local dev/build only | Customer website and staff dashboard static artifact. | Public | No | Artifact retained for rollback. |
| Core API | Plain Node HTTP server | Authoritative business API and staff/customer-safe projections. | Private behind proxy, public paths routed through proxy | No local business volume after PostgreSQL cutover | Release artifact and config records. |
| Agent worker/service | Not implemented | Separate customer orchestration runtime. | Private | No authoritative business volume | Local audit in PostgreSQL; artifact retained. |
| Outbound worker | Not implemented | Dispatch outbox messages through channel adapters. | Private | No | Outbox records in PostgreSQL. |
| Other queue workers | Not implemented | Retry, dead-letter, debounce, reconciliation, evaluation, and maintenance work. | Private | No | Authoritative records in PostgreSQL. |
| PostgreSQL | Schema file only, not runtime | Authoritative production business persistence. | Private data network | Yes | Automated encrypted backups and restore tests. |
| Redis | Not implemented | BullMQ operational queue infrastructure. | Private data network | Maybe operational persistence | Not authoritative backup data. |
| WAHA | Not implemented | WhatsApp pilot connector behind adapter. | Private connector network | Session storage | Protected session backup only if safe and supported. |
| Telegram webhook/bot integration | Not implemented | Admin notification/reply channel for escalations. | Webhook public through proxy, bot logic private | No authoritative state | Tickets in PostgreSQL. |
| Monitoring/logging | Not implemented | Logs, metrics, health, queue, connector, backup, and deployment visibility. | Management/internal | Platform-dependent | Retention policy pending. |
| Backup system | Not implemented | PostgreSQL backup, restore testing, and recovery evidence. | Private/management | Backup storage | Encrypted backup storage with retention. |

## Deployment Clarifications

- Separate runtime does not require a separate repository.
- Early deployment may use one host or one Compose stack.
- Runtime processes must remain independently restartable.
- Kubernetes is not required for initial deployment.
- Exact hosting provider remains open.
- WAHA must be private-network only.
- PostgreSQL and Redis must not be publicly exposed.
- The reverse proxy is the public entry point.
- TLS terminates at the reverse proxy or approved managed edge.
- Internal services require authenticated communication where relevant.

## Network Zones

| Zone | Purpose | Components | Required controls |
| --- | --- | --- | --- |
| Public edge | Internet-facing HTTP(S) entry. | Reverse proxy, public webhook routes. | TLS, rate limits, secure headers, request-size limits, minimal public health. |
| Application network | Internal app-to-app traffic. | Core API, frontend artifact server if separate, Agent, workers, bot handlers. | Service auth where relevant, private routing, release identity. |
| Data network | Persistence and queue dependencies. | PostgreSQL, Redis. | Private only, credentials required, backups for PostgreSQL. |
| Connector network | Channel connector access. | WAHA, adapter/dispatcher paths. | Private WAHA API, strong key, protected session, health monitoring. |
| Management/operations access | Deployment and operational visibility. | CI/CD, logs, metrics, AI Ops, backup operations. | RBAC, audit attribution, secret masking. |
| External SaaS dependencies | Approved external providers. | Model providers, LangSmith, Telegram, future official WhatsApp API. | Environment-specific credentials, redaction, retry/fallback policy. |
| Backup storage | Recovery data. | PostgreSQL backups, approved secret/session backups. | Encryption, restricted access, retention, restore tests. |

## Component Connectivity

| Component | Incoming connections | Outgoing connections | Authentication | Health endpoint | Restart behavior | Scaling direction |
| --- | --- | --- | --- | --- | --- | --- |
| Reverse proxy | Public HTTPS. | Frontend, Core API, webhook handlers. | Edge config and management auth. | Public minimal and private detailed checks. | Restart without losing data. | Horizontal or managed edge later. |
| Frontend static app | Public via proxy. | Browser calls Core API public/staff routes. | Staff auth handled by Core API; no frontend secrets. | Static artifact availability. | Restart safe. | CDN/static scaling later. |
| Core API | Proxy and internal service calls. | PostgreSQL, Redis if needed, providers for existing voice, internal services later. | Staff auth, service identities, DB credentials. | Liveness and readiness; detailed private checks later. | Restart must not lose authoritative data. | Horizontal after DB/queue/idempotency gates. |
| Agent service | Queue jobs or internal triggers. | Core API Tool Gateway, PostgreSQL checkpoints/audit, Redis queues, LangSmith if enabled. | Service identity and dependency credentials. | Liveness/readiness/disabled state. | Restart resumes from durable records. | No horizontal scaling before ordering/locking. |
| Workers | Queue jobs. | PostgreSQL, Redis, adapters. | Service identities. | Worker health, queue lag, dead-letter status. | Restart resumes accepted work. | Concurrency controlled per queue and conversation. |
| PostgreSQL | Core API, Agent, workers. | Backup storage. | Database credentials. | Private readiness check. | Managed restart with recovery. | Managed vertical/read replica decisions deferred. |
| Redis | Workers/Core API as queue clients. | None except persistence if configured. | Redis credentials/private network. | Private readiness and queue health. | Loss must not corrupt authoritative data. | Topology deferred. |
| WAHA | Adapter/dispatcher only. | WhatsApp Web network. | WAHA API key and private network. | Session health states. | Restart preserves session if storage survives. | Scaling deferred until connector constraints known. |
| Telegram bot/webhook | Proxy webhook from Telegram. | Telegram API, Core API/outbox. | Webhook secret, bot token, admin allow-list. | Bot/webhook health. | Restart deduplicates update IDs. | Topology deferred. |
| Monitoring/logging | Services emit logs/metrics. | Alerting/on-call provider. | Staff/Ops RBAC. | Monitoring self-health. | Restart preserves retained data by platform. | Platform choice deferred. |
| Backup system | Scheduled jobs or platform hooks. | PostgreSQL, backup storage. | Backup credentials. | Backup success/failure checks. | Failed backup alerts. | Provider choice deferred. |

## Minimal Staging Topology

```mermaid
flowchart LR
  Browser["Staff/customer test browser"] --> Edge["Staging reverse proxy (HTTPS)"]
  Edge --> Web["Frontend static artifact"]
  Edge --> API["Core API (staging)"]
  Edge --> Hooks["Webhook handlers (staging)"]
  API --> DB[("PostgreSQL staging")]
  API --> Redis[("Redis staging")]
  Hooks --> Redis
  Redis --> Agent["Agent service (staging)"]
  Redis --> Workers["Queue workers (staging)"]
  Agent --> API
  Workers --> API
  Workers --> WAHA["WAHA staging private"]
  Workers --> TG["Telegram staging bot"]
  Agent --> LS["LangSmith staging project"]
```

## Minimal Production Topology

```mermaid
flowchart LR
  Customer["Customer browser / WhatsApp"] --> Edge["Production reverse proxy or managed edge"]
  Staff["Staff browser"] --> Edge
  TGExternal["Telegram"] --> Edge
  Edge --> Web["Frontend static artifact"]
  Edge --> API["Core API"]
  Edge --> Ingress["Webhook ingress"]
  API --> DB[("PostgreSQL production")]
  Ingress --> DB
  Ingress --> Redis[("Redis production")]
  Redis --> Agent["Agent service"]
  Redis --> Workers["Outbound and queue workers"]
  Agent --> API
  Workers --> API
  Workers --> WAHA["WAHA private connector"]
  Workers --> TGBot["Telegram bot integration"]
  Agent --> LS["LangSmith production project"]
  DB --> Backup["Encrypted backup storage"]
  API --> Logs["Logs and monitoring"]
  Agent --> Logs
  Workers --> Logs
```

## Public Versus Private Network Paths

```mermaid
flowchart TB
  subgraph Public["Public edge"]
    Internet["Browsers, WhatsApp callbacks, Telegram callbacks"]
    Proxy["Reverse proxy / managed edge"]
  end
  subgraph PrivateApp["Application network"]
    Web["Frontend artifact server"]
    API["Core API"]
    Ingress["Webhook ingress"]
    Agent["Agent service"]
    Workers["Queue workers"]
  end
  subgraph PrivateData["Data network"]
    DB[("PostgreSQL")]
    Redis[("Redis")]
  end
  subgraph Connector["Connector network"]
    WAHA["WAHA API"]
  end
  Internet --> Proxy
  Proxy --> Web
  Proxy --> API
  Proxy --> Ingress
  API --> DB
  Ingress --> DB
  Ingress --> Redis
  Agent --> API
  Agent --> DB
  Agent --> Redis
  Workers --> DB
  Workers --> Redis
  Workers --> WAHA
```

## Deployment Dependency Order

```mermaid
flowchart TD
  A["1. Validate environment configuration"] --> B["2. Verify backup capability"]
  B --> C["3. Provision or update PostgreSQL"]
  C --> D["4. Provision or update Redis"]
  D --> E["5. Apply database migrations"]
  E --> F["6. Deploy Core API"]
  F --> G["7. Verify Core API readiness"]
  G --> H["8. Deploy workers"]
  H --> I["9. Deploy Agent service"]
  I --> J["10. Deploy frontend"]
  J --> K["11. Deploy or verify WAHA"]
  K --> L["12. Deploy or verify Telegram integration"]
  L --> M["13. Run smoke tests"]
  M --> N["14. Enable intake gradually"]
```

Dependency rules:

1. Validate environment configuration.
2. Verify backup capability.
3. Provision/update PostgreSQL.
4. Provision/update Redis.
5. Apply database migrations.
6. Deploy Core API.
7. Verify Core API readiness.
8. Deploy workers.
9. Deploy Agent service.
10. Deploy frontend.
11. Deploy or verify WAHA.
12. Deploy or verify Telegram integration.
13. Run smoke tests.
14. Enable intake gradually.

## Health and Readiness Relationships

```mermaid
flowchart LR
  APIReady["Core API readiness"] --> DBReady["PostgreSQL connectivity and migration status"]
  APIReady --> ConfigReady["Validated production config"]
  WorkerReady["Worker readiness"] --> RedisReady["Redis connectivity"]
  WorkerReady --> DBReady
  AgentReady["Agent readiness"] --> APIReady
  AgentReady --> RedisReady
  AgentReady --> AuditReady["Local audit persistence"]
  AgentReady --> LSTrace["LangSmith optional availability"]
  WAHAReady["WAHA health"] --> Session["Session state: working / stopped / failed / QR required"]
  TelegramReady["Telegram health"] --> AllowList["Admin allow-list and webhook validation"]
  OpsReady["Operational readiness"] --> APIReady
  OpsReady --> WorkerReady
  OpsReady --> AgentReady
  OpsReady --> WAHAReady
  OpsReady --> TelegramReady
```

Health rules:

- A process can be live but not ready.
- Public health endpoints expose minimal information.
- Detailed health requires staff authorization.
- LangSmith is not the only operational record.
- A LangSmith outage must not block customer service.
- Production health must include release SHA, environment identity, dependency readiness, and
  security-critical disabled states without exposing secrets.

## Open Deployment Decisions

- Hosting provider.
- Region.
- Single host versus multiple hosts.
- Reverse-proxy technology.
- Container registry.
- Managed versus self-hosted PostgreSQL.
- Managed versus self-hosted Redis.
- WAHA hosting topology.
- Telegram webhook topology.
- Monitoring/logging platform.
- Backup provider.
- Blue/green versus rolling deployment.
- Kubernetes or no Kubernetes for later scale.
