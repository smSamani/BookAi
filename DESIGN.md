---
name: Signal Green
version: 2.0.0
updated: 2026-07-13
source_of_truth: true
implemented_in: src/index.css (@theme)
colors:
  # ---- Brand ----
  brand-green: '#06c167'   # Uber Eats green — primary brand
  brand-black: '#000000'
  brand-white: '#ffffff'
  # ---- Green ramp (derived from #06C167) ----
  green-50: '#e7f9f0'
  green-100: '#c3f0da'
  green-200: '#8fe3bc'
  green-300: '#4fd597'
  green-400: '#1fcc7e'
  green-500: '#06c167'
  green-600: '#04a65a'
  green-700: '#048a4b'
  green-800: '#037a43'
  green-900: '#024d2b'
  # ---- Neutral ramp (derived from pure black) ----
  neutral-0: '#ffffff'
  neutral-50: '#f6f6f6'
  neutral-100: '#eeeeee'
  neutral-200: '#e2e2e2'
  neutral-300: '#cfcfcf'
  neutral-400: '#afafaf'
  neutral-500: '#8a8a8a'
  neutral-600: '#757575'
  neutral-700: '#4a4a4a'
  neutral-800: '#2b2b2b'
  neutral-900: '#141414'
  neutral-1000: '#000000'
  # ---- Semantic ----
  primary: '#06c167'
  on-primary: '#ffffff'
  primary-hover: '#04a65a'
  primary-pressed: '#048a4b'
  primary-text: '#037a43'          # accessible green text on white (AA)
  primary-container: '#e7f9f0'
  on-primary-container: '#024d2b'
  secondary: '#1f1f1f'
  on-secondary: '#ffffff'
  background: '#ffffff'
  on-background: '#141414'
  surface: '#ffffff'
  surface-container-low: '#f6f6f6'
  surface-container: '#f1f1f1'
  surface-container-high: '#eaeaea'
  surface-variant: '#f1f1f1'
  on-surface: '#141414'
  on-surface-variant: '#6b6b6b'
  outline: '#757575'
  outline-variant: '#d6d6d6'
  error: '#e11900'
  on-error: '#ffffff'
  error-container: '#fce9e6'
  on-error-container: '#8a0f00'
  success: '#06c167'
  success-container: '#e7f9f0'
  on-success-container: '#024d2b'
  warning: '#ff8000'
  warning-container: '#ffefd9'
  on-warning-container: '#8a4a00'
  info: '#276ef1'
  info-container: '#e9f0fe'
  on-info-container: '#0a356f'
typography:
  font-sans: "'Inter', system-ui, sans-serif"       # body + UI
  font-display: "'Space Mono', monospace"            # headings + technical accents
  font-mono: "'JetBrains Mono', monospace"           # data, codes, references
  display-xl: { size: 60px, weight: 700, line: 1.05, tracking: -0.01em, family: display }
  display-lg: { size: 40px, weight: 700, line: 1.1, tracking: -0.01em, family: display }
  heading:    { size: 24px, weight: 700, line: 1.2, family: display }
  title:      { size: 18px, weight: 700, line: 1.25, family: display }
  body-lg:    { size: 18px, weight: 400, line: 1.55, family: sans }
  body:       { size: 16px, weight: 400, line: 1.55, family: sans }
  body-sm:    { size: 14px, weight: 400, line: 1.5, family: sans }
  label:      { size: 12px, weight: 600, line: 1, tracking: 0.12em, transform: uppercase, family: mono }
  data:       { size: 14px, weight: 500, family: mono }
spacing:
  base-unit: 4px
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64]
  gutter: 16px
  page-margin: 24px
radius:
  none: 0px
  sm: 6px
  md: 10px
  lg: 16px
  full: 9999px
shadows:
  xs: '0 1px 2px rgba(0,0,0,0.06)'
  sm: '0 2px 6px rgba(0,0,0,0.08)'
  md: '0 6px 16px rgba(0,0,0,0.10)'
  lg: '0 16px 40px rgba(0,0,0,0.12)'
---

# iFixNow Design System — "Signal Green"

> **This document is the single source of truth for all current and future screens.**
> The tokens defined here are implemented verbatim in [`src/index.css`](src/index.css) under `@theme`
> and consumed through Tailwind semantic utilities (e.g. `bg-primary`, `text-on-surface-variant`).
> Reusable primitives live in [`src/components/ui.tsx`](src/components/ui.tsx). **Never** hardcode hex
> values or raw Tailwind palette colors (`blue-500`, `red-500`, …) in components — always use tokens.

---

## 1. Design Philosophy

iFixNow is a mobile-repair booking product. Users arrive stressed (their device is broken) and want
**speed, clarity, and confidence**. The system pairs the friendly, high-contrast, action-forward energy
of **Uber Eats** with a light **technical/blueprint** accent that signals engineering competence.

Principles:

1. **Clarity over decoration.** Every screen answers "what do I do next?" in under two seconds.
2. **One primary action per screen.** The green button is the hero; everything else is quieter.
3. **Readable by default.** Sentence case for prose, generous line-height, real body font (Inter).
   Uppercase is an *accent*, never the medium for reading.
4. **Honest structure.** Mono labels, reference codes, and thin dividers nod to the "under-the-hood"
   repair craft without sacrificing legibility.
5. **Trust through transparency.** Prices, timelines, and statuses are always visible and specific.

## 2. Brand Voice

| Trait | Do | Don't |
|---|---|---|
| **Direct** | "Book online in minutes." | "Embark on your repair journey." |
| **Reassuring** | "Every repair is reviewed before work begins." | "We'll probably sort it out." |
| **Plain** | "Track repair" | "Initiate diagnostic telemetry" |
| **Specific** | "3–5 business days (mail-in)" | "Fast turnaround" |

- Sentence case for all UI copy and headings. UPPERCASE only for short mono labels/badges.
- Second person ("your device", "you'll receive"). Active voice.
- Numbers are concrete: prices as ranges (`$182–$223`), times as windows (`12 PM – 4 PM`).

## 3. Color Tokens

Colors are layered: **primitive ramps → semantic tokens**. Components consume **semantic** tokens only.

### 3.1 Brand
`#06C167` Uber Eats green + pure black `#000000` + pure white `#FFFFFF`. Everything else is derived.

### 3.2 Green ramp
`green-50 #e7f9f0` · `100 #c3f0da` · `200 #8fe3bc` · `300 #4fd597` · `400 #1fcc7e` ·
**`500 #06c167` (brand)** · `600 #04a65a (hover)` · `700 #048a4b (pressed)` ·
`800 #037a43 (accessible text)` · `900 #024d2b`

### 3.3 Neutral ramp (from pure black)
`0 #fff` · `50 #f6f6f6` · `100 #eeeeee` · `200 #e2e2e2` · `300 #cfcfcf` · `400 #afafaf` ·
`500 #8a8a8a` · `600 #757575` · `700 #4a4a4a` · `800 #2b2b2b` · `900 #141414` · `1000 #000`

### 3.4 Semantic tokens (use these)

| Token | Value | Use |
|---|---|---|
| `primary` | green-500 | Primary buttons, active states, selected fills, brand accents |
| `on-primary` | white | Text/icons on `primary` fills (large/bold labels only — see A11y) |
| `primary-hover` / `primary-pressed` | green-600 / 700 | Button interaction states |
| `primary-text` | green-800 | **Small green text on white** (links, inline emphasis) — AA compliant |
| `primary-container` | green-50 | Tinted backgrounds, selected chips, soft highlights |
| `on-primary-container` | green-900 | Text on `primary-container` |
| `secondary` | #1f1f1f | Near-black secondary/utility buttons |
| `background` / `surface` | white | Page and card backgrounds |
| `surface-container-low/‑/‑high` | #f6f6f6 / #f1f1f1 / #eaeaea | Elevated/nested surfaces, table stripes |
| `on-surface` | #141414 | Primary text |
| `on-surface-variant` | #6b6b6b | Secondary text, captions, icons (AA on white) |
| `outline` | #757575 | Standalone borders + muted text (AA on white) |
| `outline-variant` | #d6d6d6 | Hairline dividers, default input/card borders |
| `error` | #e11900 | Errors, destructive, required markers |
| `success` | green-500 | Success (shares brand green) |
| `warning` | #ff8000 | Awaiting parts, caution |
| `info` | #276ef1 | Neutral informational status (never a CTA) |

Each status also ships `*-container` / `on-*-container` pairs for soft badges.

## 4. Typography

Three families, each with one job:

- **Inter** (`font-sans`) — all body copy and UI. The readability workhorse.
- **Space Mono** (`font-display`) — headings and technical accents. Mixed-case, tight tracking.
- **JetBrains Mono** (`font-mono`) — data, reference codes, `[ LABELS ]`.

### Type scale

| Role | Class recipe | Size / weight / line |
|---|---|---|
| Display XL (hero) | `text-6xl font-display font-bold leading-[1.05]` | 60 / 700 / 1.05 |
| Display LG | `text-4xl md:text-5xl font-display font-bold` | 40–48 / 700 / 1.1 |
| Heading | `text-2xl font-display font-bold` | 24 / 700 / 1.2 |
| Title | `text-lg font-display font-bold` | 18 / 700 / 1.25 |
| Body LG | `text-lg` | 18 / 400 / 1.55 |
| Body | `text-base` | 16 / 400 / 1.55 |
| Body SM | `text-sm` | 14 / 400 / 1.5 |
| Label (mono) | `text-xs font-mono uppercase tracking-widest` | 12 / 600 / 1 |
| Data (mono) | `font-mono text-sm` | 14 / 500 |

**Rules:** headings are sentence case. Body ≥ 14px. Uppercase only for the mono `Label` role and short badges.
Reserve `font-mono` for identifiers, codes, timestamps, and `[ TAG ]` accents.

## 5. Spacing, Grid & Layout

- **Base unit: 4px.** Use the scale `4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64`. Gaps/padding snap to it.
- **Default card padding:** 20px (`p-5`) mobile, 24px (`p-6`) for content-heavy cards.
- **Page gutter:** 24px (`px-6`) on marketing; 20px (`px-5`) on app/dashboard headers.
- **Content max-widths:** landing `max-w-7xl`; wizard/forms `max-w-2xl`–`3xl`; tracking `max-w-2xl`;
  technician `max-w-4xl`; admin `max-w-5xl`. Center with `mx-auto`.
- **Grids:** cards use `grid gap-3/4` with `grid-cols-2 lg:grid-cols-4` (metrics) or `md:grid-cols-4`
  (feature steps). Stack to a single column below `md`.

## 6. Radius

`none 0` · **`sm 6px` (inputs, small chips-as-squares)** · **`md 10px` (buttons, inputs, controls)** ·
**`lg 16px` (cards, containers)** · `full` (pills, avatars, status badges, step dots).
Default to `md` for interactive controls and `lg` for containers. Avoid mixing many radii in one component.

## 7. Shadows / Elevation

Uber-soft, low-contrast. Elevation comes primarily from **surface tint + hairline border**, with shadow as a subtle lift.

`xs 0 1px 2px /.06` (cards at rest) · `sm 0 2px 6px /.08` (hover, sticky bars) ·
`md 0 6px 16px /.10` (popovers) · `lg 0 16px 40px /.12` (modals, the desktop app frame).
Never use colored/hard drop shadows.

## 8. Iconography

- **Library:** [`lucide-react`](https://lucide.dev), 1.5px stroke.
- **Sizes:** 16 (`w-4`) inline, 20 (`w-5`) controls, 24 (`w-6`) feature/empty states.
- Color icons with `currentColor` context (`text-on-surface-variant`, `text-primary`). Match the label's weight.
- One icon per action; never decorative icon clutter. Import named icons — avoid `import * as Icons`
  in shipping screens (it bloats the bundle).

## 9. Components

Compose from [`src/components/ui.tsx`](src/components/ui.tsx) before writing bespoke styles.

### 9.1 Buttons (`<Button>`)
| Variant | Look | Use |
|---|---|---|
| `primary` | green fill, white text, `hover:primary-hover` | The single main action |
| `secondary` | near-black fill, white text | Alternate strong action |
| `outline` | `outline-variant` border, hover→primary | Secondary actions |
| `ghost` | text only, hover surface tint | Tertiary / toolbar |

Sizes `sm h-9` · `md h-11` · `lg h-14`. Radius `md`. Always `font-semibold`, one icon max, `gap-2`.
Disabled: `opacity-50 cursor-not-allowed`. Focus: `ring-2 ring-primary/40`.

### 9.2 Cards (`<Card>`)
`bg-surface border border-outline-variant rounded-lg shadow-xs`. Pad `p-5`/`p-6`. Hover-interactive
cards add `hover:border-primary hover:shadow-sm transition-all`.

### 9.3 Form controls
- Inputs: `h-11`, `rounded-md`, `border-outline-variant`, `bg-surface`, placeholder `on-surface-variant`.
- Focus: `border-primary ring-2 ring-primary/30`. Error: `border-error/60 bg-error/5 ring-error`.
- Label above field (`text-sm font-semibold` or mono `Label`). Required marker: `text-error *`.
- Helper/error text `text-xs` below field; error uses `text-error` with an `AlertCircle` icon.

### 9.4 Chips / Tags
Info chips: `rounded-full bg-surface-container text-on-surface-variant border border-outline-variant px-2 py-0.5 text-xs`.
Selected: `bg-primary-container text-on-primary-container`.

### 9.5 Tables
Header row: `border-b border-outline-variant`, `font-semibold text-on-surface-variant`, left-aligned.
Rows: `border-b border-outline-variant last:border-0`, `hover:bg-surface-container-low`. Numbers `tabular-nums text-right`.
Wrap in `overflow-x-auto` with a `min-w-[…]` inner table so it scrolls on mobile, never breaking the page.

## 10. Status Colors (repair lifecycle)

Canonical mapping — implemented in `StatusBadge` ([`ui.tsx`](src/components/ui.tsx)) and `REPAIR_STATUS_META`
([`mockApi.ts`](src/api/mockApi.ts)). Use `<StatusBadge>` everywhere; never re-map ad hoc.

| Status | Token pair | Meaning |
|---|---|---|
| `received` | info | Logged, queued |
| `diagnosing` | info | Under inspection |
| `awaiting_parts` | warning | Parts on order |
| `in_repair` | primary | Actively repaired |
| `quality_check` | warning | Final checks |
| `ready` | success | Ready for return/collection |
| `completed` | neutral | Closed |

Priority badges: `high → error-container`, `normal/low → surface-container`.

## 11. Feedback States

Every data view must handle all four:

- **Loading** — `<Skeleton>` shimmer blocks matching final layout (`.skeleton` class). Never a bare spinner for full pages; use `Loader2` spin only inside buttons.
- **Empty** — `<StateBlock>` neutral: soft circle icon, title, one-line description, optional action.
- **Error** — `<StateBlock tone="error">`: error-tinted icon, plain-language cause, a retry action.
- **Success** — green `success-container` circle + check (see `SuccessScreen`), or inline `StatusBadge ready`.

## 12. Motion

- **Durations:** micro 150ms, standard 300ms, entrance 400–700ms. **Easing:** `cubic-bezier(0.16, 1, 0.3, 1)`.
- Named utilities in `index.css`: `animate-fade-in`, `animate-slide-up-fade`, `animate-scale-in`,
  `animate-zoom-in-fade`, `animate-step-enter`, `pulse-success-ring`, `skeleton`.
- **View Transitions API** drives wizard step slides (`forward`/`backward` types).
- **Hover:** color and 1px transform only; no layout shift.
- **Reduced motion:** honor `prefers-reduced-motion` — view transitions disable automatically. New motion must too.
- The **landing X-ray scanner** motion is intentional and **frozen**: only its colors track the tokens
  (`--color-primary`, green glow). Do not alter its timing/animation.

## 13. Accessibility

- **Contrast:** body text targets AA (≥4.5:1). `on-surface`, `on-surface-variant`, `outline`, `primary-text`
  all pass on white. **`primary` green is light** — white text on green (`on-primary`) meets AA only for
  **large/bold ≥18.66px** labels (our CTAs qualify). For small green **text** on white, use `primary-text`
  (`green-800`), never `primary`.
- **Focus:** visible `ring-2 ring-primary/40` on all interactive elements; never remove outlines without a replacement.
- **Hit targets:** ≥44px (controls are `h-11`/`h-14`; icon buttons `p-2`).
- **Semantics:** real `<button>`/`<a>`/`<table>`; `aria-label` on icon-only buttons; inputs have associated `<label>`.
- **Never rely on color alone** — pair status color with text and an icon/dot.

## 14. Responsive Rules

- **Mobile-first.** Base styles target ~375px; layer up at `md` (768) and `lg` (1024).
- Single column below `md`; multi-column grids above. Sticky bottom action bar on mobile, inline CTA on desktop.
- Respect safe areas: `pb-[calc(1rem+env(safe-area-inset-bottom))]` on bottom bars.
- Horizontal overflow is contained (`overflow-x-auto` on tables/scrollers); the page body never scrolls sideways.
- Desktop app frame: the booking wizard is a centered `max-w-4xl` card with `rounded-xl shadow-lg`; full-bleed on mobile.

## 15. Naming Conventions

- **Semantic-first tokens:** `--color-<role>[-<variant>]` (e.g. `on-surface-variant`). Primitives: `--color-<ramp>-<step>`.
- **Files:** pages `PascalCasePage.tsx` in `src/pages`; shared primitives in `src/components/ui.tsx`;
  data access in `src/api/`. Types in `src/types`.
- **Status/enum values:** `snake_case` (`awaiting_parts`) matching the API contract.
- **CSS utilities:** kebab-case (`.animate-step-enter`, `.skeleton`).

## 16. Do's & Don'ts

**Do**
- Consume semantic tokens and `ui.tsx` primitives.
- Keep one primary green action per screen.
- Write sentence case; reserve UPPERCASE for mono labels/badges.
- Handle loading / empty / error / success for every data view.
- Use `primary-text` for small green text.

**Don't**
- Hardcode hex or raw Tailwind palette colors (`blue-500`, `red-500`, `emerald-500`).
- Put white text on `primary` at small sizes.
- Uppercase paragraphs or long headings.
- Invent new radii/shadows outside the scale.
- Change the landing scanner's motion.

---

## 17. Screen Audit (as of v2.0.0, 2026-07-13)

Legend: ✅ conforms · 🟡 partial (works, cascaded to new tokens, needs polish) · ⬜ new (built to spec).

| Screen | File | Status | Notes / follow-ups |
|---|---|---|---|
| Landing | [`LandingPage.tsx`](src/pages/LandingPage.tsx) | ✅ | Rebuilt: Inter body, sentence case, green CTAs, rounded cards, Track + staff entry points. Motion preserved. |
| X-ray animation | [`XRayPhone.tsx`](src/components/XRayPhone.tsx) / `.css` | ✅ | Colors now token-driven; glow → green. **Motion unchanged** per requirement. |
| Progress bar | [`ProgressBar.tsx`](src/components/ProgressBar.tsx) | ✅ | Rounded step dots, accessible warranty pill, green fill, sentence-case labels. |
| Success screen | [`SuccessScreen.tsx`](src/components/SuccessScreen.tsx) | ✅ | Consumes API `confirmation` (loading skeleton for reference); tokenized success/error. |
| Repair tracking | [`RepairTrackingPage.tsx`](src/pages/RepairTrackingPage.tsx) | ⬜ | New. Search + loading/empty/error/found states, lifecycle timeline. |
| Technician dashboard | [`TechnicianDashboardPage.tsx`](src/pages/TechnicianDashboardPage.tsx) | ⬜ | New. Filters, job cards, status + priority badges, skeleton/empty/error. |
| Admin dashboard | [`AdminDashboardPage.tsx`](src/pages/AdminDashboardPage.tsx) | ⬜ | New (placeholder). Metrics, status breakdown, recent table; wired to mock API. |
| Step 1 · Device & issue | [`Step1DeviceIssue.tsx`](src/components/Step1DeviceIssue.tsx) | 🟡 | Colors cascaded to green; still heavy UPPERCASE + mono + sharp borders. **To do:** sentence-case labels, `rounded-md` controls, Inter for descriptions, replace `import * as Icons` (bundle). Fix stale `Xiaomi` brand entry (not in `Brand` type). |
| Step 2 · Service details | [`Step2RepairDetails.tsx`](src/components/Step2RepairDetails.tsx) | 🟡 | Tokenized (incl. error states). **To do:** rounded cards/inputs, sentence case, soften mono density, adopt `<Card>`/`<Button>`. |
| Step 3 · Review & submit | [`Step3ReviewSubmit.tsx`](src/components/Step3ReviewSubmit.tsx) | 🟡 | Tokenized error/required states. **To do:** sentence-case section titles, `rounded-lg` manifest card, adopt shared inputs; drop residual all-caps field labels (`FULL_NAME` → "Full name"). |

**Systemic follow-ups (tracked, non-blocking):**
1. Migrate the three wizard steps fully onto `ui.tsx` primitives and radius/type rules (the 🟡 rows).
2. Code-split `lucide-react` usage in Step 1 to cut the JS bundle (currently ~925 kB).
3. Add a shared `PageHeader` primitive (tracking/technician/admin repeat the sticky back-header).
4. Consider extracting the estimate calculator from `BookingContext` into `src/api/` for a clean server swap.
