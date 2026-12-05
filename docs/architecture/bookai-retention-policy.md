# BookAi retention policy — isolated fixture, pending production approval

This is the implementation and decision register for master plan §22.10 and
decision backlog 5/10. There are no real customer records, accounts or live
providers in the authorized environment. Durations below are **rehearsal
defaults only**; they are not legal advice or a production retention schedule.

| Record class | Isolated fixture behavior | Production decision required |
|---|---|---|
| Raw messages and normalized parts | Keep during the disposable schema lifetime; raw provider webhook bodies are not retained by Telegram customer ingress | Purpose, access scope, raw and derived deletion/anonymization, attachment/reply linkage, deletion requests |
| Media | Existing protected local files, configured bounded expiry (default 30 days; quarantine 14 days); revocable provider handles cleared on terminal job/withdrawal/takeover. Existing expiry service removes files and marks metadata deleted; never automatically scheduled by BookAi | Storage region, separate quarantine duration, legal holds, access auditing, backup expiration and secure erasure; coordinate job cancellation before purge |
| Booking records & Core idempotency | Preserve; never delete or redact through this service | Statutory/business record periods, accounting and dispute obligations, idempotency and audit dependencies |
| SDK state checkpoints | Current grant remains intact; older permanently fenced scope eligible after 30 days in offline synthetic rehearsal only, subject to hold and evidence guards | Approve minimum/maximum periods, terminal state, unresolved booking evidence, migration, history and recovery rules |
| Legacy draft, LangGraph and per-turn snapshots | Preserve; deprecated Telegram draft cannot resume; no legacy import. Per-turn route/result/booking reservation retained | Approved mapping, migration, true redaction of duplicated personal fields in per-turn payloads and backups |
| External agent traces (LangSmith/OpenAI) | Disabled for BookAi fixture; no external export | Trace processor, privacy agreement, redaction, retention, deletion verification and cost approval |
| Audit, consent and takeover events | Preserve immutable operational evidence | Who may access evidence, audit/consent retention, immutable hold and authorized purge policy |
| Escalation tickets and operator delivery | Preserve ticket, answers, deduplication and evidence | Retention of notes/attachments, delivery evidence, human-review permissions and unresolved-case hold |
| Failed webhook payloads | Telegram customer ingress retains bounded event metadata, not raw bodies; other historical channels unchanged | Minimal fields, access and expiry; no raw secret/credential retention |
| Backups, exports, Redis, storage copies | Disposable fixture cleanup; no production backup lifecycle changes | Backup/restore expiry, replicas, derived copies, Redis TTL and deletion attestation |

## Implemented offline checkpoint rehearsal

Migration 0031 adds a conservative conversation-level hold registry and a
metadata-only deletion ledger. The programmatic
`createBookAiFixtureRetentionService({pool,clock})` is not wired to production,
HTTP, a scheduler, or the automatic worker. It asserts an owned generated
test schema in a clearly named test database. `preview({limit})` is read-only;
`purge({limit,confirmed:true})` is a bounded explicit apply that re-evaluates
its selection and atomically records each removed checkpoint. Limits 1–100.
No raw checkpoint data is copied into the ledger. No deletion of messages,
booking records, authorization evidence, audit, ticket or outbox records.

Only checkpoints whose consent epoch or automation generation is strictly
older than the current monotonic persisted scope and whose validated update
time is at least 30 days old qualify. A hold, pending/processing turn or
outbox, ambiguous outbox submission, any booking authorization evidence,
nonterminal escalation or nonterminal source turn blocks removal, even after
withdrawal. The current grant is not eligible merely due to inactivity.
The offline transaction takes bounded table locks against concurrent state,
hold and evidence changes, and fails closed on lock contention; do **not**
use it as an online cleanup job. The hold registry is a fixture rehearsal,
not a staff-facing legal hold issuance/release workflow. Only an explicitly
authorized real retention implementation may define those actor/audit controls.

## Before production

Obtain written controller/legal approval on each category and location;
decide consent wording, legal holds and deletion-request exceptions.
Design authorized actor roles and immutable hold lifecycle, dependency-aware
deletion/anonymization with backups and downstream processors, and a
staging-only dry-run/rollback rehearsal. Test active/resolved/held cases and
prove no revival or duplicate booking. No automated production purge,
migration of real legacy data, live bot, external trace export, or paid
provider is authorized by this fixture policy.
