# AGENTS.md

Shared instruction entry point for AI coding agents working in **AtaProject** (product name: iFixNow).
This repo has a structured knowledge base at [`okf/`](okf/index.md) (Open Knowledge Format, v0.2). Use it
to work faster and with fuller context than scanning the raw tree every time — but never as a substitute
for reading the actual code you're about to change.

> A task is not considered fully complete when it materially changes project knowledge but leaves the
> OKF bundle outdated.

## Before working

1. Read this file (`AGENTS.md`).
2. Read [`okf/index.md`](okf/index.md) — it names the knowledge areas and which document to read for
   common task categories.
3. Follow the index links only into the areas relevant to your current task. Don't read the whole bundle
   for a small change.
4. Treat source code and runtime configuration as authoritative when they conflict with OKF — OKF is
   generated documentation, not a spec.
5. Check each document's `generated`, `status`, `stale_after`, and `sources` frontmatter before relying on
   it. `status: draft` means incomplete/uncertain; nothing in this bundle carries a human `verified` event
   — it's all AI-generated from reading the repo.
6. Inspect the actual implementation files directly before editing them — OKF summarizes and points, it
   does not replace reading the code.
7. Avoid scanning the entire repository unless the task genuinely requires it; OKF's per-directory
   `index.md` files exist so you don't have to.

## While working

1. Use OKF to identify relevant modules, dependencies, workflows, and constraints before diving in.
2. Follow linked concepts progressively — a component doc links to the data-flow, integration, or
   convention docs it depends on.
3. Do not rely solely on OKF for implementation details that may have changed since it was generated —
   verify against the code.
4. Preserve existing project conventions and architectural boundaries — see
   [`okf/conventions/coding.md`](okf/conventions/coding.md), and in particular the
   **frontend (`src/`) / backend (`server/`) ownership boundary** documented in
   [`okf/architecture/system-overview.md`](okf/architecture/system-overview.md).
5. Note any discovered contradiction, stale document, missing concept, or broken link — fix it as part of
   your change if small, or flag it to the user if not.
6. Do not place temporary reasoning, chat transcripts, or speculative notes into `okf/`. Uncertain but
   durable knowledge belongs in [`okf/project/open-questions.md`](okf/project/open-questions.md) with
   `status: draft`, not as prose bolted onto a stable document.
7. **Never run `npm run test:server` against an environment with real booking data** — it deletes
   `server/storage/bookings.json` before and after the run. See
   [`okf/workflows/testing.md`](okf/workflows/testing.md).

## After working

Every agent that makes a meaningful change must evaluate whether the change affects project knowledge.
Update OKF when the work changes any of: architecture, component responsibilities, public interfaces,
APIs, schemas/data models, workflows, integrations, dependencies, configuration, deployment, security
assumptions, operational behaviour, testing strategy, important conventions, or troubleshooting
procedures.

### When updating OKF

1. Modify the smallest relevant concept document(s) — don't rewrite unrelated sections.
2. Add a new concept only when no appropriate concept already exists.
3. Update all affected cross-links and directory `index.md` files.
4. Update `generated.at` (ISO-8601 UTC) for any concept whose content meaningfully changed.
5. Update `generated.by` to identify the agent performing the change (e.g. `claude-code/<model>`).
6. Preserve existing `sources` entries and add new ones as needed — don't drop provenance.
7. Do not add a human `verified` event — that field is reserved for actual human verification, which
   agents cannot perform on their own behalf.
8. Mark uncertain documentation `status: draft`; only use `status: stable` when adequately supported by
   the current code.
9. Mark obsolete concepts `status: deprecated` instead of deleting them when links or history remain
   valuable; delete outright only when nothing meaningful is lost.
10. Add a concise, newest-first entry to [`okf/log.md`](okf/log.md).
11. Validate links, YAML frontmatter, and source paths — run `node scripts/validate-okf.mjs` (see below).
12. Include the OKF update in the **same change set** as the code change, not a follow-up.

### Decision table

| Change | Update OKF? |
|---|---|
| Add or change an API endpoint | Yes |
| Change component ownership or data flow | Yes |
| Add a new environment variable | Yes |
| Fix internal logic without changing documented behaviour | Usually no |
| Rename a documented file or module | Yes |
| Pure formatting or comment correction | No |
| Discover existing undocumented architecture | Yes |
| Change the booking status set or workflow order | Yes |
| Add/change a repair-issue category or device brand | Yes (affects [`okf/interfaces/schemas/`](okf/interfaces/schemas/)) |
| Change auth model (`STAFF_TOKEN`, staff routes) | Yes, and treat as a design decision — see [`okf/conventions/security.md`](okf/conventions/security.md) |
| Add a test to `server/tests/` | Usually no, unless it changes documented test coverage claims in [`okf/workflows/testing.md`](okf/workflows/testing.md) |

## Validating the bundle

```bash
node scripts/validate-okf.mjs
```

Checks: every non-reserved `.md` under `okf/` has valid YAML frontmatter with a non-empty `type`;
`index.md`/`log.md` files are treated as reserved (no `type` required); internal OKF links resolve;
`resource`/`sources[].resource` paths exist in the repository. Run it after any OKF edit, before
considering the change complete.
