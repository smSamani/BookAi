# ADR-013: Official OpenAI Agents SDK as primary orchestration framework

**Status:** Accepted direction; incremental implementation.  
**Date:** 2026-12-05  
**Supersedes:** ADR-007 for the primary orchestration choice (its deterministic domain principles remain).

BookAi uses the official JavaScript Agents SDK, not LangGraph, as its target primary customer-turn orchestration framework. The first migrated component is an explicitly instantiated Agent and Runner from the official @openai/agents-core package with schema-constrained intent routing. Deterministic rules take precedence. The model has no tools, handoffs, hosted capabilities, sessions or direct booking authority. The runtime requires an injected Model; there is no ambient provider fallback. Runner tracing is disabled and sensitive trace data excluded. Local PostgreSQL audit remains the authority.

Existing LangGraph booking, status and guidance state machines remain temporarily behind their existing application contracts during incremental migration. They must not become alternate competing customer consumers. Migrate deterministic state transitions and durable checkpoints before removing legacy dependencies. Keep PostgreSQL drafts, conversation identity and idempotency, approved knowledge, Core API ownership, explicit consent and confirmation, staff takeover, asynchronous escalation and Outbox delivery. Do not use model-generated IDs, prices, tracking references or status as fact.

The bounded turn router verifies trusted conversation eligibility before classification. It returns a route decision only; connecting it to durable consumption and dispatch is a separate milestone. Tests use a synthetic Model implementing SDK interfaces and exercise the real Runner without any external calls.

Official reference: [Agents](https://openai.github.io/openai-agents-js/guides/agents/), [Running agents](https://openai.github.io/openai-agents-js/guides/running-agents/), [Tracing](https://openai.github.io/openai-agents-js/guides/tracing/). Official core SDK 0.21.0 is pinned intentionally (avoiding package-root default provider/tracing wiring): 0.23.1 introduced high-severity transitive audit findings in this environment; 0.21.0 passes current audit and the mock-run checks.
