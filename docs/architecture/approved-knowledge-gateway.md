# Approved Knowledge and Policy Gateway

Status: Implemented for P5-T01A backend scope. The Admin Panel UI, Agent graph integration, LLM/RAG
retrieval, media handling, and customer-channel responses remain future work.

## Purpose

The gateway provides a small governed persistence boundary for customer-facing explanatory guidance and
future structured policy records. It is not a generic CMS and it is not an alternative source of truth for
catalog, pricing, service coverage, booking eligibility, repair status, or customer identity.

The PostgreSQL runtime exposes the service as `runtime.services.knowledge` and the read-only customer-safe
operation as `runtime.services.knowledgeGateway.getApprovedGuidance()`. JSON compatibility mode exposes a
fail-closed staff service and an unavailable-safe gateway result; it does not create a second JSON knowledge
store.

## Source-of-truth audit

Before introducing the gateway, the existing implementation was checked for each planned knowledge area:

| Area | Current authoritative owner | Gateway decision |
| --- | --- | --- |
| Service methods | Shared `serviceMethodSchema`, booking validation, and backend service-area/catalog paths | Do not duplicate; structured policy remains a future projection over Core API truth |
| Coverage areas | Backend `serviceAreaService` and PostgreSQL-backed admin settings in PostgreSQL runtime | Do not duplicate; retrieve from the Core API boundary |
| Opening hours | Current booking UI time-slot constants; no backend authoritative opening-hours service | No new policy record is seeded; backend ownership remains a later decision |
| Service availability | Backend `serviceAreaService` and service-area settings | Do not duplicate |
| Estimate policy | Backend `estimateService` for calculation; frontend has presentation/disclaimer text | Gateway may hold explanatory wording only, never calculation or price authority |
| Track Repair guidance | Tracking API plus `RepairTrackingPage` | Gateway may hold approved instructions, not status or reference data |
| Repair Chat guidance | Booking message API plus `RepairChat` | Gateway may hold approved referral wording, not chat state or messages |
| Warranty wording | Current frontend translation and progress UI text; no backend warranty policy | No warranty policy is seeded; product/legal approval remains open |
| Data-handling wording | No dedicated backend policy source is currently implemented | Guidance can be added only after approved content is supplied |
| General FAQs | No backend FAQ source is currently implemented | FAQ prose is governed here once created, but cannot replace structured operational truth |

No duplicated operational source was introduced by P5-T01A.

## Persistence model

Migration `0011_approved_knowledge_gateway.sql` adds three PostgreSQL tables:

- `knowledge_entries` holds the stable identity `(knowledge_key, locale)`, category, content type, owner,
  and active/archived lifecycle.
- `knowledge_versions` holds numbered JSON versions, lifecycle status, content hash, approval actors,
  effective/expiry timestamps, and optional supersession metadata.
- `audit_events` holds compact before/after summaries, actor attribution, resource identity, action, and
  request ID. It never stores the full knowledge content or internal review note in an audit summary.

The migration is additive, transactionally applied by the existing migration runner, and does not seed
production knowledge or edit existing migrations. There is no tenant model in the current repository, so
this task does not invent a tenant column or fake tenant scope.

## Version lifecycle

The supported version states are:

```text
draft -> in_review -> approved -> published -> archived
                     \-> rejected -> archived
draft -------------------------------> archived
in_review ----------------------------> archived
approved -----------------------------> archived
```

Submitted, approved, published, rejected, and archived versions are not edited in place. A correction is
a new numbered draft, optionally linked with `supersedesVersionId`. Repeating an already completed
transition is deterministic and returns the existing aggregate without creating another mutation event.

Publishing is transactional with its audit event. A future publication is represented by a published
version whose `effective_at` is in the future; retrieval ignores it until the effective instant. When
published windows overlap, the eligible version with the latest `effective_at`, then highest version
number, is selected. This gives one deterministic current version without a scheduler or destructive
replacement of prior history.

`effective_at` is inclusive. `expires_at` is exclusive. Retrieval uses trusted server time and requires an
active entry, exact locale, `published` status, `effective_at <= now`, and `(expires_at IS NULL OR
expires_at > now)`. Archiving an entry blocks all customer-safe visibility while retaining history.

## Content contract

Shared Zod contracts accept bounded structured JSON. Explanatory guidance supports a title, summary,
question/answer or body, paragraphs, bullets, disclaimer, and credential-free HTTPS links. Structured
policy content is a controlled kind plus bounded keyed items. Content rejects unknown fields, HTML/script
markup, unsafe URL schemes, secret-like assignments, UUIDs, booking references, oversized payloads, and
unbounded text.

Controlled keys use lowercase letters, digits, dots, hyphens, and underscores with a bounded length. Path
segments, wildcards, prototype-pollution names, URLs, tokens, phone-like values, and internal identifiers
are not accepted as knowledge keys or content identifiers.

Structured operational facts must continue to be read from their authoritative Core API services. This
gateway stores only approved policy/guidance records; it does not copy coverage, service availability,
pricing, booking, or repair-status data.

## Staff API and authorization

The existing cookie-backed PostgreSQL staff session and RBAC boundary is reused. No new authentication
mechanism is introduced and the actor is always taken from the authenticated principal, never from the
request body.

The backend routes are:

```text
GET  /api/staff/knowledge
POST /api/staff/knowledge
GET  /api/staff/knowledge/:entryId
POST /api/staff/knowledge/:entryId/versions
PATCH /api/staff/knowledge/:entryId/versions/:versionId
POST /api/staff/knowledge/:entryId/versions/:versionId/submit-review
POST /api/staff/knowledge/:entryId/versions/:versionId/approve
POST /api/staff/knowledge/:entryId/versions/:versionId/reject
POST /api/staff/knowledge/:entryId/versions/:versionId/publish
POST /api/staff/knowledge/:entryId/versions/:versionId/archive
POST /api/staff/knowledge/:entryId/archive
GET  /api/staff/knowledge/:entryId/history
GET  /api/staff/knowledge/:entryId/audit
```

Knowledge permissions are additive to the existing roles. Administrators receive the full set; support,
technician, and AI Operations roles receive only the read/history permissions appropriate to their current
role. A strict separation-of-duties policy is not invented here; approval ownership, dual control, and
reviewer assignment remain open product/security decisions.

Every meaningful create, draft update, lifecycle transition, publication, and entry archive is audited in
the same PostgreSQL transaction as the mutation. Audit summaries contain status, key/category/locale,
version number, content hash, and timestamps, not customer PII, secrets, or full content.

## Customer-safe gateway

`getApprovedGuidance({ knowledgeKey, locale, now })` is read-only and does not accept staff identity,
storage paths, arbitrary SQL, or free-form retrieval filters. It uses exact `en`/`tr` locale matching and
does not silently fall back. It returns only the approved guidance projection with key/category/content
type/locale, version number, effective/expiry metadata, and validated content. Entry IDs, version IDs,
staff IDs, owner metadata, internal notes, review comments, rejection reasons, and audit records are not
returned.

The safe result distinguishes `found`, `not_found`, `not_yet_effective`, `expired`, `archived`, and
`locale_unavailable`. Public callers may collapse unavailable states later, but no unavailable result
contains hidden content. There is no public customer endpoint in this task and no Agent graph node or
LLM call is wired to the gateway yet.

## Concurrency and safety

Mutations use explicit PostgreSQL transactions. Entry-row locks serialize version-number allocation, so
concurrent draft creation produces monotonic unique numbers. Publication resolution is a single
parameterized query over authoritative PostgreSQL rows; Redis caching is intentionally not used. Version
history is retained and no operation deletes prior content.

Focused migration, gateway, API/RBAC, audit, customer-visibility, and concurrency tests run against
generated PostgreSQL schemas. Existing JSON runtime storage and Agent checkpoint tables remain outside
this migration.

## Remaining boundary

P5-T01A does not create an Admin UI, seed business content, migrate frontend wording, add a Tool Gateway,
enable production LangGraph routing, implement semantic search/RAG, handle media, or send WhatsApp or
Telegram responses. Those concerns remain mapped to later Phase 5 tasks and the existing Core API,
messaging, and Agent boundaries.
