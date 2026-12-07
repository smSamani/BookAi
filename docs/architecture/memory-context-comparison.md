# Agent memory & context: BookAi compared with Donna AI

> **M20 update (2026-12-07):** the table below records the original source audit at 78a4db3. The new implementation and remaining differences are documented in the next section.

**Source audit, 2026-12-07.** Compared the BookAi engineering baseline
[`78a4db3`](https://github.com/smSamani/BookAi/commit/78a4db3cc6b9fdf27e3862b8ef1da6c2ce3db5b1)
with DonnaAiSecretary
[`774f306`](https://github.com/smSamani/DonnaAiSecretary/tree/774f306925f14b03e7a880df601fa3c44192bf0e).
This is a read-only code comparison, not a new runtime benchmark. No code, data or credentials were copied from Donna; no external model was called.

## M20 — implemented customer memory

The active BookAi fixture now combines durable workflow memory with episodic retrieval and a service-specific semantic layer:
- Current conversation + exact consent epoch + automation generation, eligible customer-authored text and accepted automated replies, 30-day age cutoff and at most 400 eligible sources (an eligible explicit reply is prioritized within this cap). The derived cache is also capped to that selected source set.
- Bounded recent excerpt, explicit Telegram reply anchor with no unrelated fallback, source IDs/timestamps/roles, up to two adjacent messages per side within 20 minutes; optional time/speaker filters.
- Local service-concept embeddings (96-dimensional binary vector representation; the populated dimensions are controlled multilingual service concepts, not learned neural embeddings). The cache stores vectors, concept digest, model version and expiry, not a second raw chat transcript.
- PostgreSQL stores the index with transactional invalidation. Native pgvector exact cosine and pg_trgm similarity are optional; alternate bounded local scoring is available without extensions (native and fallback scores need not be numerically identical). Weighted reciprocal rank fusion combines thresholded lexical and semantic results. No cross-conversation candidate generation.
- Internal linked workflow/evidence projection uses exact source-turn associations, rather than guessing relationships. Bounded model hints contain only controlled concepts and workflow-state codes; no raw history, IDs or contact details. Only the explicitly registered in-process local fixture model is allowed to receive them; all external or unknown providers receive no historical memory.
- Explicit customer recall requests produce a fixed, localized service-topic recap from customer-authored source evidence. This is not current pricing/status, contact autofill, confirmation, or business execution. Missing, stale or ambiguous explicit reply anchors force local clarification (including when memory is unavailable); reply-anchored booking confirmation must independently match the exact delivered review before Core authority can be reserved.
- Consent notice v4 discloses local 30-day recall. Grant requires the precise delivered current notice (text, metadata, variant, conversation, recipient, and sequence); old or mismatched pending notices are reissued. Withdrawal, renewed consent and automation-generation changes purge derived vectors; source changes invalidate entries, source deletion cascades, and isolated workers perform bounded expiry maintenance. Raw source and audit retention are separate policy decisions.

**Remaining differences:** Donna supports an optional general learned embedding provider and a broader personal knowledge model. BookAi uses deliberately constrained domain concept embeddings instead, and its graph-like view is limited to the booking/status/guidance workflows and exact evidence links. Arbitrary open-domain semantic recall and production customer data processing are not claimed. No external embedding service is configured. This preserves the service agent's privacy and authority boundary.

Sources: [Memory service](../../server/services/bookAiConversationMemory.js), [ranking/context builder](../../agent/src/orchestration/conversationMemory.js), [migration 0037](../../server/db/migrations/0037_bookai_conversation_memory.sql), [processor](../../server/services/bookAiTurnProcessor.js), [memory tests](../../agent/tests/conversation-memory.test.js), [PostgreSQL Telegram scenarios](../../server/tests/telegram-customer-ingress.test.js).

## Executive conclusion

BookAi and Donna implement different kinds of memory. BookAi has durable **task/workflow memory**: it preserves the business state, review and confirmation boundaries needed for safe bookings and recovery. Donna additionally implements **conversational and episodic memory**: a bounded context builder, reply anchoring, searchable historical evidence, hybrid retrieval and structured linked knowledge. Those latter techniques are not yet equivalent in BookAi. Persisting messages is not the same as retrieving them for the model.

## Technique-by-technique comparison

| Technique | BookAi active SDK path | Donna AI |
| --- | --- | --- |
| Durable conversation records | Yes: PostgreSQL messaging records, normalized turns, scoped identity | Yes: PostgreSQL turns with message ID, role, time and optional case linkage |
| Structured working memory | Yes: booking/status/guidance checkpoints scoped to conversation, consent epoch and automation generation | Yes: active case, structured job, reminder and confirmation state |
| Recent context window | Partial: current assembled turn and a workflow-type hint for dialogue; previous turns are not assembled into a model context window | Yes: bounded chronological excerpt, 12,000 content characters total and 2,000 per message |
| Explicit reply anchoring | Partial: transport/assembly metadata exists; active turn consumer reconstructs top-level `replyReference: null`. No historical anchor is loaded for the SDK | Yes: scoped historical reply lookup, up to 2,400 characters, with explicit anchor taking precedence; missing anchor cannot select unrelated latest case |
| Active subject / switching | Yes: scoped workflow states, deterministic field follow-up, 24-hour booking inactivity boundary and status interruption without losing a current booking draft | Yes: active case selection with configurable 30-minute default TTL; explicit reply overrides recency |
| Long-term episodic search | Not implemented in active SDK path: approved service guidance lookup is not a conversation archive search | Yes: typed `search_conversation` tool returns source evidence |
| Lexical retrieval | No historical conversation trigram index found | Yes: normalized `pg_trgm` similarity |
| Semantic retrieval | No historical conversation embedding/vector index found | Optional: pgvector cosine retrieval, separately configured embedding adapter |
| Hybrid ranking | Not found for conversation history | Yes: weighted reciprocal-rank fusion of lexical and semantic candidates, modality thresholds, top-k bound; lexical fallback |
| Incremental memory indexing | Not found for historical embeddings/search | Yes: content hash detects changes, bounded batches, embedding-model provenance |
| Time/speaker filters and neighbor windows | No historical retrieval layer providing these | Yes: date and role filters on seed matches; up to two adjacent messages on each side within 20 minutes, range-bounded |
| Linked domain context | Partial: authoritative workflow state, Core and approved knowledge are separate; no comparable unified model-facing graph projection | Yes: bounded relational case/person/commitment/reminder/event nodes and evidence links, no standalone graph database |
| Context compaction / summaries | No LLM history-summary pipeline found; bounded current-turn projection | Bounded, explicitly truncated recent excerpt and retrieved raw evidence; no LLM rolling summarization pipeline identified |
| Model/session memory | No SDK session or provider-side conversation state; one bounded run per decision | Application-built context and typed tools, not a claim of magical model memory |
| Isolation and lifecycle | Conversation + consent/automation scope; retention rehearsal, exact booking authority and replay guards | Owner/chat scoping, case associations, scoped retrieval and evidence provenance |

## Source evidence

### BookAi

- [SDK routing adapter](../../agent/src/orchestration/agentsSdk.js): projects current content, redacts classifier input, keeps one SDK turn, disables tracing, and excludes provenance IDs from the model.
- [Conversation-choice adapter](../../agent/src/orchestration/dialogue.js): uses up to 1,000 characters of redacted current text plus the active workflow type; output is a constrained language/kind choice rather than free historical reasoning.
- [Turn processor](../../server/services/bookAiTurnProcessor.js): reconstructs the current normalized turn, preserves deterministic workflow follow-up, and reads/writes scoped durable states and per-turn checkpoints.
- [Scoped checkpoint schema](../../server/db/migrations/0026_bookai_agent_workflow_state.sql) and [exact booking authorization](../../server/db/migrations/0028_bookai_booking_authorization.sql): distinguish remembered task fields from authority to create a booking.
- [Approved knowledge service](../../server/services/knowledgeService.js): reference service guidance, not an episodic memory index.
- [Agents SDK OKF](../../okf/architecture/components/openai-agents-sdk-router.md): intent boundary, fallback, workflow lifecycle and fixture scope.

### Donna AI

Links below are pinned to the audited source revision.

- [Context builder](https://github.com/smSamani/DonnaAiSecretary/blob/774f306925f14b03e7a880df601fa3c44192bf0e/donna/context_builder.py): scoped history, explicit reply, active case, local time/timezone and context priority.
- [Conversation memory](https://github.com/smSamani/DonnaAiSecretary/blob/774f306925f14b03e7a880df601fa3c44192bf0e/donna/conversation_memory.py): incremental lexical/optional embedding index, scoped hybrid retrieval, ranking, evidence neighbors and fallback.
- [Linked knowledge](https://github.com/smSamani/DonnaAiSecretary/blob/774f306925f14b03e7a880df601fa3c44192bf0e/donna/knowledge_context.py): relationally derived bounded knowledge projection with source references.
- [Agent](https://github.com/smSamani/DonnaAiSecretary/blob/774f306925f14b03e7a880df601fa3c44192bf0e/donna/agent.py): context integration, historical search tool and treatment of retrieved text as untrusted evidence.
- [Database schema](https://github.com/smSamani/DonnaAiSecretary/blob/774f306925f14b03e7a880df601fa3c44192bf0e/donna/schema.sql): pgvector, pg_trgm and conversation index schema.

Donna's optional embedding-backed architecture is not proof that a particular deployed instance has embeddings enabled. Neither repository's source alone establishes production memory accuracy.

## Historical proposal from the baseline audit

M20 implements the bounded service-specific versions described above; this historical proposal records the original acceptance direction and broader future options.

The objective is to add Donna-style context techniques without replacing BookAi's deterministic booking authority.

1. **Scope-aware context builder.** Package a bounded recent excerpt, explicitly referenced message, safe active workflow projection and current utterance with a fixed budget. Explicit reply wins over inferred activity; stale, missing, withdrawn or cross-scope anchors clarify rather than guess. Preserve current consent and automation-generation fences.
2. **Episodic lexical retrieval.** Build a scoped index over eligible retained conversation evidence; expose bounded results with timestamps, roles, immutable source provenance and adjacent context. No historical evidence may authorize a current operation.
3. **Optional hybrid retrieval.** Add pgvector only after an explicit provider and retention/privacy decision. Use normalized lexical plus semantic ranking, bounded rank fusion, model version provenance, lexical-only fallback and synchronized deletion. Never send actual customer history to an unapproved embedding provider.
4. **Linked business context.** Project authorized current booking, customer request, service facts and relevant events from Core and workflow records. Historical statements remain evidence; Core remains authoritative.
5. **Evaluation.** Establish a synthetic memory-specific benchmark: delayed follow-up, unrelated interleaved requests, explicit replies, lexical/semantic paraphrase recall, chronology, ambiguity, scope changes, redaction, retention, and restart continuity. Report retrieval quality, budget and latency separately from booking correctness.

Acceptance requires tests for wrong-conversation/consent isolation; retention removes invalidated evidence from retrieval; unavailable retrieval or model gracefully degrades; and exact pricing, confirmation, idempotency and human review controls remain unchanged. Add independent review and the existing release gate for each implementation milestone.

**Baseline positioning:** at 78a4db3, only governed workflow memory was implemented. The M20 section above supersedes this baseline for current capability claims; unrestricted natural conversation, generic learned embeddings and universal turnkey integration remain out of scope.
