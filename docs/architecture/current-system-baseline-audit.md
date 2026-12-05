# iFixNow Current System Baseline Audit

## 1. Document metadata

| Field | Value |
|---|---|
| Audit date | 2026-08-01T22:56:04Z |
| Auditor identifier | openai-codex/gpt-5 |
| Repository branch | main |
| Audit baseline commit | cf4e6f7fc6cefdea75824ce6b69dc7a181ad00ff (`chore: establish iFixNow repository baseline`) |
| Working-tree status at start | Clean |
| Master Plan phase/task | Phase 0, `P0-T01 -- Verify current code against OKF` |
| Scope | Read-only architecture and implementation audit, plus permitted documentation updates |
| Limitations | No destructive server tests; no storage JSON modifications; no external AI calls; secrets in `.env` files were not read |

Commands executed during the audit are recorded in section 16 and in the final completion note.

## 2. Executive summary

iFixNow is currently a working prototype composed of a Vite React SPA in `src/` and a dependency-free Node `http` API in `server/`. The app supports a landing page, a three-step booking wizard, public repair tracking with chat, and a shared admin/technician dashboard. Runtime persistence is JSON-file based, with bookings in `server/storage/bookings.json` and admin settings, pricing, coverage, custom devices, and AI provider keys in `server/storage/admin-settings.json`.

The OKF baseline is broadly reliable. Its core claims about the frontend/backend boundary, raw Node backend, JSON persistence, optional `STAFF_TOKEN`, backend status set, frontend mock fallback, and catalog/pricing drift are confirmed by code. The highest-risk discrepancies are not new contradictions but production blockers already called out by OKF and the Master Plan: open staff routes when `STAFF_TOKEN` is absent, plaintext provider-key persistence, wildcard CORS default, no rate limits, public tracking by reference only, non-atomic JSON writes, and frontend-only in-memory booking fallback when the backend is unavailable.

The repository is `ready_with_known_constraints` for Phase 1. Phase 1 can begin only if it treats the current Core API/catalog/pricing contract as prototype-grade and stabilizes those contracts before any customer-facing agent writes bookings.

Blocking human decisions:

- Decide the authoritative catalog, repair-issue taxonomy, estimate currency, and pricing source.
- Decide whether production must remove or disable the in-memory mock booking fallback.
- Decide the production staff/auth/service-identity model.
- Decide the customer verification and rate-limit policy for public tracking and repair chat.
- Decide whether the "Other brand" step-2 direct-submit path is intended while customer details are still validated in step 3.

## 3. Repository architecture map

| Area | Paths | Current role |
|---|---|---|
| Frontend entry | `index.html`, `src/main.tsx`, `src/App.tsx` | Vite SPA entry and in-memory view switch |
| Frontend state | `src/context/BookingContext.tsx`, `src/context/NavigationContext.tsx`, `src/context/LocaleContext.tsx` | Booking wizard state, history-backed view navigation, language/currency |
| Frontend API adapters | `src/api/client.ts`, `src/api/mockApi.ts` | Typed HTTP client plus storefront catalog, local estimator, and fallback mock store |
| Product surfaces | `src/pages/LandingPage.tsx`, `src/pages/RepairTrackingPage.tsx`, `src/pages/DashboardPage.tsx` | Landing, tracking/chat, staff dashboard |
| Booking wizard | `src/components/Step1DeviceIssue.tsx`, `Step2RepairDetails.tsx`, `Step3ReviewSubmit.tsx`, `SuccessScreen.tsx` | Three-step booking flow and success state |
| Staff dashboard | `src/components/dashboard/*`, `src/components/RepairChat.tsx` | Admin operations/settings, technician queue, status control, chat |
| Backend entry | `server/index.js`, `server/app.js` | `.env` loading, listener, route dispatch, error/CORS handling |
| Backend services | `server/services/*.js` | Catalog, estimate, service area, voice, booking store, admin settings |
| Backend data | `server/data/*.js` | Seed device catalog, repair issues, service areas, Istanbul polygons |
| Active runtime storage | `server/storage/bookings.json`, `server/storage/admin-settings.json` | Gitignored JSON persistence, not modified by this audit |
| Future schema | `server/db/schema.sql` | Intended Postgres design; not imported or used at runtime |
| Tests | `server/tests/api.test.js` | Only automated test suite; destructive booking-store cleanup |
| Documentation | `AGENTS.md`, `README.md`, `DESIGN.md`, `docs/API_CONTRACTS.md`, `okf/**`, `IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md` | Working instructions, contracts, generated knowledge, production plan |
| Generated/ignored | `node_modules/`, `dist/`, `.env*`, `server/storage/*.json`, `.DS_Store` | Dependencies, build output, local secrets/data; not source |
| Infrastructure/CI | `.github/prompts/**` only | AI-tool prompt packs; no app CI/CD, Docker, reverse proxy, or deployment config found |

Ownership boundary: `src/` is frontend-owned and `server/` is backend-owned. They communicate through HTTP only, primarily via `src/api/client.ts` and `server/app.js`.

## 4. Runtime and dependency baseline

| Source | Finding |
|---|---|
| `package.json` | ESM project, scripts: `dev`, `server`, `dev:server`, `build`, `lint`, `test:server`, `preview` |
| `package-lock.json` | lockfileVersion 3; actual locked direct versions include React 19.2.7, React DOM 19.2.7, Vite 8.1.0, TypeScript 6.0.3, Tailwind CSS 4.3.1, `@tailwindcss/vite` 4.3.1, `@vitejs/plugin-react` 6.0.3, oxlint 1.71.0, framer-motion 12.42.2, lucide-react 1.23.0 |
| Local runtime used for audit | Node v22.13.0, npm 10.9.2 |
| `vite.config.ts` | React and Tailwind Vite plugins; dev server `allowedHosts: ['.trycloudflare.com']` |
| `.env.example` | `VITE_API_BASE_URL=http://localhost:8787/api`, `VITE_GOOGLE_MAPS_API_KEY=` |
| `server/.env.example` | `GEMINI_API_KEY`, `GEMINI_MODEL`, `PORT=8787`, `HOST=127.0.0.1`, `CORS_ORIGIN=*`, optional `STAFF_TOKEN` |
| `server/index.js` | Loads `server/.env` with `process.loadEnvFile`, starts `createServer()` at `HOST:PORT` |

## 5. Product surface inventory

| Surface | Implementation | Backend dependency |
|---|---|---|
| Landing page | `src/pages/LandingPage.tsx` | None for basic navigation |
| Booking wizard | `src/App.tsx`, `BookingContext`, `Step1/2/3`, `SuccessScreen` | Booking create, service-area validation, voice summarize; catalog/estimate still local |
| Repair tracking | `RepairTrackingPage`, `RepairProgress`, `RepairChat` | `GET /api/bookings/:ref/status`, `POST /api/bookings/:ref/messages` |
| Staff dashboard | `DashboardPage`, `AdminPanel`, `TechnicianPanel`, `StatusControl`, `AdminControlPanel` | Admin/technician endpoints gated only when `STAFF_TOKEN` exists |
| Admin settings | `AdminControlPanel` | AI, coverage, pricing PATCH endpoints |

## 6. Frontend findings

| Finding | Evidence | Classification |
|---|---|---|
| React SPA with TypeScript and Vite | `src/main.tsx`, `src/App.tsx`, `package.json`, `vite.config.ts` | confirmed |
| No conventional URL router | `NavigationContext.tsx` stores `view` and browser history state; `App.tsx` switches over `landing`, `booking`, `tracking`, `dashboard` | confirmed |
| Browser back is supported through History API | `NavigationContext.tsx` `replaceState`, `pushState`, `popstate`; `BookingContext.tsx` step history | confirmed |
| Booking state is frontend-local | `BookingContext.tsx` `defaultBookingData`, `useState`, `updateField` | confirmed |
| Customer estimate is frontend-local USD | `BookingContext.tsx` `estimate` useMemo over `REPAIR_ISSUES` basePrice and multipliers | confirmed |
| Storefront catalog and issues are local | `src/api/mockApi.ts` `DEVICE_MODELS`, `BRANDS`, `REPAIR_ISSUES` | confirmed |
| Submission tries backend then falls back to memory | `mockApi.ts` `submitBooking()` catches `backendApi.createBooking()` and seeds `repairStore` | confirmed |
| Backend-unavailable booking exists only in browser memory | `mockApi.ts` `repairStore` Map and `REP-26-` references | confirmed |
| Service-area validation falls back to local heuristic if backend is unreachable | `mockApi.ts` `checkPostcode()` catch path | missing_from_okf |
| Tracking uses only backend status API | `RepairTrackingPage.tsx` calls `api.getBookingStatus`; it does not use `mockApi.getRepairByReference` | confirmed |
| Staff token is stored in localStorage when set | `client.ts` `ata_staff_token` | confirmed |
| Locale is English/Turkish with localStorage persistence | `LocaleContext.tsx` `STRINGS.en`, `STRINGS.tr`, `ata_language` | confirmed |
| Exchange rate is fetched client-side from a public API with a hardcoded fallback | `LocaleContext.tsx` `RATE_URL=https://open.er-api.com/v6/latest/USD`, `FALLBACK_USD_TRY` | missing_from_okf |
| Step 2 "Other" submit path can hit validation before customer details are collected | `App.tsx` calls `triggerSubmit()` for `brand === 'Other'`; `BookingContext.tsx` requires name and phone | requires_human_decision |

Hard-coded production-sensitive values found in frontend:

- `VITE_API_BASE_URL` default fallback `http://localhost:8787/api` in `src/api/client.ts`.
- Staff bearer token localStorage key `ata_staff_token`.
- Public exchange-rate endpoint in `LocaleContext.tsx`.
- Mock demo references and demo customer names in `mockApi.ts`.

## 7. Backend findings

| Finding | Evidence | Classification |
|---|---|---|
| Backend uses raw `node:http`, no framework | `server/app.js` imports `createServer as createHttpServer` | confirmed |
| Route dispatch is a long if-chain | `server/app.js` `route(req,res)` | confirmed |
| Request body cap is 15 MB | `server/app.js` `MAX_BODY_BYTES` and `PayloadTooLarge` | confirmed |
| CORS defaults to `*` | `sendJson()` uses `process.env.CORS_ORIGIN || "*"` | confirmed |
| Error envelope is ad hoc `{ error: { code, message, details? } }` | `badRequest`, `notFound`, route-specific errors, catch wrapper | confirmed |
| Staff auth is optional shared bearer token | `requireStaff()` in `server/app.js` | confirmed |
| `STAFF_TOKEN` absent means staff/admin routes are open | `requireStaff()` returns true when token missing | confirmed |
| Booking creation validates only name, phone, device/brand+model, issueIds, serviceMethod | `validateBookingPayload()` | confirmed |
| Backend accepts ad-hoc devices | `syntheticDevice()` and booking/estimate routes | confirmed |
| Backend service-area validation does not block booking creation | `POST /api/bookings` comment and code | confirmed |
| Backend trusts client estimate when present | `POST /api/bookings` `payload.estimate ? ... : calculateEstimate(...)` | confirmed |
| Status changes can jump to any allowed status | `/api/technician/bookings/:ref/status` validates membership only | confirmed |
| Assignments and status changes append `statusHistory` | `bookingStore.js` `assignBooking`, `updateBookingStatus` | confirmed |
| Chat messages are stored inside each booking record | `bookingStore.js` `addBookingMessage` | confirmed |
| Public booking response includes messages and assigned technician | `publicBooking()` returns `assignedTechnician` and `messages` | missing_from_okf |
| Customer and intake are excluded from public response | `technicianBooking()` adds `customer`, `intake` on top of `publicBooking()` | confirmed |
| Voice audio can call Gemini; transcript can call Gemini/OpenAI or local fallback | `voiceService.js` | confirmed |
| Admin overview sums `estimate.maxPrice` and picks the first booking estimate currency | `server/app.js` `/api/admin/overview` | confirmed |

## 8. API inventory

| Method | Path | Access | Auth | Request | Response | Side effect | Implementation | Agent suitability | Notes |
|---|---|---|---|---|---|---|---|---|---|
| OPTIONS | any path | public | none | none | 204 JSON `{}` | none | `server/app.js` `OPTIONS` branch | safe plumbing | CORS preflight response body is JSON |
| GET | `/api/health` | public | none | none | `{ ok, service, voiceProvider, time }` | none | `server/app.js`, `voiceService.activeVoiceProvider()` | customer agent can use indirectly for health | Liveness only, not readiness |
| GET | `/api/devices` | public | none | query filters | `{ metadata,total,limit,offset,items }` | reads admin settings custom devices | `catalogService.listDevices()` | suitable customer read tool after contract hardening | No auth/rate limit |
| GET | `/api/devices/:deviceId` | public | none | path id | `{ item }` or `device_not_found` | reads catalog/settings | `catalogService.getDeviceById()` | suitable customer read tool | Prefix match means any `/api/devices/*` path is treated as device id |
| GET | `/api/repair-issues` | public | none | none | `{ items }` | reads admin settings pricing issues | `adminSettingsStore.getConfiguredRepairIssues()` | suitable customer read tool | Admin overrides affect result |
| POST | `/api/estimates` | public | none | `deviceId` or brand/model, `issueIds`, `serviceMethod` | `{ device, estimate }` or bad request | reads pricing overrides | `resolveDevice`, `syntheticDevice`, `estimateService.calculateEstimate()` | suitable customer read tool after validation/rate limits | TRY estimator; accepts ad-hoc devices |
| POST | `/api/service-areas/validate` | public | none | postcode/query or lat/lng, serviceMethod | validation object | reads coverage settings | `serviceAreaService.validateServiceArea()` | suitable customer read tool | No rate limit; no auth |
| POST | `/api/voice/summarize` | public | none | transcript or base64 audio, mimeType, language | 200 summarized or 202 needs transcript | may call Gemini/OpenAI; reads AI keys/settings | `voiceService.summarizeVoiceInput()` | risky until media/security policy exists | 15 MB body cap; no auth/rate limit |
| POST | `/api/bookings` | public | none | customer, deviceId or brand/model, issueIds, serviceMethod, optional postcode/appointment/description/voiceSummary/photoIds/estimate | 201 `{ booking,nextActions }` or bad request | writes bookings JSON | `server/app.js`, `bookingStore.createBooking()` | future customer write tool only after idempotency/auth/contracts | Trusts client estimate; no idempotency |
| GET | `/api/bookings/:idOrReference/status` | public | none | path ref/id | public booking or `booking_not_found` | reads bookings JSON | `getBooking`, `publicBooking()` | suitable read tool with rate limits/verification policy | Exposes messages and assignedTechnician |
| POST | `/api/bookings/:idOrReference/messages` | public | none | `{ body, author? }` | 201 public booking | writes booking messages | `addBookingMessage(role:"customer")` | not suitable until customer ownership/provenance designed | Any reference holder can add a customer message |
| GET | `/api/admin/settings` | staff | optional shared token | none | masked settings | reads admin settings JSON/env | `publicAdminSettings()` | never expose to customer agent | Open if `STAFF_TOKEN` absent |
| PATCH | `/api/admin/settings/ai` | staff | optional shared token | provider/model/key/clear fields | masked settings | writes plaintext keys/settings JSON | `updateAiSettings()` | never expose | Secret persistence risk |
| PATCH | `/api/admin/settings/coverage` | staff | optional shared token | full areas array | masked settings | writes settings JSON | `updateCoverage()` | never expose | Full-section replacement |
| PATCH | `/api/admin/settings/pricing` | staff | optional shared token | repairIssues/customDevices/devicePricing arrays | masked settings | writes settings JSON | `updatePricing()` | never expose | Full-section replacement |
| GET | `/api/admin/overview` | staff | optional shared token | none | metrics, breakdown, recent staff bookings | reads bookings JSON | `listBookings`, `technicianBooking()` | never expose | Includes PII in `recent` |
| GET | `/api/technician/bookings` | staff | optional shared token | status/hubCode/date filters | `{ total, items }` staff bookings | reads bookings JSON | `listBookings`, `technicianBooking()` | never expose | Includes customer/intake |
| GET | `/api/technician/bookings/:idOrReference` | staff | optional shared token | path ref/id | `{ booking }` | reads bookings JSON | `getBooking`, `technicianBooking()` | never expose | Must remain staff-only |
| PATCH | `/api/technician/bookings/:idOrReference/assign` | staff | optional shared token | `{ technician, actor?, note? }` | `{ booking }` | writes assignedTechnician and history | `assignBooking()` | never expose | No role/audit attribution beyond payload actor |
| PATCH | `/api/technician/bookings/:idOrReference/status` | staff | optional shared token | `{ status, note?, actor? }` | `{ booking }` | writes status/history | `updateBookingStatus()` | never expose | Rejects unknown status only |
| POST | `/api/technician/bookings/:idOrReference/messages` | staff | optional shared token | `{ body, author?, role? }` | `{ booking }` | writes staff/admin message | `addBookingMessage()` | never expose | Role coerced to admin or technician |

Discrepancy with `okf/interfaces/apis/rest-api.md`: endpoint list is accurate, but the OKF summary does not explicitly state that public status responses include chat `messages` and `assignedTechnician`, nor that service-area validation has a frontend local fallback when the backend is unreachable.

## 9. Persistence inventory

| Data | Active runtime source | Read path | Write path | Concurrency protection | Secret/PII risk | Notes |
|---|---|---|---|---|---|---|
| Bookings | `server/storage/bookings.json` | `bookingStore.readBookings()` via store functions | `createBooking`, `updateBookingStatus`, `assignBooking`, `addBookingMessage` rewrite whole file | None; last write wins | High PII: name, phone, email, messages, descriptions | Active runtime persistence |
| Chat messages | Embedded `messages[]` in bookings JSON | `publicBooking`, `technicianBooking` | `addBookingMessage` | None | Public endpoint returns all messages for reference | Active runtime persistence |
| Activity/status history | Embedded `statusHistory[]` in bookings JSON | booking responses | `createBooking`, `updateBookingStatus`, `assignBooking` | None | Actor string is free text | Active runtime persistence |
| Admin settings | `server/storage/admin-settings.json` | `readAdminSettings`, `publicAdminSettings` | `writeAdminSettings`, update functions | None; sync whole-file write | Plaintext provider keys | Active runtime persistence |
| Coverage settings | `admin-settings.json` `coverage.areas` | `serviceAreaService` via `getConfiguredServiceAreas` | `PATCH /api/admin/settings/coverage` | None | Operational sensitivity | Active runtime persistence |
| Repair-issue pricing | `admin-settings.json` with fallback `server/data/repairIssues.js` | `getConfiguredRepairIssues`, `estimateService` | `PATCH /api/admin/settings/pricing` | None | Business-sensitive pricing | Active runtime persistence |
| Custom devices | `admin-settings.json` `pricing.customDevices` | `catalogService`, `estimateService` | `PATCH /api/admin/settings/pricing` | None | Low/medium | Active runtime persistence |
| Device seed catalog | `server/data/catalog.js` | `catalogService` | source edit only | N/A | Low | Active static source |
| AI provider env keys | `server/.env`, environment | `getAiRuntimeSettings`, `publicAdminSettings` previews | outside app except `.env` | N/A | Secret | Active runtime config; not read by audit |
| SQL schema | `server/db/schema.sql` | none at runtime | none at runtime | N/A | N/A | Future/intended design, not active |
| Frontend mock bookings | `src/api/mockApi.ts` `repairStore` Map | `getRepairByReference`, mock dashboard helpers | `seedRepair`, fallback `submitBooking` | Browser memory only | Demo PII in source | Prototype/mock persistence |

Writes are not atomic beyond OS-level file replacement semantics of `writeFile`, and there are no locks or compare-and-swap checks.

## 10. Booking schema comparison

| Representation | Required/generated fields | Optional/extra fields | Notes |
|---|---|---|---|
| Frontend draft `BookingData` | Defaults: `deviceType`, `brand`, `model`, `issueIds`, `serviceMethod`; validation requires `customerName`, `customerPhone` at submit | `customModel`, `customDescription`, `hasVoiceNote`, `postcode*`, `appointment*`, `photos`, `customerEmail` | Never sent as-is; transformed by `mockApi.submitBooking()` |
| Backend request `POST /api/bookings` | Requires `customer.name`, `customer.phone`, `deviceId` or `brand+model`, non-empty `issueIds`, `serviceMethod` | `customer.email`, `category`, `postcode`, `appointment`, `description`, `voiceSummary`, `photoIds`, `estimate`, `issueNames` | Backend does not require email, postcode, appointment, consent, or address |
| Stored booking record | Generated `id`, `reference`, `status=submitted`, `statusHistory`, `messages`, `createdAt`, `updatedAt` plus request-derived payload | `assignedTechnician` added later | Flat denormalized JSON object |
| Public response | `id`, `reference`, `status`, `statusHistory`, `device`, `issues`, `serviceMethod`, `serviceArea`, `appointment`, `estimate`, `assignedTechnician`, `messages`, timestamps | No `customer`, no `intake` | Public endpoint can expose chat history and assigned technician |
| Staff response | Public fields plus `customer`, `intake` | same | Used by admin/technician dashboards |
| Mock record | `reference`, `customerName`, string `device`, string `issues`, `serviceMethod`, 7-status `status`, USD `estimate`, timestamps, `technician`, `timeline` | none | Browser-memory only, `REP-26-*` references |
| SQL schema | Normalized `customers`, `bookings`, `booking_issues`, `repair_status_events`, etc. | no chat/message tables; no assigned technician in shown schema | Not active at runtime |

Fields accepted from the frontend without backend recalculation: `estimate.currency`, `estimate.minPrice`, `estimate.maxPrice`, `estimate.timeEstimate`, `estimate.partsAvailability`, `voiceSummary`, `photoIds`, `description`, `customer.email`, and appointment fields. Device and issue identities may drift because frontend ids are mapped before submission and ad-hoc devices can be synthetic.

## 11. Booking status comparison

| Location | Statuses | Initial | Transition enforcement | Notes |
|---|---|---|---|---|
| Backend `server/app.js` `allowedStatuses` | `submitted`, `confirmed`, `assigned`, `collected`, `diagnosing`, `awaiting_parts`, `repairing`, `quality_check`, `ready`, `out_for_delivery`, `completed`, `cancelled` | `submitted` in `bookingStore.createBooking()` | Membership only; jumps and backward moves allowed | Invalid statuses rejected with bad request |
| Frontend backend mirror `src/api/client.ts` | Same 12 in `BOOKING_STATUS_META`; `WORKFLOW_ORDER` omits `cancelled` side branch | N/A | Presentation only | Customer timeline can render all forward statuses; `cancelled` shown as status badge/branch |
| Dashboard `StatusControl` | `WORKFLOW_ORDER` plus `cancelled` | N/A | UI allows previous/next/jump/cancel | Does not restrict completed from being changed if backend accepts |
| Legacy mock `src/types/booking.ts` / `mockApi.ts` | `received`, `diagnosing`, `awaiting_parts`, `in_repair`, `quality_check`, `ready`, `completed` | `received` | Local demo only | Differs from backend: no `submitted`, `confirmed`, `assigned`, `collected`, `repairing`, `out_for_delivery`, `cancelled`; uses `in_repair` instead of `repairing` |
| SQL schema | `status TEXT NOT NULL DEFAULT 'submitted'` with no CHECK | `submitted` | Not active | Does not encode allowed set |

Status changes and technician assignments create `statusHistory` events. Chat messages do not create `statusHistory` events.

## 12. Catalog, issues, pricing, and currency

Frontend path:

```mermaid
flowchart LR
  Wizard["Booking wizard"] --> Models["mockApi DEVICE_MODELS"]
  Wizard --> Issues["mockApi REPAIR_ISSUES USD basePrice"]
  Issues --> Estimate["BookingContext USD estimate"]
  Estimate --> Submit["POST /api/bookings estimate persisted as-is"]
```

Backend path:

```mermaid
flowchart LR
  API["GET /api/devices and POST /api/estimates"] --> Catalog["server/data/catalog.js + admin customDevices"]
  API --> Issues["server/data/repairIssues.js + admin repairIssues"]
  Issues --> Estimator["estimateService TRY estimate + devicePricing overrides"]
  Estimator --> Response["TRY estimate"]
```

Key facts:

- Frontend devices are defined in `src/api/mockApi.ts` and include smartphone/tablet/smartwatch models.
- Backend devices are defined in `server/data/catalog.js` plus persisted custom devices; seed category is smartphone-focused.
- Frontend issue ids mostly match backend, except frontend `other` maps to backend `diagnostics`.
- Frontend customer estimate is USD; backend estimate endpoint is TRY.
- `POST /api/bookings` trusts the frontend-provided estimate if present, preserving customer display at the cost of drift.
- Admin pricing affects backend estimates and catalog custom devices, but does not directly affect the booking wizard's frontend estimate until the wizard is migrated to backend estimator APIs.
- Unsupported models can be accepted through `syntheticDevice()` for booking and estimate requests.
- The backend can become authoritative without a total redesign, but Phase 1 must migrate the wizard to backend catalog/estimate APIs and remove production reliance on local fallback.

## 13. Critical workflow traces

### 13.1 Website booking creation

- Entry point: `Step3ReviewSubmit` or the `brand === 'Other'` Step 2 branch in `App.tsx`.
- Frontend state: `BookingContext.bookingData`, `estimate`.
- API request: `mockApi.submitBooking()` builds `POST /api/bookings` payload.
- Backend route: `server/app.js` `/api/bookings`.
- Service: `resolveDevice`/`syntheticDevice`, `validateServiceArea`, `calculateEstimate` only when no client estimate, `createBooking`.
- Persistence: append to `server/storage/bookings.json`.
- Response: 201 public booking, next actions; frontend stores `confirmation.reference`.
- Failure behavior: fetch failure silently falls back to browser-memory mock booking.
- Security boundary: public write, no auth, no idempotency.
- Known mismatch: website can show `REP-26-*` mock reference that backend cannot track.

### 13.2 Estimate calculation

- Entry point: wizard render/update in `BookingContext`.
- Frontend state: selected brand/model/device type/issues/service method.
- API request: none in wizard; backend estimate endpoint exists separately.
- Backend route: `POST /api/estimates` only when directly called.
- Service: frontend USD useMemo or backend TRY `estimateService`.
- Persistence: admin pricing read from settings; no booking write unless estimate sent in booking payload.
- Failure behavior: frontend estimate always local; backend estimate can return warnings for unknown/no issues.
- Security boundary: public backend read.
- Known mismatch: admin pricing does not control storefront estimate today.

### 13.3 Service-area validation

- Entry point: Step 2 postcode/query or browser location.
- Frontend state: postcode and service-area result fields in `BookingData`.
- API request: `POST /api/service-areas/validate`.
- Backend route/service: `server/app.js`, `serviceAreaService.validateServiceArea`.
- Persistence: reads coverage settings.
- Response: service availability, province, hub, reason.
- Failure behavior: `checkPostcode()` has a local heuristic fallback; `checkLocation()` returns unavailable on backend failure.
- Security boundary: public read.
- Known mismatch: booking creation recomputes but does not block out-of-area bookings.

### 13.4 Voice intake

- Entry point: `Step1DeviceIssue.tsx` record/typed AI submit.
- Frontend state: audio/transcript, language, selected issue ids and description.
- API request: `POST /api/voice/summarize`.
- Backend route/service: `voiceService.summarizeVoiceInput`.
- Persistence: reads AI settings; no booking write.
- Response: summary, transcript, detected issue ids, confidence, warnings.
- Failure behavior: no key/audio returns 202 needs_transcript; transcript can use local deterministic fallback.
- Security boundary: public endpoint, 15 MB body cap, may call external providers if configured.
- Known mismatch: no media scanning, rate limits, auth, or durable audio storage policy.

### 13.5 Public repair tracking

- Entry point: `RepairTrackingPage` form.
- Frontend state: query/reference and loaded `BackendBooking`.
- API request: `GET /api/bookings/:reference/status`.
- Backend route/service: `getBooking`, `publicBooking`.
- Persistence: reads bookings JSON.
- Response: public booking including status history, messages, estimate, assigned technician.
- Failure behavior: frontend shows not-found state.
- Security boundary: public lookup by reference/id only.
- Known mismatch: no rate limit/enumeration control; public response includes chat messages.

### 13.6 Customer Repair Chat message

- Entry point: `RepairChat` in customer mode.
- Frontend state: draft message, loaded public booking.
- API request: `POST /api/bookings/:reference/messages`.
- Backend route/service: `addBookingMessage` with `role: customer`.
- Persistence: rewrites bookings JSON with appended message.
- Response: public booking with updated messages.
- Failure behavior: inline error in chat UI.
- Security boundary: public write by reference only.
- Known mismatch: no customer ownership verification or message provenance beyond user-provided author/default.

### 13.7 Staff status change

- Entry point: `StatusControl` in admin/technician panels.
- Frontend state: selected status and optional note.
- API request: `PATCH /api/technician/bookings/:reference/status`.
- Backend route/service: `requireStaff`, status membership check, `updateBookingStatus`.
- Persistence: rewrites bookings JSON and appends `statusHistory`.
- Response: staff booking.
- Failure behavior: dashboard error state.
- Security boundary: optional shared bearer token.
- Known mismatch: no role-level authorization; jumps/backward moves allowed by design.

### 13.8 Technician assignment

- Entry point: admin `ManagePanel`.
- Frontend state: technician text input.
- API request: `PATCH /api/technician/bookings/:reference/assign`.
- Backend route/service: `assignBooking`.
- Persistence: assigned technician field and status-history entry.
- Response: staff booking.
- Failure behavior: dashboard error state.
- Security boundary: optional shared bearer token.
- Known mismatch: free-text technician identity, no staff user model.

### 13.9 Admin pricing/settings update

- Entry point: `AdminControlPanel`.
- Frontend state: AI provider/models/keys, coverage areas, repair issues, custom devices, device pricing.
- API requests: `PATCH /api/admin/settings/ai|coverage|pricing`.
- Backend route/service: `updateAiSettings`, `updateCoverage`, `updatePricing`.
- Persistence: rewrites `server/storage/admin-settings.json`.
- Response: masked public admin settings.
- Failure behavior: control panel error state.
- Security boundary: optional shared bearer token.
- Known mismatch: secret keys are plaintext at rest; full-section PATCHes can drop omitted data.

### 13.10 Backend-unavailable mock booking path

- Entry point: booking submission.
- Frontend state: same `BookingData` and USD estimate.
- API request: attempted `POST /api/bookings`; if fetch throws, no backend persistence.
- Backend route/service: none after failure.
- Persistence: browser-memory `repairStore` Map.
- Response: `REP-26-*` confirmation.
- Failure behavior: customer sees success despite no backend record.
- Security boundary: browser-only.
- Known mismatch: production would display an untrackable reference if backend is down.

## 14. Authentication and authorization baseline

Current auth is one optional shared `STAFF_TOKEN`.

- If `STAFF_TOKEN` is unset, every `/api/admin/*` and `/api/technician/*` route is open.
- If set, the server requires exact `Authorization: Bearer <STAFF_TOKEN>`.
- There are no individual users, roles, sessions, refresh/revocation, MFA, CSRF controls, service identities, or audit attribution beyond free-text `actor`.
- The frontend stores a staff token in localStorage when set by UI code.
- Public booking tracking and public repair-chat writes require only a booking id/reference.

## 15. Security and privacy risk register

| ID | Risk | Evidence | Impact | Likelihood | Current control | Required future phase |
|---|---|---|---|---|---|---|
| BASE-SEC-001 | Staff/admin routes open by default | `requireStaff()` returns true when `STAFF_TOKEN` absent | Critical | High | Optional shared token | Phase 3 staff auth/service identity |
| BASE-SEC-002 | Plaintext AI provider keys on disk | `adminSettingsStore.js` stores keys in JSON | Critical | Medium | Response masking only | Phase 3 secret management |
| BASE-SEC-003 | Wildcard CORS default | `sendJson()` `CORS_ORIGIN || "*"` | High | High | Env override | Phase 3 CORS config validation |
| BASE-SEC-004 | No rate limits on public tracking/chat/voice | No limiter in `server/app.js` | High | Medium | Reference entropy only | Phase 3 rate limits |
| BASE-SEC-005 | Tracking-code enumeration risk | Public `GET /api/bookings/:ref/status` | High | Medium | Not-found response | Phase 3 tracking policy/rate limit |
| BASE-SEC-006 | Public chat write by reference only | `POST /api/bookings/:ref/messages` no auth | High | Medium | Requires reference knowledge | Phase 1/3 customer verification |
| BASE-DATA-001 | Concurrent JSON writes can overwrite data | Whole-file read/write in stores, no locks | High | Medium | None | Phase 2 database/transactions |
| BASE-DATA-002 | Server tests can delete real booking data | `server/tests/api.test.js` before/after `rm bookings.json` | Critical | High if run wrong | Documentation warning | Phase 2/3 isolated test storage |
| BASE-API-001 | Booking create not idempotent | No idempotency key or duplicate check | High | Medium | UUID/reference only | Phase 1 idempotent booking API |
| BASE-API-002 | Client estimate is trusted | `POST /api/bookings` persists `payload.estimate` | High | High | Preserves displayed value | Phase 1 pricing unification |
| BASE-PRIV-001 | Public response includes messages | `publicBooking()` includes `messages` | Medium | High | Reference required | Phase 1 public schema decision |
| BASE-PRIV-002 | PII returned on staff endpoints without real auth if token absent | `technicianBooking()` includes customer/intake | Critical | High in misconfigured env | Optional token | Phase 3 auth/config fail-closed |
| BASE-MEDIA-001 | Voice/audio endpoint accepts large base64 payloads | 15 MB cap, no auth/rate/media scan | High | Medium | Size cap only | Phase 3/4 media policy |
| BASE-OPS-001 | No production startup config validation | `server/index.js` falls back to defaults | High | High | `.env.example` docs | Phase 3 production config |

## 16. Testing baseline

| Command/check | Executed | Result | File/data changes |
|---|---:|---|---|
| `git rev-parse --show-toplevel`, `git status --short` | yes | Repository root confirmed as AtaProject; clean at audit start | none |
| Mandatory file reads | yes | `AGENTS.md`, `okf/index.md`, `IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md`, required OKF docs read | none |
| Source inspection with `sed`, `rg`, `find`, `git ls-files` | yes | Frontend/backend/API/persistence/test/deployment baseline established | none |
| `node -v && npm -v` | yes | Node v22.13.0, npm 10.9.2 | none |
| `npm run test:server` | no | Skipped: `server/tests/api.test.js` deletes `server/storage/bookings.json` before and after run | none |
| `npm run build` | no | Skipped: not necessary for a read-only audit and writes `dist/` build artifacts | none |
| `node scripts/validate-okf.mjs` | yes | Passed: 31 OKF files plus `AGENTS.md` links valid | none |

Automated coverage:

- Backend only: `server/tests/api.test.js`.
- Covered paths: device search, service-area validation, booking create/status update/status lookup, transcript voice summarization fallback.
- Not covered: frontend unit/component/e2e, admin settings writes, chat endpoints, staff auth when token set/absent, public schema privacy, concurrency, contract tests, deployment smoke tests.

## 17. Deployment and operations baseline

| Capability | Status |
|---|---|
| Production build command | Present: `npm run build` |
| Local dev commands | Present: `npm run dev`, `npm run server`, `npm run dev:server`, `npm run preview` |
| Dockerfile / Docker Compose | Not found |
| Reverse proxy / HTTPS/TLS config | Not found |
| Health endpoint | Present: `GET /api/health` liveness-style only |
| Readiness endpoint | Not implemented |
| CI workflows | Not found; `.github/prompts/**` are AI prompt packs, not CI |
| Deployment workflows | Not found |
| Environment validation | Not implemented; defaults allow local/dev startup |
| Production database migrations | Not implemented; `server/db/schema.sql` is not active migration tooling |
| Backup/restore instructions | Not found |
| Structured logging/monitoring | Not implemented |
| Rollback procedures | Not found |

## 18. OKF drift register

| ID | OKF document | Existing claim | Code evidence | Classification | Action taken |
|---|---|---|---|---|---|
| DRIFT-001 | `okf/project/overview.md`, `system-overview.md`, `booking-flow.md` | Frontend/backend split, local wizard estimate, backend fallback mock | `src/api/mockApi.ts`, `BookingContext.tsx`, `server/app.js` | confirmed | No correction needed |
| DRIFT-002 | `okf/interfaces/apis/rest-api.md` | Endpoint index lists 20 implemented endpoints | `server/app.js` route branches | confirmed | No correction needed |
| DRIFT-003 | `okf/architecture/data-flows/booking-lifecycle.md` | 12 backend statuses, 7 legacy mock statuses | `server/app.js`, `src/api/client.ts`, `src/types/booking.ts` | confirmed | No correction needed |
| DRIFT-004 | `okf/architecture/components/booking-store.md` | JSON persistence, no locking, destructive server tests | `bookingStore.js`, `server/tests/api.test.js` | confirmed | No correction needed |
| DRIFT-005 | `okf/project/open-questions.md` | Known gaps list does not include public chat/tracking verification and frontend service-area local fallback as explicit P0 decisions | `publicBooking()`, public message route, `mockApi.checkPostcode()` | missing_from_okf | Added P0-T01 open decisions |
| DRIFT-006 | `okf/architecture/components/booking-flow.md` | Step 2 `brand === 'Other'` submits directly | `App.tsx`, `BookingContext.triggerSubmit()` | partially_confirmed | Registered as human decision in audit/open questions |
| DRIFT-007 | `okf/project/open-questions.md` | No deployment or CI configuration found | `find`/`rg` over repo; `.github/prompts/**` only | confirmed | No correction needed |

## 19. Open decisions

- Decide whether customer-facing production can ever create a mock browser-only booking reference.
- Decide the authoritative catalog, repair-issue taxonomy, estimate currency, and pricing override model.
- Decide whether public tracking should continue to expose `messages` and `assignedTechnician`.
- Decide customer authorization/provenance requirements before public repair-chat writes.
- Decide production staff authentication and service authentication model.
- Decide whether admin UI may store raw provider keys, and if so under what encryption/secret-management policy.
- Decide whether the `brand === 'Other'` direct-submit UX should collect customer details before submission or become an explicit lightweight request path.
- Decide whether frontend exchange-rate fetching from a public third-party endpoint is acceptable in production.
- Decide deployment target, runtime Node version, backup/restore, CI/CD, and rollback policy.

## 20. Phase 1 readiness assessment

Readiness: `ready_with_known_constraints`.

Rationale: the current code and OKF now provide enough evidence to start Phase 1 contract stabilization, but Phase 1 must not assume the current customer-facing catalog, estimate, public schema, auth, or fallback behavior is production-safe. The smallest safe next work is decision documentation, followed by catalog/pricing/API contract stabilization.

## 21. Recommended next task

`P0-T02 -- Create architecture ADRs`

Do not begin P0-T02 as part of this audit.
