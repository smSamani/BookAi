---
type: Engineering Convention
title: Coding Conventions
description: Ownership boundaries, naming, and structural conventions observed across the AtaProject codebase.
resource: ../../
tags: [conventions, coding]
status: stable
generated:
  by: claude-code/claude-sonnet-5
  at: 2026-07-25T09:22:13Z
sources:
  - id: readme
    resource: ../../README.md
    title: Frontend/backend ownership boundary statement
  - id: design-doc
    resource: ../../DESIGN.md
    title: Naming conventions section (§15) and token rules
  - id: ui-tsx
    resource: ../../src/components/ui.tsx
    title: Shared UI primitives
---

## Ownership boundary

`src/` (frontend) and `server/` (backend) are independently owned — the README explicitly states backend
work "does not modify the Claude-owned React UI under `src/`." Cross the boundary only through the
documented `/api/*` HTTP contract (`docs/API_CONTRACTS.md`), never by importing across it or duplicating
the other side's logic ad hoc. See [architecture/system-overview.md](../architecture/system-overview.md).

## Design tokens (frontend)

Per `DESIGN.md` (canonical): **never** hardcode hex values or raw Tailwind palette colors
(`blue-500`, `red-500`, …) in components. Always use the semantic tokens defined in `src/index.css`'s
`@theme` block and consumed via Tailwind utilities (`bg-primary`, `text-on-surface-variant`, etc.).
Compose new UI from the primitives in [`src/components/ui.tsx`](/src/components/ui.tsx) (`Button`, `Card`,
`StatusBadge`, `Skeleton`, `StateBlock`, `SectionLabel`) before writing bespoke styles. Every data view
must handle loading / empty / error / success states (`DESIGN.md` §11) — `ui.tsx` provides primitives for
all four.

## Naming (per `DESIGN.md` §15, applies repo-wide in spirit)

- Semantic-first CSS tokens: `--color-<role>[-<variant>]`; primitives: `--color-<ramp>-<step>`.
- Pages: `PascalCasePage.tsx` in `src/pages/`. Shared primitives: `src/components/ui.tsx`. Data access:
  `src/api/`. Types: `src/types/`.
- Status/enum values across the API and frontend are `snake_case` (e.g. `awaiting_parts`), matching the
  backend contract — don't introduce camelCase status values.
- CSS utilities: kebab-case (e.g. `.animate-step-enter`, `.skeleton`).

## i18n

Every user-facing string goes through `LocaleContext`'s `t()` with an entry in **both** `STRINGS.en` and
`STRINGS.tr` — see [architecture/components/frontend-app.md](../architecture/components/frontend-app.md).
Don't inline English copy in JSX for new screens.

## Backend style

`server/` deliberately has zero HTTP-framework dependencies — routes are matched by hand in
`server/app.js`'s `route()` function. Follow the existing `if (req.method === X && path === Y)` pattern
rather than introducing a router library, unless the team decides otherwise (this would be a significant
architectural change — flag it, don't do it silently).

## Comments

Existing code favors small, purposeful comments explaining *why* (e.g. "Compute service-area info but DO
NOT block", "not used by browser-style Back") over restating *what* the code does. Match this style: avoid
comments that just restate the following line.

## Common mistakes to avoid

- Don't add a raw hex color or unlisted Tailwind palette class to a component — check `DESIGN.md` for the
  semantic token first.
- Don't add a new status/enum value in one layer (frontend type, backend `allowedStatuses`,
  `WORKFLOW_ORDER`) without the others — see
  [interfaces/schemas/booking-data-model.md](../interfaces/schemas/booking-data-model.md).
- Don't add a UI string without both `en` and `tr` entries in `LocaleContext.tsx`.
