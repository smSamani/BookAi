<div align="center">
  <img src="docs/assets/bookai-banner.svg" alt="BookAi — Conversations into trusted service actions" width="100%"/>
  <br/>
  <strong>Agentic customer operations for service businesses.</strong>
  <br/>
  <sub>OpenAI Agents SDK · Gemini · Telegram · PostgreSQL · React · Redis</sub>
  <br/><br/>
  <a href="#what-is-bookai">Product</a> &nbsp;·&nbsp;
  <a href="#what-it-does">Capabilities</a> &nbsp;·&nbsp;
  <a href="#how-it-works">Architecture</a> &nbsp;·&nbsp;
  <a href="#one-platform-many-service-domains">Adaptability</a> &nbsp;·&nbsp;
  <a href="#technology-stack">Technology</a> &nbsp;·&nbsp;
  <a href="#getting-started">Quickstart</a>
</div>

> **Development status:** independently reviewed, release-gated reference implementation with an isolated synthetic fixture and supervised test-bot path. Private repository; no public service or production/customer deployment is implied.

## What is BookAi?

BookAi turns customer conversations into structured, auditable service workflows. It combines AI intent understanding, durable application-owned state, a business API, and human intervention into one system — rather than letting a language model invent prices, promise availability, or independently commit transactions.

**Mobile-device repair is the reference case study**, not the intended limit of the architecture. The reusable foundation is designed for service-oriented businesses that need to collect requests, guide customers, create bookings, track outcomes and hand exceptions to staff.

## What it does

| Capability | Implemented in the reference system |
| --- | --- |
| Conversational intake | Telegram text, presence-aware turn assembly, bounded multilingual routing and scripted greetings/clarification |
| Guided booking | Structured intake, required fields, authoritative pricing, review and explicit customer confirmation |
| Service tracking | Booking lookup and status from Core, not generated facts |
| Service guidance | Approved knowledge and safe escalation when information is unavailable |
| Human in the loop | Separate operator channel, role-based staff dashboard, takeover, reviewed failure handling |
| Agent memory | Durable scoped workflow state, bounded conversation history, explicit reply anchors, multilingual service-concept embeddings, hybrid lexical/semantic recall and weighted reciprocal rank fusion |
| Governed execution | Consent and withdrawal, idempotency, delivery checkpoints and audited uncertain booking outcomes |
| Media fixtures | Synthetic voice/image interpretation and bounded PDF metadata handling; no PDF OCR or free-form document understanding |

### A reference customer journey

1. **Customer:** “My phone screen is broken. Can I book a repair?”
2. BookAi identifies the service request and collects missing information.
3. Core supplies the authoritative service and price; BookAi presents a review.
4. The customer explicitly confirms that review; only the governed workflow can submit the booking.
5. BookAi reports the authoritative result. An uncertain outcome goes to staff review rather than a blind retry.

*Illustrative journey, not a captured production conversation.*

## How it works

<img src="docs/assets/bookai-architecture.svg" alt="BookAi architecture: consent, bounded SDK routing, deterministic workflows, Core API, PostgreSQL, durable delivery and staff operations" width="100%"/>

- **Agent:** the official OpenAI Agents SDK runs a bounded intent classifier and optional conversation-choice agent through explicit model adapters. It does not have unrestricted tools or direct booking authority.
- **Workflow engine:** deterministic booking, status and guidance transitions own business rules, confirmation and continuation.
- **Core:** REST API owns catalog, pricing, booking references, state and persistence.
- **Reliability:** PostgreSQL stores scoped workflow state and checkpoints; durable Inbox/Outbox records and Redis/BullMQ support recoverable delivery and work scheduling.
- **Oversight:** separate customer/operator channels, consent epochs, automation generations and staff roles control when automation may act.

The active SDK path is intentionally **stateful at the application layer**, not an unbounded LLM conversation. It remembers active workflow fields and decisions; historical recall is now a separate governed layer.

### Governed customer memory

| Memory capability | BookAi implementation |
| --- | --- |
| Working memory | Exact scoped booking/status/guidance state, restart recovery and workflow links |
| Episodic memory | Up to 30 days / 400 eligible prior messages per conversation; bounded recent excerpt, source provenance, explicit reply precedence, speaker/time filters and nearby turns |
| Semantic memory | Local multilingual service-concept embeddings (no external embedding API); PostgreSQL vector cache, optional native pgvector cosine scoring |
| Hybrid retrieval | Trigram lexical + semantic matching, thresholds and weighted reciprocal rank fusion; optional native pg_trgm |
| Privacy & lifecycle | Fresh memory disclosure and consent, isolation by conversation/consent epoch/automation generation, source invalidation and bounded expiry maintenance |
| Customer experience | Local non-authoritative service-topic recap; restricted service-concept hints only for explicitly registered in-process local fixture models; no history sent to Gemini or other external/unknown models |

The memory engine is tailored to service requests, not a generic pretrained semantic search model. Missing or expired reply context triggers a local clarification; a reply-based booking confirmation must target the exact accepted review. It intentionally excludes personal contact fields from model context and never treats history as current booking authority. See the [memory architecture and Donna comparison](docs/architecture/memory-context-comparison.md).

## One platform, many service domains

| Reusable foundation | Configure or implement per business |
| --- | --- |
| Telegram transport and normalized turns | Customer channel configuration and onboarding |
| Agent SDK orchestration and bounded model interface | Domain intent vocabulary, prompts and guidance |
| Workflow checkpoints, consent and staff oversight | Service catalog, required fields, policies and pricing |
| Core API boundaries and delivery reliability | Scheduling, inventory, CRM and other system adapters |
| Test fixtures and release gate | Domain-specific evaluations, operational and compliance requirements |

Potential applications include appliance repair, automotive service, home maintenance and equipment servicing. These are **adaptation opportunities**, not independently implemented or validated verticals. Extending BookAi requires domain configuration, integration work, testing and a production-readiness assessment; it is not a plug-and-play solution for every business.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Agent orchestration | Official OpenAI Agents SDK for JavaScript (`@openai/agents-core`); legacy LangGraph/LangChain modules and PostgreSQL checkpointer remain for compatibility |
| Model integration | Google Gemini native API adapter; `gemini-flash-lite-latest` and `gemini-flash-latest`; explicit injected synthetic model by default |
| Messaging | Official Telegram Bot API; dedicated customer and operator bots; legacy WhatsApp/WAHA adapter |
| Business backend | Node.js 24, JavaScript ES modules, native HTTP/REST, Zod schema validation |
| Persistence & memory | PostgreSQL, SQL migrations, node-postgres, scoped vector cache, optional pgvector and pg_trgm; weighted reciprocal rank fusion; local JSON compatibility for UI development only |
| Asynchronous processing | Redis, BullMQ, ioredis; durable Inbox/Outbox and scoped workflow checkpoints |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Lucide |
| Integrations | Optional Maps and legacy provider integration boundaries; no live integrations in the default fixture |
| Security & governance | Role-based access, service identities, consent and withdrawal fences, authenticated encryption, idempotency and human review |
| Quality & delivery | Node test runner, Docker service fixtures, Oxlint, TypeScript/Vite build, GitHub Actions, release evidence checks, OKF architecture documentation |

## Getting started

Use Node 24, npm and the checked-in lockfile. For a local synthetic storefront:

```sh
npm ci
npm run server
# In a second terminal:
npm run dev
```

The default API uses local JSON compatibility persistence. **Never use actual personal data here.** PostgreSQL is required for authenticated staff operations and durable agent workflows. Redis is optional for local UI work and required for the asynchronous integration suite.

For the end-to-end conversational fixture, provision a disposable PostgreSQL database and local Redis using the [fixture runbook](docs/delivery/bookai-fixture-runbook.md) and [test database instructions](server/db/TEST_DATABASE.md). Run without external provider credentials:

```sh
npm run demo:fixture -- --smoke --seed-booking
```

The runbook also documents controlled test-bot setup, staff UI access and cleanup. The real test-bot/provider path is a separate, explicitly authorized supervised mode — not the default startup.

## Verification

```sh
npm run build
npm run lint
npm run test:agent
# In an isolated clone with disposable storage and no live credentials:
npm run verify:release -- --profile main
node scripts/validate-okf.mjs
```

For the engineering baseline [`78a4db3`](https://github.com/smSamani/BookAi/commit/78a4db3cc6b9fdf27e3862b8ef1da6c2ce3db5b1), see the [release-gate workflow](https://github.com/smSamani/BookAi/actions) and [milestone ledger](PROJECT_PROGRESS.md) for exact test results, independent review evidence and limitations. Model access was separately verified for supervised Gemini testing; this does not imply available generation quota or production reliability.

## Engineering documentation

- [Fixture setup and controlled testing](docs/delivery/bookai-fixture-runbook.md)
- [API contracts](docs/API_CONTRACTS.md)
- [Agents SDK architecture](okf/architecture/components/openai-agents-sdk-router.md)
- [Memory and context comparison](docs/architecture/memory-context-comparison.md)
- [OKF architecture and operational knowledge](okf/index.md)
- [Milestones, independent reviews and release evidence](PROJECT_PROGRESS.md)

---

<div align="center">
  <strong>BookAi</strong> — Trusted execution, not just conversation.<br/>
  <sub>Private development repository · Synthetic-first validation · Production activation requires separate authorization.</sub>
</div>
