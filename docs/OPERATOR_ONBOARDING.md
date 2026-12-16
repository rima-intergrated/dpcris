# Operator Onboarding — DPCRIS

For courier/postal operators integrating with MACRA’s Digital Postal and
Courier Regulatory Information System. Companion docs:
[`ARCHITECTURE.md`](./ARCHITECTURE.md) · [`SECURITY_PLAN.md`](./SECURITY_PLAN.md) ·
Live API contract: `GET /api/docs` on your DPCRIS API host.

> All examples use `https://<dpcris-api>/api/v1`. Replace chevroned values.
> Demo environment accounts (seeded): MACRA admin `admin@macra.mw`,
> operator admin `admin@mps.mw`, field agent `agent@mps.mw` — password
> `Password123!` (change immediately outside demos). MACRA logins require the
> MFA step (in development the code is returned as `devCode`).

---

## 1. What MACRA does for you

Operators reach DPCRIS by one of two routes, both ending in the same place —
a MACRA_ADMIN-provisioned tenant with an invited first admin:

- **Online application:** companies apply at `/operator-application` (public).
  MACRA officers review (`Operator Applications` in the Command Centre);
  only an **APPROVED** application converted by a MACRA administrator creates
  the tenant. Applying alone creates no account and authorises no operations.
- **Direct registration:** for already-licensed operators, a MACRA
  administrator uses **Register operator** on the Operators page.

1. **Creates your operator (tenant) record** with licence number and status.
2. **Invites your operator-admin account** (secure single-use link — you then
   create field agents the same way).
3. Issues **API keys** for your systems (optional, for system-to-system ingest).
4. Confirms your **tariffs** and **service standards** are published before go-live.

## 2. Step 1 — Operator record (MACRA)

```bash
# MACRA_ADMIN creates the tenant:
curl -X POST https://<dpcris-api>/api/v1/operators \
  -H "Authorization: Bearer <macra_admin_token>" -H "Content-Type: application/json" \
  -d '{
        "code": "MPS",
        "name": "Malawi Posts Corporation",
        "licenseNumber": "MACRA-POST-001",
        "licenseStatus": "VALID",
        "licenseExpiresAt": "2027-12-31",
        "contactEmail": "ops@example.mw",
        "contactPhone": "+265 1 773 000",
        "district": "Blantyre"
      }'
```

`code` is your tracking-ID prefix (`MW-<CODE>-<YYYY>-<seq>-<check>`), 2-10
letters/digits, and cannot be changed later; codes and licence numbers are
unique — duplicates return `409`. A `VALID` licence requires an expiry date.
In the Command Centre this is the **Register operator** wizard (step 1:
licence details, step 2: first-admin invite, step 3: share the invite link).

## 3. Step 2 — Your accounts

Operator admins are created by MACRA and are bound to your tenant
(operator-scoped roles *must* have an `operatorId`). No password is ever set
by an administrator: the account starts `PENDING` and the user sets their own
password from a single-use invite link (72h), shared by the admin via copy,
email, WhatsApp or SMS:

```bash
curl -X POST https://<dpcris-api>/api/v1/users \
  -H "Authorization: Bearer <macra_token>" -H "Content-Type: application/json" \
  -d '{ "fullName": "MPS Admin", "email": "admin@mps.mw",
        "role": "OPERATOR_ADMIN", "operatorId": "<operatorId-from-step-1>" }'
# 201 { user: { ..., "status": "PENDING" }, "inviteLink": "https://…/set-password?type=invite&token=…" }
```

Your admin can then create field agents the same way (`role: "FIELD_AGENT"`,
tenant forced to yours; **My Team** in the Command Centre) and sign in to the
mobile app once they accept their invite. **On staff exit:** suspend
immediately — `POST /api/v1/users/<id>/suspend` (audited; tokens stop working).

## 4. Licence lifecycle — what the statuses mean

| Licence status | Capture behaviour |
|---|---|
| `VALID` (and unexpired) | Parcels accepted; snapshot `VALID` stored |
| `EXPIRED` / `SUSPENDED` / `PENDING` | Capture **rejected** `403 LICENSE_INVALID`; attempt guardrailed + audited |

MACRA syncs licences via `POST /operators/license-sync` (mock registry in the
prototype; expiry dates always expire a `VALID` licence). Operators cannot
edit licence fields — contact MACRA Compliance if your status looks wrong.

## 5. Step 3 — Publish tariffs & service standards

Capture is priced by the tariff engine, not by typed-in amounts. Before
go-live, publish effective-dated rows per service/route/weight band,
e.g. `POST /tariffs` (operator admin = own tenant; MACRA = national reference):

```json
{ "name": "MPS Standard 0-1kg LLW-BT", "serviceType": "STANDARD",
  "originZone": "Lilongwe", "destinationZone": "Blantyre", "weightBand": "0-1kg",
  "basePriceMwk": 5000, "regulatoryFeePct": 5,
  "effectiveFrom": "2025-01-01" }
```

Resolution order: your rows → MACRA national rows; exact zones → `*` wildcard.
The percentage fee (default regulatory levy 5%) is calculated by the system;
if operations declare a different amount it is corrected and reported back
(`tariff.validation`, `warnings`).

Service standards (`POST /service-standards`) set the promise consumers see:
`maxTransitHours` + `atRiskThresholdPct` (e.g. Standard 72h @ 80%, Express 24h
@ 75%, Same-Day Lilongwe 10h @ 70%) plus `config.escalateAfterHoursOverdue`.

## 6. Step 4 — Field-agent app rollout

```bash
npm start --prefix mobile-field-agent   # Expo: press a (Android) / i (iOS) or scan QR in Expo Go
```

- Set `expo.extra.apiBaseUrl` in `app.json` per environment (Android emulator
  default `http://10.0.2.2:4000/api/v1`; physical phones need your API host on
  the same network, e.g. `https://api.macra.example.mw/api/v1`).
- Agents sign in with their field-agent accounts; captures auto-scope to your tenant.
- **Offline behaviour to train on:** parcels/events save locally instantly and
  sync when connectivity returns; the Queue tab shows attempts and next retry.
  Tracking IDs are issued offline from a reserved ID block (see
  `TRACKING_ID_SPEC.md`), so the printed QR/barcode label is final from capture
  and never reprinted after sync. Never re-type a parcel because “sync failed” —
  retries are deduplicated by idempotency key.
- Consent: the consent switch must reflect the customer’s explicit choice at
  handover; alerts (arrival/collection) are only sent with consent on.

## 7. Step 5 — System-to-system integration (ingest API)

Create an API key (operator admin own tenant, or MACRA):

```bash
curl -X POST https://<dpcris-api>/api/v1/operators/<operatorId>/api-clients \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{ "name": "Your TMS — Lilongwe hub" }'
# → { "apiKey": "dpcris_…", "warning": "shown once — store in your secrets manager" }
```

Send the key as `x-api-key` on every ingest call. Keys are tenant-bound:
your system can only create/track your own parcels.

**Create parcel**

```bash
curl -X POST https://<dpcris-api>/api/v1/ingest/parcels \
  -H "x-api-key: <key>" -H "Content-Type: application/json" \
  -H "Idempotency-Key: <your-stable-key>" \
  -d '{
    "origin": "Lilongwe Post Office", "originDistrict": "Lilongwe",
    "destination": "Blantyre Post Office", "destinationDistrict": "Blantyre",
    "serviceType": "STANDARD", "weightBand": "0-1kg", "weightKg": 0.8,
    "senderName": "…", "senderPhone": "+265…",
    "receiverName": "…", "receiverPhone": "+265…",
    "notificationConsent": true
  }'
# 201 { parcel: { trackingId: "MW-…", qrPayload, appliedTariffMwk, regulatoryFeeMwk, … } }
```

**Status events** — `POST /ingest/parcels/<trackingId>/events` with
`{ "eventType": "IN_TRANSIT", "location": "Lilongwe Hub" }`, or batches via
`POST /ingest/events/batch` (`{ "events": [ … ] }`, ≤500, per-item results).
Valid flow: `REGISTERED → DISPATCHED → IN_TRANSIT → ARRIVED → COLLECTED`
(`RETURNED`/`CANCELLED` allowed from non-terminal states; backwards moves
return `409`).

**Idempotency contract (important):** always send a stable
`Idempotency-Key` per logical operation. Same key + same payload → original
record returned (`deduped:true`, HTTP 200) — safe to retry blindly. Same key +
*different* payload → `409 IDEMPOTENCY_CONFLICT`. Generate a fresh key per new parcel.

## 8. Step 6 — CSV bulk import (batch logs)

`POST /ingest/parcels/bulk-csv` (JWT or API key) accepts a multipart `file`,
JSON `{ "csv": "…" }`, or a raw `text/csv` body. Max 1,000 rows.

| Column | Required | Notes |
|---|---|---|
| `origin`, `origin_district`, `destination`, `destination_district` | ✓ | destrict names drive tariff/SLA matching |
| `service_type` | ✓ | STANDARD / EXPRESS / SAME_DAY / OVERNIGHT / ECONOMY |
| `weight_band` | ✓ | e.g. `0-1kg` |
| `sender_name`, `sender_phone`, `receiver_name`, `receiver_phone` | ✓ | as in the capture form |
| `weight_kg`, `declared_value_mwk`, `applied_tariff_mwk` | optional | tariff engine remains authoritative |
| `sender_email/address`, `receiver_email/address` | optional | |
| `notification_consent` | optional (default false) | `true/false/yes/no/1/0` |
| `idempotency_key` | optional | your external reference; dedupes re-uploads |

```csv
origin,origin_district,destination,destination_district,service_type,weight_band,sender_name,sender_phone,receiver_name,receiver_phone,notification_consent
Lilongwe Post Office,Lilongwe,Blantyre Post Office,Blantyre,STANDARD,0-1kg,Chikondi Banda,+265881234567,Tiyamike Phiri,+265991234567,true
```

Response: `{ totalRows, imported, failed, errors[{rowNumber,field,message}], parcels[] }`.
Default is **partial import** (good rows land, bad rows reported). Add
`?atomic=true` to abort the whole file on any validation error.
Re-uploading the same file with the same `idempotency_key`s is safe (deduped).

## 9. Consumer-facing operations

- Customers track at the receiver/sender phone via OTP (consumer app or the
  chatbot in English/Chichewa); only logistics show before verification.
- Alerts (mock SMS/WhatsApp/email in the prototype) fire on `ARRIVED` and
  `COLLECTED` **only where consent=true** — honour consent captured at handover.
- Complaints arrive in your dashboard queue with evidence attached. Handle in
  the Command Centre: reply via case messages, update status/resolution notes,
  and export evidence packs for disputes. MACRA sees export events in audit.

## 10. Go-live checklist

- [ ] Operator record + licence number verified; status `VALID` with future expiry
- [ ] Operator admin + field agents invited and activated via their links; leavers suspended
- [ ] Tariffs published for every live route/service/band (check resolution in a test capture)
- [ ] Service standards configured; a test parcel shows correct `expectedDeliveryAt`
- [ ] Field app installed on pilot devices; offline capture → sync → QR verified against the API
- [ ] API key stored in secrets manager; ingest + idempotent retry tested in staging
- [ ] CSV sample imported; error report reviewed with operations
- [ ] Consent capture briefed at counters; complaint handling rota assigned
- [ ] Audit spot-check: logins, captures, guardrails visible in Command Centre

## 11. Support & escalation

| Topic | Route |
|---|---|
| Licence status / sync disputes | MACRA Compliance (dashboard audit trail is the evidence) |
| Tariff/SLA configuration | MACRA officer via Command Centre register pages |
| Ingest errors (`LICENSE_INVALID`, `IDEMPOTENCY_CONFLICT`, `TARIFF_NOT_FOUND`) | Your TMS logs + idempotency keys; escalate with tracking IDs |
| Consumer complaints | Command Centre complaint queue (lodged from consumer app/chatbot guidance) |

*Replace this table with your operational contact details, SLAs, and escalation hours before pilot.*
