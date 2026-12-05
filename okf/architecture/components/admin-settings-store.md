---
type: Module
title: Admin Settings Store
description: Runtime configuration for AI provider, service coverage, and pricing with provider secrets injected outside application settings.
resource: ../../../server/services/adminSettingsStore.js
tags: [architecture, backend, persistence, configuration, security]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-02T23:33:54Z
sources:
  - id: admin-settings-store
    resource: ../../../server/services/adminSettingsStore.js
    title: Settings read/write/merge over storage/admin-settings.json
  - id: repair-issues-data
    resource: ../../../server/data/repairIssues.js
    title: Backend repair-issue taxonomy defaults and stable pricing keys
  - id: repair-issue-service
    resource: ../../../server/services/repairIssueService.js
    title: Customer-safe repair-issue projection over configured settings
  - id: runtime-settings
    resource: ../../../server/services/runtimeSettings.js
    title: JSON/PostgreSQL runtime settings adapter
  - id: secret-config
    resource: ../../../server/config/secrets.js
    title: Private provider-secret injection and safe metadata
  - id: secret-docs
    resource: ../../../server/security/SECRETS.md
    title: Secret classification, migration, and operational boundary
  - id: settings-validation
    resource: ../../../server/repositories/settingsValidation.js
    title: Plaintext-secret and safe-reference validation
---

## What it is

`server/services/adminSettingsStore.js` persists three runtime-editable settings groups to
`server/storage/admin-settings.json` (gitignored) for explicit JSON compatibility: `ai` (voice-intake
provider config), `coverage` (service areas), and `pricing` (repair issues, custom devices, per-device
price overrides). In PostgreSQL runtime mode, `server/services/runtimeSettings.js` reads the equivalent
non-secret settings through the settings repository and applies the same defaults/normalization. Defaults
come from `server/data/serviceAreas.js`, `server/data/istanbulServiceAreas.js`, and
`server/data/repairIssues.js`.

## Key behaviors

- **Provider values are environment-only.** `getAiRuntimeSettings()` resolves provider values from the
  injected runtime secret provider. JSON and PostgreSQL settings may retain only a validated
  `geminiSecretReference`/`openaiSecretReference`; they never supply a provider value to `voiceService`.
- **Admin responses expose metadata only.** `publicAdminSettings()` returns configured state, safe source
  metadata, and a reference name where appropriate. It no longer returns key previews or any secret value.
- **Legacy plaintext is blocked.** Existing non-empty legacy JSON key fields are reported as migration
  findings and make settings writes fail closed so an operator cannot silently overwrite the only copy.
- **JSON is compatibility-only.** `server/storage/admin-settings.json` remains an explicit development/test
  compatibility store; production-like runtime rejects JSON persistence. PostgreSQL settings use the same
  non-secret boundary and database-level reference columns.
- **Istanbul service areas are always re-merged from code**, not just persisted state:
  `withIstanbulServiceAreas()` re-applies the current `istanbulServiceAreas.js` district list on every
  read, only carrying over `supports`/capacity fields an admin has customized. This means adding a new
  Istanbul district to the code takes effect immediately for all installs without a data migration.
- **`updatePricing`'s `customDevices` mapping fills in defaults** (`repairTier: "standard"`,
  `partsProfile: "stocked"`, generated `id: custom:<uuid>` if missing) — a partial device object from the
  client is always normalized to a complete one before persisting.
- **Repair-issue settings are normalized against the backend taxonomy.** `mergeSettings()` preserves the
  canonical stable IDs and enriches legacy persisted issue entries with translations, active state,
  applicability, display order, icon metadata, and pricing relationships. An explicit `active: false` is
  preserved for legacy readability and is rejected for new estimates/bookings by the API boundary.

## Consumers

| Reader | Uses |
|---|---|
| `catalogService.js` | `getCustomDevices()` |
| `estimateService.js` | `getConfiguredRepairIssues()`, `getDevicePriceRange()` |
| `repairIssueService.js` | `getConfiguredRepairIssues()` for customer-safe taxonomy listing and selection resolution |
| `serviceAreaService.js` | `getConfiguredServiceAreas()` |
| `voiceService.js` | Runtime settings adapter; JSON mode uses `getAiRuntimeSettings()` |
| `app.js` (`/api/admin/settings*` routes) | `publicAdminSettings()`, `updateAiSettings()`, `updateCoverage()`, `updatePricing()` |

## Common mistakes to avoid

- Don't add provider values to this store, a new JSON path, or a PostgreSQL ordinary setting. Use the
  injected secret provider and the redaction boundary in `server/security/redaction.js`.
- Don't bypass `getConfiguredRepairIssues()` when reading repair-issue settings — admin pricing overrides
  are normalized through this module, while the backend taxonomy data remains the stable default and pricing
  relationship source.
- Don't hand-edit `server/storage/admin-settings.json` — `mergeSettings()` expects specific nested shapes
  and will silently fall back to defaults on a parse/shape error. PostgreSQL mode must use the settings
  repository and must not write plaintext provider secrets to application tables.
