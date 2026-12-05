---
type: Data Model
title: Device Catalog (Core API Authority)
description: Backend-owned device catalog data consumed by the customer website and staff pricing UI, with an explicit bounded custom-device path.
resource: ../../../
tags: [interfaces, data-model, catalog]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-02T15:22:05Z
sources:
  - id: mock-api
    resource: ../../../src/api/mockApi.ts
    title: Frontend API adapter; no production catalog or booking authority
  - id: admin-control-panel
    resource: ../../../src/components/dashboard/AdminControlPanel.tsx
    title: Staff pricing UI consuming backend catalog records
  - id: catalog-service
    resource: ../../../server/services/catalogService.js
    title: Backend catalog listing, filtering, lookup, and custom-device metadata
  - id: catalog-data
    resource: ../../../server/data/catalog.js
    title: Backend-owned Turkey-facing website device catalog
  - id: api-contracts
    resource: ../../../docs/API_CONTRACTS.md
    title: Device catalog endpoint and response contract
  - id: server-app
    resource: ../../../server/app.js
    title: Catalog ID, label, and custom-device validation at API boundaries
  - id: api-client
    resource: ../../../src/api/client.ts
    title: Frontend catalog response types and API client
  - id: step1
    resource: ../../../src/components/Step1DeviceIssue.tsx
    title: Customer device picker consuming the Core API catalog
  - id: booking-types
    resource: ../../../src/types/booking.ts
    title: BookingData deviceId and custom-device representation
  - id: catalog-test
    resource: ../../../server/tests/catalog.test.js
    title: Safe catalog contract tests
  - id: estimate-service
    resource: ../../../server/services/estimateService.js
    title: Backend estimate authority and custom-device pricing behavior
  - id: pricing-test
    resource: ../../../server/tests/pricing.test.js
    title: Safe pricing authority tests
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend-owned repair-issue taxonomy related to device pricing
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Customer-safe repair-issue projection and device applicability filter
  - id: repair-issue-test
    resource: ../../../server/tests/repair-issues.test.js
    title: Safe repair-issue taxonomy contract tests
  - id: shared-contract-runtime
    resource: ../../../shared/contracts/catalog.js
    title: Shared Zod catalog runtime schema and public projection
  - id: shared-contract-test
    resource: ../../../server/tests/contracts.test.js
    title: Safe shared runtime contract tests
---

## Authority

P1-T01 makes the Core API the implemented production source of truth for device catalog facts used by the
current website. The canonical records live in [`server/data/catalog.js`](/server/data/catalog.js) and are
served, filtered, and resolved by `catalogService`. Active persisted custom devices are included through
the existing admin settings path. The frontend does not maintain a second production catalog.

The website-required smartphone, tablet, and smartwatch selections are represented by backend records with
stable identifiers. The customer Step 1 picker and the staff Pricing panel both consume the same
`GET /api/devices` response through [`src/api/client.ts`](/src/api/client.ts). This direction is
**Implemented** and **Verified** by the focused catalog tests and the production frontend build.

P1-T05 adds the shared `publicDeviceSchema` runtime contract and uses it at the Core API response
boundary and in frontend response parsing. The schema is an allow-list for public catalog fields; admin
settings and pricing metadata are not part of the customer catalog projection.

## Device record

```ts
type DeviceCatalogItem = {
  id: string;
  brand: string;
  model: string;
  category: "smartphone" | "tablet" | "smartwatch";
  series: string;
  releaseYear: number;
  turkeyMarketStatus: "current" | "recent" | "legacy-supported" | "uncatalogued";
  aliases: string[];
  repairTier: "budget" | "standard" | "upper-mid" | "premium" | "foldable";
  partsProfile: "stocked" | "limited" | "special-order";
  active: boolean;
  custom: boolean;
};
```

Known records use stable backend IDs such as `apple-iphone-15`. `active: false` records are excluded from
normal catalog listings and cannot be resolved for new estimates or bookings. `custom: true` distinguishes
persisted admin-added records from static catalog records; neither flag changes the separate pricing
authority described below.

## API behavior

- `GET /api/devices?category=all` returns all active website catalog categories. The historical default
  `category=smartphone` remains for compatibility. `query`, `brand`, `status`, `limit`, and `offset` are
  supported by the existing endpoint.
- The response has deterministic `metadata`, `total`, `limit`, `offset`, and `items` fields. Metadata
  exposes the available categories and brands plus the explicit custom-device capability and its maximum
  model-text length.
- `GET /api/devices/:deviceId` returns one active public record or a controlled `404 device_not_found`.
- `POST /api/estimates` and `POST /api/bookings` validate a supplied known `deviceId`. If brand, model, or
  category labels are also supplied, they must match the resolved backend record.
- Unknown IDs are rejected; they are never used to select an arbitrary object or silently converted into a
  known model.

## Custom and unlisted devices

`Other / unlisted device` is an explicit customer path, not a catalog brand. The UI clears `deviceId` and
sends bounded brand/model text. The backend validates text length (currently at most 120 characters),
creates a per-request `custom: true` synthetic record for estimates or bookings, and marks it
`turkeyMarketStatus: "uncatalogued"`. It does not trust customer-supplied series, release year, repair
tier, or parts profile, and it does not add the text to the reusable catalog.

Catalog-load failure is visible in Step 1 and offers the explicit unlisted-device path. The frontend does
not silently restore the removed static catalog when the Core API is unavailable.

## Relationship to pricing and repair issues

Catalog authority now feeds the P1-T02 Core API estimator. Known devices use configured backend issue
pricing, tier rules, service-method fees, and active per-device overrides; the estimate response is TRY and
includes assumptions, version, validity, and customer-safe warnings. Unlisted devices receive a manual
assessment result unless complete device-specific overrides exist. P1-T03 makes the backend repair-issue
taxonomy authoritative, including stable IDs, translations, active state, device applicability, and the
`other` to `diagnostics` compatibility adapter. P1-T04 removes the browser-only booking fallback, so this
catalog document now has no separate mock booking compatibility path to account for.

## Common mistakes to avoid

- Do not add a new production model list to `src/`; add or update backend catalog data and expose it through
  `GET /api/devices`.
- Do not treat a custom model string as a known catalog ID or reusable catalog record.
- Do not infer authoritative pricing from catalog fields; call the Core API estimator. The pricing authority
  path is **Implemented** and **Verified** by the pricing contract tests.
- Do not add a repair-issue list to `src/`; consume `GET /api/repair-issues` and use its stable IDs. Taxonomy
  changes belong in the backend data/service path and its API contract tests.
- Do not treat any frontend-generated value as a booking reference. P1-T04 requires booking references and
  success state to come from a valid Core API response.
