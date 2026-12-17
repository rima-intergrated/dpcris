# DPCRIS Architecture

**Digital Postal and Courier Regulatory Information System** — Malawi Communications
Regulatory Authority (MACRA) · Prototype v0.4.0 (Phases 1–5 complete)

This document describes the system as built. It is the companion to
[`SECURITY_PLAN.md`](./SECURITY_PLAN.md) (SSP) and
[`OPERATOR_ONBOARDING.md`](./OPERATOR_ONBOARDING.md). The live API contract is
served at `GET /api/docs` (OpenAPI 3, 50+ paths).

---

## 1. Purpose and scope

DPCRIS gives MACRA a single regulatory picture of postal/courier traffic in
Malawi: every parcel captured by licensed operators (in depots, in the field,
or via operator systems), checked against licence and tariff rules, tracked
against service standards, and made visible to consumers and officers.
Commercial operators only ever see their own tenant data; MACRA has global
oversight. Personal data handling follows the Data Protection Act, 2024.

## 2. System context

```mermaid
flowchart LR
    subgraph clients["Clients"]
        FA[Field Agent app<br/>Expo · offline-first]
        CA[Consumer PWA · USSD · WhatsApp<br/>tracking/chat]
        WD[Command Centre<br/>React/Vite]
        OS[Operator systems<br/>TMS / ERP via API key]
    end
    subgraph api["DPCRIS API — Node/Express (Layer 2 & 3)"]
        AUTH[Auth · RBAC · MFA<br/>tenant middleware]
        ENG[Compliance / Tariff / SLA engines]
        PAR[Parcel lifecycle + idempotent sync]
        ING[Ingestion bridge · CSV · licensing sync]
        TRK[Verified tracking · chatbot]
        DSH[Dashboard aggregates · guardrails · complaints]
        NOT[Mock notify dispatcher]
    end
    DB[(MongoDB<br/>Mongoose models)]
    RD[(Redis<br/>deployment topology)]
    FS[(Uploads<br/>complaint evidence)]
    FA -->|JWT, /parcels/sync| PAR
    CA -->|JWT / tracking token / OTP| TRK
    WD -->|JWT| DSH
    OS -->|x-api-key| ING
    AUTH --- ENG
    PAR --- ENG
    ING --- PAR
    PAR --> NOT
    ENG --> DB
    PAR --> DB
    DSH --> DB
    TRK --> DB
    CA -->|multipart evidence| FS
    WD -->|evidence download| FS
```

Note on Redis: the local stack ships Redis (rate-limit/cache-ready); the
prototype’s rate limiters are in-process (`express-rate-limit`), so Redis is
not yet on the request path. It is reserved for shared rate-limit stores and
job queues in production (see §11).

## 3. Monorepo layout

| Path | Contents |
|---|---|
| `server/` | Layer 2 & 3 API — Express ESM, Mongoose models, engines, OpenAPI |
| `web-dashboard/` | Layer 5 MACRA Command Centre — React 18 + Vite + Tailwind + Recharts |
| `mobile-field-agent/` | Layer 1 Expo app — offline capture, SQLite outbox, camera scanning |
| `mobile-consumer/` | Layer 4 Expo app — verified tracking, chatbot, complaints (**legacy fallback**; default consumer surface is the PWA + channels, Phase 6) |
| `docs/` | Architecture, security plan, operator onboarding, naming conventions |
| `docker-compose.yml` | MongoDB 7 + Redis 7 for local development |
| `.env.example` | Configuration template (no secrets) |

Code conventions (ESM modules, `asyncHandler`, validators, `requireAuth`/
`requireRole` middleware) are documented in [`NAMING_CONVENTIONS.md`](./NAMING_CONVENTIONS.md).

## 4. Technology decisions

| Concern | Choice | Rationale |
|---|---|---|
| API | Node 20+ · Express 4 · ESM (`server/src/`) | Matches existing estate; small, testable routers/controllers/services |
| Data | MongoDB + Mongoose 8 | Document model fits parcel/event/JSON-config shapes; tenant scoping via query filters + middleware |
| Validation | express-validator (HTTP) + Zod (CSV rows) | Layered input validation at every boundary |
| Auth | JWT access+refresh (bcryptjs), simulated MFA, hashed API keys, OTP tracking tokens | No external IdP dependency for the prototype |
| Dashboard | React 18 · Vite 5 · Tailwind 3 · Recharts · lucide-react | Fast regulatory UX, charting built-in |
| Mobile | Expo SDK 51 (RN 0.74, React 18.2), expo-sqlite, expo-camera, expo-secure-store, expo-image-picker | One codebase per app; JS bundle export verified |
| Docs | OpenAPI YAML served by swagger-ui-express | Contract co-located with the API |

The original brief suggested PostgreSQL/Prisma and NestJS as options; the
implemented stack is Express/Mongoose/MongoDB. Postgres RLS is therefore replaced by
**middleware + query-level tenant scoping** (see §7), with equivalent
isolation properties tested in `test/integration/tenant-isolation.test.js`.

## 5. The five operational layers

### Layer 1 — Capture (field-agent app)
Secure operator-bound login; minimum-parcel-data form with explicit consent;
final tracking IDs issued offline from server-reserved sequence blocks
(`POST /parcels/id-blocks`, see `TRACKING_ID_SPEC.md`), printed once as
QR + Code 128 barcode + human-readable ID (provisional QR only before any
block exists); QR/barcode scanning for lifecycle events. **Offline-first**: every capture and
event is written first to an SQLite outbox (`sync_queue`) with a
client-generated idempotency key, then drained by a sync engine
(`POST /parcels/sync` batches) with exponential backoff (5s → 5min cap +
jitter, persisted as `next_retry_at`) and NetInfo-triggered retries on
reconnect. Server dedupe by `(operatorId, scope, key)` makes retries safe.

### Layer 2 — Engine (core backend)
- **Tenant isolation** — `enforceTenantScope` + `tenantFilter`/`tenantFilterFrom`
  force operator principals into their own `operatorId`; MACRA is global.
- **Permissions & audiences** — routes guard with `requirePermission(...)`
  (`ROLE_PERMISSIONS` in `constants.js`: role → permission bundle, tenant scope
  applied orthogonally). Login issues tokens for one audience
  (`web`/`field`/`consumer`, validated against role at login); the Users API
  is web-audience only. Effective access = permission AND tenant scope.
- **Compliance** — licence must be `VALID` and unexpired at capture
  (`resolveLicense`); the licence snapshot is stored on the parcel. Blocked
  captures return `403 LICENSE_INVALID` and raise a guardrail + audit entry.
- **Tariff engine** — effective-dated MWK tariffs resolved
  operator-specific → national, exact-zone → wildcard, band-match preferred.
  Percentage levy (`regulatoryFeePct`) takes precedence over the fixed fee.
  Declared-price mismatches are corrected and reported.
- **SLA engine** — no-code `ServiceStandardRule`s (`maxTransitHours`,
  at-risk threshold %, JSON `ruleConfig`) produce `expectedDeliveryAt` and
  `ON_TIME / AT_RISK / DELAYED` on create, on every event, lazily on read,
  and in batch via `POST /service-standards/evaluate-overdue`.
- **Parcel lifecycle** — immutable `ParcelEvent` log (append-only enforced by
  Mongoose hooks), forward-only transitions, terminal-state guards,
  idempotent creates/events, mock SMS/WhatsApp/email notifications on
  `ARRIVED`/`COLLECTED` **only with consent**.

### Layer 3 — Bridge (integration)
Public operator-application intake (`/api/v1/operator-applications`, rate-limited):
companies apply without creating any tenant; MACRA officers review
(`SUBMITTED → UNDER_REVIEW → APPROVED/REJECTED`), and only a `MACRA_ADMIN`
converting an APPROVED application — or direct registration via
`POST /operators` — provisions the tenant plus its first invited admin.
Versioned REST ingestion (`/api/v1/ingest`) authenticated by hashed API keys
(`x-api-key`, tenant-bound, shown once) or JWT: parcel push, event push,
batch events (≤500, per-item results), and a **CSV bulk importer**
(multipart/JSON/raw; strict Zod row validation; partial or `?atomic=true`;
per-row error report; max 1000 rows). **Licensing sync mock**: pull from a
deterministic registry (expiry wins) or push payloads, matched by
`licenseNumber` so tenants are never duplicated; history in
`LicenseSyncRecord`; runs on a 30-minute schedule at server start.

### Layer 4 — Connect (consumer)
Public tracking shows logistics only. Full details require **OTP identity
verification** against the parcel’s sender/receiver phone (hashed codes,
attempt limits, 30-minute tracking tokens). Verified consumers can toggle
notification consent and submit star ratings (both audited). Complaints
support categories, case messaging, photo/document evidence uploads
(SHA-256 recorded), and handling ratings. The **chatbot**
(`POST /chatbot/message`) is a deterministic, guardrailed assistant in
English and basic Chichewa (“Moni”, “Phukusi langa lili kuti?”, “Kodi
phukusi langa lafika?”) that walks tracking-ID → phone → OTP before answering
status/arrival/delay questions; it never invents parcel data.

Since Phase 6 the default Layer-4 surfaces are: (1) the **consumer PWA** inside
`web-dashboard/` (`/consumer/track|assistant|complaints|account`, installable via
`manifest.webmanifest` + `sw.js`, consumer-audience session kept in separate storage
keys from the Command Centre session, BarcodeDetector camera scanning where
supported) and (2) **USSD/WhatsApp adapters** (`POST /api/v1/channels/ussd`,
`GET/POST /api/v1/channels/whatsapp` in `services/channel.service.js`) that translate
gateway sessions onto the same chatbot: USSD derives state from the accumulated
`*`-joined input history (≤182 chars/response), WhatsApp keeps per-sender state in a
30-minute TTL in-process session store (tracking token server-side only; move to
Redis in production) behind Meta's verification handshake + HMAC signature check.
Unconfigured WhatsApp uses the mock dispatcher. The Expo consumer app remains as a
legacy fallback pending pilot adoption measurement; the field-agent app is
deliberately unchanged (PWA background-sync/IndexedDB eviction cannot guarantee its
offline contract).

### Layer 5 — Response (Command Centre)
React dashboard: live KPI overview (15s polling; volume, SLA compliance,
MWK revenue assurance, licence mix, open complaints/guardrails), operator
compliance register, Users & Access (MACRA global; operator admins see only
their own field agents under "My Team"), parcel register with immutable
timelines and printable QR/barcode labels, complaint
queue with evidence viewer/uploads and audited JSON evidence-pack export,
tariff/SLA admin, audit browser, and the **explainable guardrail queue**:
every automated action carries human-readable reasoning and rule inputs;
MACRA officers can **override** (reason required) or resolve — overrides are
written to the same record and the immutable `AuditLog`.

## 6. Data model (MongoDB collections)

| Collection | Key fields / notes |
|---|---|
| `Operator` | tenant; `code`, `licenseNumber` (unique), `licenseStatus`, sync stamps |
| `OperatorApplication` | public application (`APP-YYYY-NNNNNN` reference, contact, proposed code/licence); `SUBMITTED/UNDER_REVIEW/APPROVED/REJECTED/CONVERTED` + `convertedOperatorId` — not a tenant until converted |
| `User` | RBAC role, `operatorId` (required for operator roles, null for MACRA), optional `staffCode`, MFA fields (never selected by default), hashed `nationalIdHash` for consumers |
| `ApiClient` | `keyHash` (SHA-256), prefix only exposed; revocable |
| `Parcel` | trackingId (`MW-<OPERATOR>-<YEAR>-<SEQ>-<CHECK>`) + signed `qrPayload` (`DPCRIS1|…|HMAC`, unique), licence snapshot, route/service/weight, tariff/fee/revenue (MWK), sender/receiver PII (minimized), consent block, SLA fields, `rating`, `anonymizedAt`, offline provenance (`idAllocationId`, `captureDeviceId`); unique partial index on `(operatorId, idempotencyKey)` |
| `SequenceAllocation` | reserved offline ID block (operator/user/device/year/range, `isRevoked` flag) |
| `ParcelEvent` | **immutable** append-only lifecycle log, denormalized `operatorId`, idempotency unique per parcel |
| `Tariff` | effective-dated (from/to), zones (`*` wildcard), `regulatoryFeePct/Mwk` |
| `ServiceStandardRule` | `maxTransitHours`, `atRiskThresholdPct`, JSON `ruleConfig` |
| `Complaint` / `ComplaintEvidence` / `ComplaintMessage` | reference numbers, lifecycle evidence files on disk + SHA-256, internal/public thread |
| `Notification` | channel, template, consent-checked status (`SENT` / `SKIPPED_NO_CONSENT`) |
| `AuditLog` | **immutable** write-only log (mutation hooks block updates/deletes) |
| `GuardrailAction` | rule key, severity, `triggerReason` (required), override actor/reason/time |
| `LicenseSyncRecord` | previous → new status history per sync |
| `IdempotencyKey` | `(operatorId, scope, key)` unique, request hash, response snapshot, TTL |
| `TrackingOtp` | hashed OTP per (trackingId, phoneHash), attempts, expiry TTL index |
| `Counter` | atomic sequences for tracking IDs and complaint references |

## 7. Multi-tenancy enforcement points

1. JWT claims carry `role` + `operatorId`; `enforceTenantScope` rejects any
   operator request naming another tenant (query/body/params) with 403.
2. Every parcel/guardrail/complaint/audit/dashboard query is built through
   `tenantFilter(req)` — operators cannot widen scope at the query layer.
3. Single-resource tenant misses return **404** (existence is not leaked).
4. Parcel creation derives the operator from the principal (JWT or API key),
   never from client input; MACRA on-behalf creation must name the tenant.
5. API keys are tenant-bound at creation and verified by hash on each call.
6. Consumers reach complaints only by own-phone match; tracking detail only
   via OTP-verified, parcel-scoped tokens.
7. Dashboard aggregates are computed server-side per tenant — operator
   browsers never receive national raw data.
8. Route access requires a permission (`ROLE_PERMISSIONS`) on top of tenant
   scope; user administration additionally requires a `web`-audience token,
   and operator admins may only create/manage `FIELD_AGENT` accounts in their
   own tenant (MACRA officers may never manage MACRA accounts).
9. Operator tenants are created only by `MACRA_ADMIN` — directly or by
   converting an APPROVED public application; applications themselves confer
   no tenant, login, or tracking-ID rights, and status tracking requires the
   matching reference + contact email.

## 8. Key request flows

**Parcel capture (online):** validate → license check → effective tariff +
fee → SLA budget → parcel + `REGISTERED` event → guardrails → audit →
(notifications on ARRIVED/COLLECTED).

**Offline capture:** app writes outbox row (idempotency key) → sync engine
posts `/parcels/sync` → per-item results delete successes, back off failures
→ replayed batches dedupe (`deduped:true`); same key + different payload is
rejected `409 IDEMPOTENCY_CONFLICT`.

**Verified tracking:** public view → OTP request (phone must match parcel) →
OTP verify → 30-min tracking token → verified view / consent / rating.
Chatbot follows the same gate inside the conversation.

**Guardrail lifecycle:** SLA/license evaluation creates a deduped
`TRIGGERED` action with reasoning → officer reviews inputs → override
(reason required) or resolve → both mirrored to `AuditLog`.

## 9. Configuration

All via environment (`.env.example` is the template; no secrets in code):
`MONGO_URI`, `REDIS_URL`, `JWT_SECRET`, token TTLs, `CORS_ORIGIN`,
`PII_RETENTION_DAYS`, notification/AI modes (mock), `UPLOAD_DIR`,
`MAX_UPLOAD_MB`, licensing-sync mode, rate-limit windows. The mobile apps
resolve `expo.extra.apiBaseUrl` (default Android-emulator `10.0.2.2:4000`).

## 10. Running locally

```bash
cp .env.example .env
npm run db:up                       # MongoDB + Redis via Docker
npm run seed -- --reset             # Malawian fixture data + demo accounts
npm run dev:server                  # http://localhost:4000 (docs at /api/docs)
npm run dev:web                     # http://localhost:5173
npm start --prefix mobile-field-agent
npm start --prefix mobile-consumer
```

Seeded demo logins (password `Password123!`): `admin@macra.mw`,
`officer@macra.mw` (MFA, dev code pre-filled), `admin@mps.mw`,
`agent@mps.mw`, `admin@skynet.mw`, `consumer@example.mw`. Seeded Skynet ingest
key is printed by the seed script.

## 11. Testing

| Suite | Command | Covers |
|---|---|---|
| Server unit | `npm test --prefix server` (part of) | SLA math, licence/tariff scoring, transitions, tenant filter, CSV, dashboard aggregation, chatbot language/intent, evidence-pack builder |
| Server integration | `npm test --prefix server` | **Tenant isolation** (parcels, dashboard, guardrails, complaints, audit, API-key binding, spoofing), **offline sync** (exactly-once across retries, mixed batches, key-conflict 409), PII anonymization (dry-run/admin-only/idempotent) — real HTTP against in-memory MongoDB |
| Field-agent unit | `npm test --prefix mobile-field-agent` | Backoff curve/cap, idempotency keys, QR payload parsing, form validation |
| Builds | `npm run build --prefix web-dashboard`; `npx expo export --platform android` (both apps) | Production bundles compile |

## 12. Known limitations & evolution path

- Mock boundaries: SMS/WhatsApp/email dispatch, licensing registry, simulated
  MFA/OTP delivery (dev codes in non-production), rule-engine “AI” guardrails.
  Production swaps: SMS aggregator, MACRA licensing system of record, TOTP/
  WebAuthn MFA, shared Redis rate-limit store + job queue (licensing sync,
  anonymization cron), MongoDB replica set to enable multi-document
  transactions, database-level audit immutability (revoked UPDATE/DELETE
  grants + optional hash chaining), WebSocket push for the dashboard in place
  of polling, DB-backed evidence storage (S3-compatible) in place of local disk.
- The chatbot’s optional LLM polishing hook is designed but disabled by
  default (`AI_MODE=mock`); parcel facts always come from verified records.
- Mobile apps are bundle-verified; first device/emulator run remains part of
  operator pilot acceptance (see onboarding checklist).
