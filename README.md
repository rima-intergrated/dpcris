# Digital Postal and Courier Regulatory Information System (DPCRIS)

Production-grade prototype for the **Malawi Communications Regulatory Authority (MACRA)** to register, track, and regulate postal/courier parcels across Malawi.

This workspace contains the complete DPCRIS system, built in phased increments.

## Tech stack

- **Monorepo:** npm workspaces (`/server`, `/web-dashboard`, `/mobile-field-agent`, `/mobile-consumer`, `/docs`)
- **Backend (Layer 2 & 3):** Node.js (ESM), Express, MongoDB (Mongoose), Redis (rate-limiting/queues), JWT auth, Zod/express-validator, Swagger/OpenAPI
- **Web Dashboard (Layer 5):** React + Vite + Tailwind CSS + Recharts + Lucide
- **Field Agent (Layer 1):** React Native (Expo), SQLite offline outbox for offline-first capture, Expo Camera for QR/barcode. **Consumer (Layer 4):** installable PWA inside `web-dashboard/` (`/consumer/*`) + USSD/WhatsApp channel adapters; the Expo consumer app is retained as a legacy fallback (see Phase 6)
- **AI & Messaging:** Mock dispatchers / LLM wrapper with deterministic guardrails (Phase 4)

> Note: The data model is implemented as Mongoose models under `server/src/models/` (Express + Mongoose + MongoDB backend, React/Vite frontend).

## Branding

MACRA palette and font are applied across the entire system (web dashboard, both mobile apps, API docs):

- **Red shades:** primary `#FE0002`, dark `#C40002` (text/hovers/errors — better contrast than pure primary for small text), hover/danger `#D80000` (brightened from `#8F0002` so buttons are not deep maroon), plus red tints at reduced opacity. **Grays:** a neutral scale from ink `#212121` (headings, replaces pure black — softer on the eyes) through `#424242`/`#757575` secondary text to `#E3E3E3` borders and `#F8F8F8` app background. **White:** `#FFFFFF` cards/surfaces. Status colours are the exception: semantic tints (emerald success, amber warning, sky info, red danger, gray neutral) are used only for status badges/dots/charts so parcel, SLA, licence, complaint, and severity state reads at a glance; all other chrome stays MACRA red/charcoal/grays.
- **Font:** Inter everywhere (web: Google Fonts in `web-dashboard/index.html` + Tailwind `font-sans`; mobile: `@expo-google-fonts/inter` loaded in each `App.js`, see `FONTS` in each app's `src/components/ui.js`; API docs: Inter via `customCss` in `server/src/app.js`).
- **Source of truth:** `web-dashboard/tailwind.config.js` (`macra.red/redDark/ink` + neutral `gray` 50–900) and `COLORS` in `mobile-field-agent/src/components/ui.js` / `mobile-consumer/src/components/ui.js`.

## Phase 1 (this delivery): scaffolding & data model

- Monorepo folder structure
- `docker-compose.yml` for **MongoDB + Redis**
- Mongoose schemas/models covering all core entities:
  - Operators (tenants), Users (RBAC), API clients
  - Parcels (minimum parcel data set) + immutable `ParcelEvent` log
  - Tariffs (effective-dated, MWK) and Service Standard (SLA) rules
  - Complaints, evidence, messages
  - Notifications, AuditLog (immutable), GuardrailAction (explainable)
  - LicenseSyncRecord, IdempotencyKey, Counter
- Realistic Malawian seed data (Lilongwe, Blantyre, Mzuzu, Zomba routes; MPS/Skynet/Speed operators; sample parcels, tariffs, SLA rules, complaint)
- OpenAPI bootstrap (`server/src/docs/openapi.yaml`) served at `/api/docs`

## Quick start

```bash
cp .env.example .env
npm install
npm run db:up
npm run seed -- --reset
npm run dev          # API (:4000) + web dashboard (:5173) together; or dev:server / dev:web individually
```

API: `http://localhost:4000/api/health`  
Docs: `http://localhost:4000/api/docs`

### Demo accounts (seed)
| Role | Email | Password |
|---|---|---|
| MACRA Admin | `admin@macra.mw` | `Password123!` |
| MACRA Officer | `officer@macra.mw` | `Password123!` |
| MPS Admin | `admin@mps.mw` | `Password123!` |
| MPS Field Agent | `agent@mps.mw` | `Password123!` |
| Skynet Admin | `admin@skynet.mw` | `Password123!` |
| Consumer | `consumer@example.mw` | `Password123!` |

## Core design principles
- **Multi-tenant isolation:** operators see only their own data; MACRA has global oversight. Enforced in middleware (`enforceTenantScope` / `tenantFilter`) and query scoping.
- **Data Protection Act, 2024 (Malawi):** data minimization, explicit consent fields, PII retention/anonymization hooks, identity verification before PII disclosure, immutable audit logging.
- **Offline-first capture:** field agent app will store events locally (SQLite/WatermelonDB) and sync with idempotency keys (model + indexes in place).
- **Explainable automation:** every AI/guardrail action is recorded with human-readable reasoning and supports human override.

## Phase 2 (Layer 2 & 3): backend core & API bridge
All routes are versioned under `/api/v1` (OpenAPI at `/api/docs`, 32 paths).

- **Auth/RBAC** (`routes/auth.routes.js`, `services/auth.service.js`): bcrypt login, JWT access+refresh,
  consumer self-register, simulated MFA step-up for `MACRA_ADMIN`/`MACRA_OFFICER`
  (`POST /auth/login` → `POST /auth/mfa/verify`; in non-production the code is returned as `devCode`).
  Roles: `MACRA_ADMIN`, `MACRA_OFFICER`, `OPERATOR_ADMIN`, `FIELD_AGENT`, `CONSUMER`,
  bundled into permissions (`ROLE_PERMISSIONS`, enforced via `requirePermission`)
  and bound to one login audience (`web`/`field`/`consumer`).
  User management at `GET/POST/PATCH /users` (+ suspend/reactivate, resend-invite,
  reset-password-link) with tenant rules:
  operator admins manage only their own field agents; officers never MACRA accounts.
  No admin-set passwords: accounts start `PENDING` and activate via single-use
  invite links (72h); password resets use single-use links (60m, session-revoking)
  via `/auth/forgot-password`, `/auth/accept-invite`, `/auth/reset-password`.
- **Multi-tenant isolation** (`middleware/authorize.js`): `enforceTenantScope` forces operator
  principals to their own `operatorId`; MACRA is global (optional `?operatorId=` narrowing).
  Cross-tenant parcel reads return **404** (existence hidden); writes return **403**.
- **Compliance & tariff engine** (`services/compliance.service.js`): license must be `VALID`
  and unexpired at capture (403 `LICENSE_INVALID` + guardrail otherwise; snapshot stored on the parcel).
  Effective-dated MWK tariffs resolve operator-specific → national, exact-zone → wildcard;
  percentage levy (`regulatoryFeePct`) takes precedence. Declared-price mismatches are corrected
  and reported (`tariff.validation`, `warnings`).
- **Service Standards SLA engine** (`services/sla.service.js`): no-code rules
  (`/service-standards`) set `maxTransitHours` + ATM-risk threshold; parcels get
  `expectedDeliveryAt`/`slaStatus` (`ON_TIME`/`AT_RISK`/`DELAYED`) on create, on every event,
  lazily on read, and via `POST /service-standards/evaluate-overdue` (batch + guardrails).
- **Parcels** (`/parcels`): create/list/get, immutable event log (`POST /parcels/:trackingId/events`,
  forward-only transitions, terminal-state guard), `POST /parcels/sync` offline batch with
  per-item idempotent results, `POST /parcels/:trackingId/reevaluate-sla`.
  Mock notifications fire on `ARRIVED`/`COLLECTED` only with explicit consent.
- **Ingestion bridge** (`/ingest`, `x-api-key` or JWT): `POST /ingest/parcels`,
  `POST /ingest/parcels/:trackingId/events`, `POST /ingest/events/batch` (≤500, per-item results),
  `POST /ingest/parcels/bulk-csv` (multipart `file`, JSON `{csv}`, or raw `text/csv`;
  strict Zod row validation, per-row error report, `?atomic=true`, max 1000 rows).
  API keys are created per-operator (`POST /operators/:id/api-clients`, shown once, SHA-256 stored).
- **Licensing sync mock** (`services/licensing.service.js`): `POST /operators/license-sync`
  (mock-registry pull or push payload; matched by `licenseNumber`, never duplicates tenants),
  `GET /operators/:id/license-sync-history`, 30-minute scheduled sync on server start.
- **Audit**: every login/MFA/user/operator/license/parcel/tariff/SLA/import/API-key action is
  written to the immutable `AuditLog` (`GET /audit-logs`, tenant-scoped).
- **Tests**: `npm test` in `server/` (node:test, 25 unit tests: SLA, compliance/tariff scoring,
  transitions + tenant filter, CSV parsing/validation).

Seed addition: Skynet demo ingest key `dpcris_demo_skynet_key_0123456789abcdef0123456789abcdef`
(printed by `npm run seed`).

## Phase 3 (Layer 5): MACRA Command Centre dashboard
`web-dashboard/` — React/Vite/Tailwind/Recharts app (see `web-dashboard/README.md`):
live KPI overview (volume, SLA compliance, MWK revenue assurance, licence mix; 15s polling),
operator compliance register, parcel register with immutable lifecycle timelines,
explainable AI guardrail queue with **Human Override** (reason required), complaint queue with
evidence viewer/uploads and audited JSON evidence-pack export, tariff & service-standard admin,
and the immutable audit-log browser. User administration lives here too:
"Users & Access" for MACRA (global) and a tenant-locked "My Team" view for
operator admins (field agents only) — permission-based RBAC
(`ROLE_PERMISSIONS`) with audience-bound tokens (`web`/`field`/`consumer`),
plus printable parcel labels (signed QR + Code 128 barcode). API support added this phase:
`GET /api/v1/dashboard/summary`, `GET/POST /api/v1/guardrails/actions(+override/resolve)`,
and full complaint endpoints (`/complaints`, messages, evidence upload/download, evidence-pack).
Seed data now includes multiple complaints with evidence files, messages and sample guardrails
(including one already-overridden action).

Run: `npm run dev:web` → http://localhost:5173 (login `officer@macra.mw` / `Password123!`, MFA pre-filled in dev).

## Phase 4 (Layers 1 & 4): mobile apps, verified tracking & chatbot
- **Field Agent app** (`mobile-field-agent/`, Expo SDK 51): operator-bound login (secure storage),
  minimum-parcel-data capture form with explicit consent, final tracking IDs issued offline from
  server-reserved sequence blocks (printed once as QR + Code 128 barcode; see
  `docs/TRACKING_ID_SPEC.md`), expo-camera QR/barcode scanning for status events, and a **SQLite offline outbox +
  sync engine** (idempotency keys, batch `POST /parcels/sync`, exponential backoff with jitter/cap,
  NetInfo auto-sync on reconnect, queue tab with attempts/next-retry). See `mobile-field-agent/README.md`.
- **Consumer app** (`mobile-consumer/`, Expo SDK 51): account register/login, OTP-verified parcel
  tracking (token-scoped, data-minimized views), per-parcel notification-consent toggle,
  post-delivery star ratings, formal complaints with **photo evidence upload**, and own-complaints list.
- **Identity-verified tracking API** (`/tracking`): public logistics-only view; OTP request/verify
  (phone must match sender/receiver, +265/0 formats normalized, hashed codes, attempt limits);
  verified view with timeline; consent + rating endpoints (tracking-token auth, audited).
- **Chatbot** (`POST /chatbot/message`): deterministic guardrailed assistant in **English and basic
  Chichewa** (tracking ID → phone → OTP gate before any parcel detail; intent/language detection;
  optional language pin). Mock SMS/WhatsApp/email alerts fire on ARRIVED/COLLECTED only with consent.

Run: `npm start --prefix mobile-field-agent` / `npm start --prefix mobile-consumer`
(default API `http://10.0.2.2:4000/api/v1` for Android emulator; set `expo.extra.apiBaseUrl` for physical devices).

## Phase 5: security & handover
- **`docs/ARCHITECTURE.md`** — layer-by-layer design, data model, tenant-enforcement points, flows, config, limitations/roadmap.
- **`docs/SECURITY_PLAN.md`** — SSP: RBAC matrix, auth/MFA/OTP/API-key design, Data Protection Act, 2024 control mapping,
  retention/anonymization workflow (`POST /api/v1/admin/anonymize-expired-pii`, MACRA_ADMIN only, dry-runs supported),
  audit immutability boundary, residual production-gate risks (R1–R8).
- **`docs/OPERATOR_ONBOARDING.md`** — operator account/licence setup, tariff & SLA publishing, field-app rollout,
  ingest API + CSV contracts with samples, go-live checklist.
- **Permanent test suites**: server unit + **integration** tests (`server/test/integration/`, in-memory MongoDB —
  tenant isolation incl. API-key binding/spoofing, offline-sync exactly-once across retries with key-conflict 409,
  privacy anonymization) and field-agent unit tests (backoff/QR/validation). Run: `npm test` in `server/`
  (98 tests) and `npm test --prefix mobile-field-agent` (6 tests). Also fixed en route: idempotency-key
  payload-conflict detection now correctly returns `409` even when the parcel already exists.

## Phase 6: consumer portal (PWA) + USSD/WhatsApp channels
The consumer surface moved off a second native app (field agents keep theirs — offline capture
and background sync are load-bearing there, and PWAs can't guarantee them):

- **Consumer PWA** in `web-dashboard/` at `/consumer/track|assistant|complaints|account`
  (installable: `public/manifest.webmanifest` + `public/sw.js`, production builds only;
  start URL `/consumer/track` so a QR on a parcel label deep-links straight to tracking).
  Same flows as the old Expo app — OTP-verified tracking (incl. public-view-first and
  BarcodeDetector camera scanning where supported), consent toggle, delivery rating,
  EN/Chichewa assistant, complaints with evidence upload — on a **separate consumer
  session** (`src/services/consumerApi.js`, own storage keys + audience) so it never
  clobbers a MACRA web session on the same origin. No account needed to track/ask;
  complaints require consumer sign-in, as before.
- **USSD adapter** (`POST /api/v1/channels/ussd`, form-encoded gateway params): menu →
  tracking ID → parcel phone → SMS OTP → one-line status, all within the 182-char USSD
  limit, in front of the same OTP-gated chatbot (`services/channel.service.js`).
- **WhatsApp adapter** (`GET/POST /api/v1/channels/whatsapp`): Meta Cloud API webhook
  with `hub.` verification handshake + HMAC signature check, per-sender conversational
  state (tracking ID → phone → OTP; tracking token kept server-side in a 30-minute TTL
  session store — move to Redis in production). Without `WHATSAPP_ACCESS_TOKEN` /
  `WHATSAPP_PHONE_NUMBER_ID` replies use the mock dispatcher and are logged.
- **Field agent unchanged** (`mobile-field-agent/`, Expo + SQLite outbox). `mobile-consumer/`
  is retained as a working legacy fallback until PWA/channel adoption is measured in the
  pilot; new consumer work lands in the PWA.
- Tests: server suite now 98 tests (added `test/channels.test.js` unit + `test/integration/channels.test.js`
  against a real parcel: USSD OTP issuance/phone-mismatch, WhatsApp handshake + signature gate).

Run the portal with the dashboard: `npm run dev:web` → http://localhost:5173/consumer/track
(demo consumer: `consumer@example.mw` / `Password123!`).

## Status
Phases 1–6 complete: DPCRIS prototype (backend, dashboard + consumer PWA/channels, field-agent app, verified tracking/chatbot,
handover docs + tests) is ready for a controlled pilot review against the production-gate items in
`docs/SECURITY_PLAN.md` §10.
- Phase 4: Expo mobile apps + identity-verified EN/Chichewa chatbot
- Phase 5: Security/SSP docs, onboarding, tests
