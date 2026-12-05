---
type: Integration
title: Google Maps Coverage Editor
description: Lazy-loaded Google Maps JS API used by the admin dashboard to visualize and edit Istanbul district service coverage.
resource: ../../../src/lib/googleMaps.ts
tags: [architecture, integration, maps]
status: stable
generated:
  by: claude-code/claude-sonnet-5
  at: 2026-07-25T09:22:13Z
sources:
  - id: google-maps-lib
    resource: ../../../src/lib/googleMaps.ts
    title: loadGoogleMaps() script-injection loader
  - id: admin-control-panel
    resource: ../../../src/components/dashboard/AdminControlPanel.tsx
    title: Coverage map UI (Google Maps + SVG fallback)
  - id: istanbul-boundaries
    resource: ../../../src/data/istanbulDistrictBoundaries.ts
    title: Istanbul district polygon data
---

## What it does

The admin dashboard's Coverage section (`AdminControlPanel.tsx`) shows an interactive map of Istanbul
districts, colored by which service methods (pickup/technician/dropoff/post) are enabled, so an admin can
toggle coverage per district.

## Loading strategy

[`src/lib/googleMaps.ts`](/src/lib/googleMaps.ts) lazily injects the Google Maps JS API `<script>` tag
on first use (`loadGoogleMaps()`), keyed by `VITE_GOOGLE_MAPS_API_KEY`. It memoizes the loading promise on
`window.__ataGoogleMapsPromise` so repeated calls (e.g. re-mounting the panel) don't inject the script
twice, and tracks requested libraries in `window.__ataGoogleMapsLibraries`.

**Without a key**, `loadGoogleMaps()` rejects immediately (`Missing Google Maps API key.`) —
`AdminControlPanel.tsx` handles this by falling back to a hand-rolled SVG rendering of the district
polygons (`FALLBACK_MAP_WIDTH/HEIGHT`, `FALLBACK_BOUNDS` computed from
`ISTANBUL_DISTRICT_BOUNDARIES`), so the coverage editor is usable even without billing configured on a
Google Cloud project.

## Data

District polygons live in [`src/data/istanbulDistrictBoundaries.ts`](/src/data/istanbulDistrictBoundaries.ts)
(frontend, for map rendering) and separately in
[`server/data/istanbulServicePolygons.js`](/server/data/istanbulServicePolygons.js) (backend, for
`serviceAreaService`'s point-in-polygon GPS matching in `POST /api/service-areas/validate`). These are
two independent copies of similar geographic data for two different purposes (display vs. matching) —
verify both if a district boundary needs correcting.

## Common mistakes to avoid

- Don't assume `window.google` is available synchronously — always go through `loadGoogleMaps()`, which
  handles the "already loaded" and "still loading" cases.
- Don't skip the SVG fallback path when testing without a `VITE_GOOGLE_MAPS_API_KEY` — it's the only way
  to exercise the coverage editor without a paid Google Maps key in dev.
- Google Maps API key is a **public**, domain-restrictable browser key (`VITE_*`), unlike the server-side
  `GEMINI_API_KEY`/`OPENAI_API_KEY` — see [conventions/security.md](../../conventions/security.md).
