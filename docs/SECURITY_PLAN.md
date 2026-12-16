# DPCRIS Security Plan (SSP)

**Digital Postal and Courier Regulatory Information System — MACRA Malawi**
Prototype v0.4.0 · Classification: Internal · Companion: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

This plan records how the prototype implements security and privacy controls,
with emphasis on the **Data Protection Act, 2024 (Malawi)**, and states
plainly which controls are production-ready, simulated, or still planned.
Nothing in the “planned” rows should be represented externally as implemented.

---

## 1. System & boundary overview

- **In scope:** Express/Mongoose API (`server/`), MACRA web dashboard,
  field-agent and consumer Expo apps, MongoDB data store, local evidence
  file storage, mock notification/licensing/OTP/MFA providers.
- **Trust boundaries:** (a) internet → API (JWT, API keys, tracking tokens,
  OTP); (b) API → MongoDB (credentials via env); (c) API → filesystem
  (complaint evidence under `UPLOAD_DIR`); (d) mobile devices (tokens in
  expo-secure-store; offline SQLite outbox contains parcel payloads — treat
  lost devices as a PII incident, see §9).
- **Data classes:** parcel PII (names, phones, emails, addresses), credentials
  (password/API-key/code hashes), regulatory/commercial data (volumes,
  tariffs, revenue), audit evidence. No payment-card or banking data is stored.

## 2. Roles & access control (RBAC)

| Capability | MACRA_ADMIN | MACRA_OFFICER | OPERATOR_ADMIN | FIELD_AGENT | CONSUMER | API client |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Global oversight (all tenants) | ✓ | ✓ | — | — | — | — |
| Own-tenant parcels/users/tariffs/SLA | ✓ (any) | ✓ (any) | ✓ own | ✓ own (parcels) | — | ✓ own (ingest) |
| Create operators / manage licences | ✓ | ✓ (sync) | contact fields only | — | — | — |
| Capture parcels & lifecycle events | on-behalf | on-behalf | ✓ | ✓ | — | ✓ (push) |
| Guardrail override / resolve | ✓ | ✓ | — | — | — | — |
| Complaints handling & evidence export | ✓ | ✓ | ✓ own | — | own only | — |
| PII anonymization job | ✓ | — | — | — | — | — |
| Consumer tracking (verified parcel) | — | — | — | — | ✓ (OTP) | — |

Enforcement: `authenticate` (JWT) + `requirePermission(...)` per route
(`ROLE_PERMISSIONS` bundles permissions per fixed role) +
`enforceTenantScope`/`tenantFilter` on every tenant query — effective access
is permission AND tenant scope. Tokens are issued for one audience
(`web`/`field`/`consumer`, role-validated at login; `403 AUDIENCE_MISMATCH`
otherwise) and user administration is restricted to web-audience tokens.
Who-can-create-whom is enforced server-side: operator admins create/manage
only `FIELD_AGENT` accounts in their own tenant (tenant forced, never
client-supplied), MACRA officers cannot create or manage MACRA accounts,
only `MACRA_ADMIN` administers MACRA accounts. Public operator applications
(rate-limited intake) create no tenant, login, or tracking rights; officers
review them, and only `MACRA_ADMIN` conversion of an APPROVED application —
or direct `OPERATORS_CREATE` registration — provisions a tenant (duplicate
licence numbers across tenants and pending applications are rejected).
Operator
cross-tenant reads return **404**; writes/spoofed tenant references return
**403**. This behaviour is regression-tested in
`server/test/integration/tenant-isolation.test.js` and
`id-blocks-users.test.js`.

## 3. Authentication

- **Passwords:** bcrypt (cost 10); minimum 8 characters; login failures audited.
- **Invite & reset links:** admin-created accounts start `PENDING` with an
  unusable placeholder password hash and cannot log in. The user sets their
  own password via a single-use link (`/set-password?type=invite|reset&token=…`):
  32-byte random token, only its SHA-256 hash stored (`select:false`), purpose-bound
  invite (72h) vs reset (60m) fields, overwritten on re-issue, cleared on use,
  generic invalid/expired errors. Admins receive the raw link once to share
  (copy/email/WhatsApp/SMS UI); the mock dispatcher also queues email/SMS/WhatsApp
  records that never store the raw link. Public `forgot-password` answers
  generically (no enumeration) and only dispatches to the account's own
  contacts (`devLink` is a non-production-only affordance, like MFA devCode).
  Completing a reset bumps `tokenVersion`, revoking all pre-reset sessions;
  MACRA accounts still complete MFA before a session is issued.
- **Sessions:** JWT access token (default 1h) + refresh token (7d), signed with
  `JWT_SECRET` from env (required in production; dev fallback only). Tokens
 carry an `aud` claim for the login surface (`web`/`field`/`consumer`);
refresh preserves it. Suspension is checked against the database on every
authenticated request, so it takes effect immediately.
- **Parcel QR signing:** server-recorded QR payloads are
  `DPCRIS1|<trackingId>|<truncated HMAC-SHA256>` under `QR_SIGNING_SECRET`
  (required in production), verified constant-time. The human-readable
  tracking ID's check character guards transcription errors only — it is not
  a security control, and the ID itself remains an identifier, not a
  credential (OTP gate unchanged). Offline-issued IDs must fall inside a
  server-reserved sequence block for the creating user/device
  (`docs/TRACKING_ID_SPEC.md`).
  Refresh tokens are type-checked (`type:"refresh"` cannot act as access).
- **MACRA MFA (simulated):** `MACRA_ADMIN`/`MACRA_OFFICER` accounts with
  `mfaEnabled` must complete a 6-digit step-up; only the code hash + expiry
  are stored. *Limitation:* delivery is mocked and the code is returned as
  `devCode` outside production. **Production requirement:** TOTP/WebAuthn with
  a real second factor before go-live.
- **API keys:** 32-byte random keys, shown once at creation, stored as SHA-256
  hashes with a short prefix; revocable; tenant-bound; last-used stamped.
- **Tracking OTP:** 6-digit codes, hashed, 10-minute expiry, max 5 attempts,
  re-issue by upsert; success mints a 30-minute parcel-scoped tracking token.
  Public tracking endpoints are rate-limited.
- **Mobile:** tokens and cached identity in expo-secure-store (keychain/
  keystore), never AsyncStorage/plain files.

## 4. Data Protection Act, 2024 — control mapping

| Principle / duty | Implemented control | Evidence |
|---|---|---|
| Lawful basis & explicit consent | `notificationConsent` + `consentCapturedAt/Source/Evidence` captured at parcel creation; consumer toggle updates consent with audit (`CONSENT_UPDATED`); notifications gated on consent (`SKIPPED_NO_CONSENT` records otherwise) | `Parcel` schema, `tracking.controller.js`, `notification.service.js` |
| Data minimization | Public tracking view exposes logistics only; verified view reveals only the verified side’s name and **no phone numbers**; users’ secret fields (`select:false`) never serialize; national ID stored only as a hash | `tracking.service.js`, `User` schema |
| Purpose limitation & access on need-to-know | RBAC + tenant isolation (§2, §7 of Architecture); consumer complaint access restricted to own phone number | `authorize.js`, `complaint.service.js` |
| Accuracy & lifecycle integrity | Immutable parcel events and audit log (append-only hooks); forward-only status transitions | `ParcelEvent.js`, `AuditLog.js`, `parcel.service.js` |
| Retention & anonymization | `POST /admin/anonymize-expired-pii` (MACRA_ADMIN only): parcels older than `PII_RETENTION_DAYS` (default 365) have sender/receiver PII replaced with `ANONYMIZED` and `anonymizedAt` stamped; supports dry runs; idempotent; audited. Schedule via cron in production | `privacy.service.js`, privacy integration tests |
| Security safeguards | bcrypt/hashed secrets, helmet headers, CORS allowlist (`CORS_ORIGIN`), HTTPS redirect in production, rate limits (§6), upload controls (§6) | `app.js`, `middleware/*` |
| Accountability & traceability | Immutable `AuditLog` for logins/MFA, user/operator changes, licence syncs, parcel/tariff/SLA edits, imports, guardrail triggers & overrides, evidence exports, consent changes, anonymization | `audit.service.js`, dashboard Audit page |
| Rights & redress | Consumers can track, toggle consent, lodge complaints with evidence, and rate handling; officers must record outcomes (resolution notes) | Consumer app, complaints API |
| Automated-decision transparency | Every guardrail action stores human-readable `triggerReason`, rule inputs (`triggerSnapshot`), action taken; human override requires a reason and is itself audited | `guardrail.service.js`, Guardrails page |

## 5. Explainable automation guardrails

Guardrails are a **deterministic rule engine** (minor-delay auto-trace,
severe-breach escalation, at-risk monitoring, unlicensed-operation capture).
Rules: reasoning text is mandatory; actions dedupe while `TRIGGERED`;
overrides require MACRA role + written reason and preserve the original
trigger. The chatbot likewise answers only from verified parcel records;
any future LLM use must remain behind `AI_MODE` gating with the same
no-PII-before-verification invariant.

## 6. Application-security controls

- **Input validation:** express-validator chains on all HTTP inputs; Zod
  schemas per CSV row; validators reject unknown enum values, bad Mongo IDs,
  oversized numbers; JSON body limit 200kb (CSV text 2mb).
- **Headers/CORS:** `helmet()` on all responses; CORS restricted to
  `CORS_ORIGIN`; `trust proxy` set for correct client-IP rate limiting
  behind a TLS terminator; production forces HTTPS redirects.
- **Rate limiting:** global API limiter; stricter auth limiter; dedicated
  public-tracking/chatbot limiter (OTP brute-force resistance with attempt caps).
- **File uploads:** image/PDF/text allowlist by MIME, `MAX_UPLOAD_MB` cap,
  files written under `UPLOAD_DIR/complaints/<id>/` with sanitized names,
  SHA-256 recorded, downloads path-traversal-guarded and tenant-checked,
  exports audited. *Prototype note:* local disk storage — move to
  S3-compatible object storage with signed URLs for production.
- **Error handling:** `{error:{message,code?,details?}}` shape; machine codes
  (`SESSION_INVALID`, `LICENSE_INVALID`, `IDEMPOTENCY_CONFLICT`, …) never
  leak stacks; 5xx messages generic in production; duplicate-key → 409;
  validation → 400.
- **Secrets:** `.env.example` template only; production startup fails without
  `MONGO_URI`/`JWT_SECRET`; API keys/passwords/codes stored hashed only.
- **Dependencies:** pinned ranges in lockfiles; run `npm audit` in CI and
  before each release (prototype lockfiles are committed per app).

## 7. Audit immutability — honest boundary

Application-level immutability is enforced (Mongoose pre-hooks block
update/delete on `AuditLog` and `ParcelEvent`; seed resets use raw
collections only in the seed script). **Production hardening still required:**
dedicated DB app role with `REVOKE UPDATE, DELETE`, append-only archival,
and optionally hash-chaining of audit rows. Treat the current mechanism as
tamper-evidence against application bugs/compromised app credentials of
ordinary privilege, not against a database superuser.

## 8. Availability & integrity notes

Stateless API processes behind a load balancer; Mongo indexes on tenant +
timestamp/status fields for dashboard aggregates; idempotent ingestion
(screening duplicate submissions, including offline retries); offline
outbox prevents data loss on field devices. Backups, PITR, and monitoring/
alerting are deployment responsibilities (§10) — documented, not implemented
in this prototype.

## 9. Incident handling (outline)

1. **Contain:** revoke API keys / suspend users (`POST /users/:id/suspend`),
   rotate `JWT_SECRET` (invalidates sessions), block abusive sources.
2. **Preserve:** snapshot MongoDB + `UPLOAD_DIR`; audit log is the evidence trail.
3. **Assess:** scope by tenant/actor from `AuditLog`; lost field device →
   treat queued parcel payloads as exposed PII and cross-reference outbox keys.
4. **Notify:** follow Data Protection Act notification duties and MACRA
   internal escalation (timelines to be confirmed with Legal/DPO).
5. **Recover & review:** restore from backup, rotate credentials, record
   lessons in this plan.

## 10. Residual risks & production gate

| # | Item | Status / required action before production |
|---|---|---|
| R1 | Simulated MFA & OTP delivery (dev codes) | Replace with TOTP/WebAuthn + real SMS gateway; never expose `devCode` in prod |
| R2 | Mock SMS/WhatsApp/email & licensing registry | Contract real providers; licensing sync against system of record |
| R3 | Audit immutability is app-level only | DB grants + archival + integrity chaining |
| R4 | Local-disk evidence storage | Object storage, signed URLs, malware scanning, lifecycle rules |
| R5 | In-process rate limiting | Shared Redis store (§Architecture) behind LB |
| R6 | No multi-document transactions (standalone Mongo) | Replica-set Mongo + transaction around parcel+event writes |
| R7 | Backups/DR, central logging, pen test | Deployment runbooks + independent assessment pre-launch |
| R8 | Mobile runtime on real devices untested in this env | Device pilot per onboarding checklist (camera, SQLite, deep-link-less flows) |

**Go-live recommendation:** acceptable for a controlled pilot with seeded
operators and mock providers explicitly labelled; items R1–R4 must close
before handling live consumer PII at national scale.

## 11. Verification evidence

- `server/test/integration/tenant-isolation.test.js` — cross-tenant 404/403,
  spoofing, dashboard scoping, API-key binding, guardrail/complaint/audit scoping.
- `server/test/integration/offline-sync.test.js` — exactly-once sync across
  retries, mixed-batch partial failure, key-conflict 409.
- `server/test/integration/privacy.test.js` — anonymization admin-only,
  dry-run safety, idempotency.
- Unit suites for SLA/tariff/licence rules, transitions, CSV validation,
  chatbot language/intent and phone matching; Expo bundle exports succeed.
