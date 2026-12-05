# References

Pointers to source-of-truth documents that live outside `okf/` and are not duplicated here.

- [`/DESIGN.md`](/DESIGN.md) — **"Signal Green"** design system: canonical color/typography/spacing
  tokens, component patterns, accessibility rules, and a screen-by-screen conformance audit. Required
  reading before any frontend styling change; see [conventions/coding.md](../conventions/coding.md).
- [`/docs/API_CONTRACTS.md`](/docs/API_CONTRACTS.md) — canonical backend REST API contract with full
  request/response JSON examples. See [interfaces/apis/rest-api.md](../interfaces/apis/rest-api.md).
- [`/README.md`](/README.md) — frontend/backend ownership boundary, base npm scripts.
- [`/server/db/schema.sql`](/server/db/schema.sql) — intended (not implemented) Postgres schema. See
  [interfaces/schemas/booking-data-model.md](../interfaces/schemas/booking-data-model.md) for why this
  differs from the live data shape.
- [`/.env.example`](/.env.example) and [`/server/.env.example`](/server/.env.example) — documented
  environment variables. See [conventions/configuration.md](../conventions/configuration.md).

## Not project documentation

`.claude/`, `.github/`, `.cursor/`, `.codex/`, `.gemini/`, `.kiro/`, and similar dotfolders in the repo
root contain bundled third-party AI-coding-tool skill/prompt packs (design, UI styling, banner design,
etc.) — general-purpose tooling, not AtaProject-specific documentation or CI configuration. Don't treat
their contents as project architecture or conventions.
