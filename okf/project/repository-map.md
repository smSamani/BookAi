---
type: Reference
title: Repository Map
description: Top-level directories in AtaProject and what each one owns.
resource: ../../
tags: [project, reference, navigation]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-12T10:37:25Z
sources:
  - id: repo-root
    resource: ../../
    title: Repository root listing
---

## Top-level layout

| Path | Owner | Contents |
|---|---|---|
| [`src/`](/src/) | frontend | React SPA: pages, components, contexts, API client, types. See [architecture/components/frontend-app.md](../architecture/components/frontend-app.md). |
| [`server/`](/server/) | backend | Node `http` API server, services, data, JSON storage, tests. See [architecture/components/backend-api-server.md](../architecture/components/backend-api-server.md). |
| [`docs/`](/docs/) | shared | `API_CONTRACTS.md` — canonical REST API + integration status doc; keep it in sync with `server/`. |
| [`public/`](/public/) | frontend | Static assets served as-is by Vite (favicon, icon sprite). |
| `DESIGN.md` (root) | shared | Canonical design-token source of truth ("Signal Green" design system). |
| `README.md` (root) | shared | Frontend/backend ownership boundary, npm scripts. |
| [`agent/`](/agent/) | agent runtime | P5-T01 deterministic LangGraph foundation, explicit checkpoint lifecycle, local Studio export, and focused tests. It is not wired into production startup. |
| [`langgraph.json`](/langgraph.json) | agent tooling | Local-only LangGraph graph export; it contains no secrets or production configuration. |
| `AGENTS.md` (root) | shared | Agent operating instructions — read this and `okf/index.md` first. |
| `okf/` | shared | This knowledge bundle. |
| `.env.example` / `server/.env.example` | shared | Documented environment variables (frontend/backend respectively). |
| `.claude/`, `.github/`, `.cursor/`, `.codex/`, etc. | tooling/CI | Bundled AI-coding-tool packs plus the P8-T09 read-only release-gate workflow in `.github/workflows/`. |
| `scripts/release/` | release verification | Fixed-command local release-gate runner and CLI; it emits a bounded evidence manifest without deployment side effects. |
| `dist/` | build output | Vite production build output — generated, do not edit. |
| `node_modules/` | build output | npm dependencies — generated, do not edit. |

## `src/` subdirectories

| Path | Contents |
|---|---|
| `src/pages/` | Top-level views: `LandingPage`, `RepairTrackingPage`, `DashboardPage`. |
| `src/components/` | Booking wizard steps, shared UI primitives (`ui.tsx`), landing animation (`XRayPhone`), chat (`RepairChat`), progress indicators. |
| `src/components/dashboard/` | Staff dashboard: `AdminPanel`, `TechnicianPanel`, `AdminControlPanel` (AI/coverage/pricing settings), `StatusControl`, `BookingTimeline`. |
| `src/context/` | `BookingContext` (wizard state + client estimate), `NavigationContext` (history-backed SPA router), `LocaleContext` (EN/TR + USD/TRY). |
| `src/api/` | `client.ts` (typed backend HTTP client, canonical types), `mockApi.ts` (historical filename for the frontend API adapter; no booking fallback). |
| `src/types/booking.ts` | Frontend-side booking/domain types (distinct from, and not identical to, backend JSON shapes in `client.ts`). |
| `src/lib/googleMaps.ts` | Lazy-loads the Google Maps JS API for the admin coverage map. |
| `src/data/istanbulDistrictBoundaries.ts` | Istanbul district polygon data used by the admin coverage map UI. |

## `server/` subdirectories

| Path | Contents |
|---|---|
| `server/app.js` | All HTTP route definitions (single-file router, no framework). |
| `server/index.js` | Process entry point: loads `.env`, starts the HTTP server. |
| `server/services/` | `bookingStore`, `adminSettingsStore`, `catalogService`, `estimateService`, `serviceAreaService`, `voiceService` — see [architecture/index.md](../architecture/index.md). |
| `server/data/` | Static reference data: device catalog, repair issue catalog, Turkey service areas, Istanbul district polygons. |
| `server/db/schema.sql` | Intended Postgres schema — **not currently used**; real persistence is JSON files in `server/storage/`. |
| `server/storage/` | Gitignored runtime state: `bookings.json`, `admin-settings.json` (non-secret compatibility settings; provider values are injected outside persistence). |
| `server/tests/api.test.js` | `node:test` integration tests against a live in-process server instance. |
