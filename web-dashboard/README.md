# DPCRIS — MACRA Command Centre (Layer 5)

React + Vite + Tailwind CSS regulatory dashboard for the Malawi Communications
Regulatory Authority (React 18, react-router-dom 6, axios, Vite 5,
Recharts, lucide-react).

## Run

```bash
# from repo root, with API + Mongo running on :4000 (see root README)
npm run dev:web          # http://localhost:5173 (Vite proxies /api -> :4000)
```

Production build:

```bash
npm run build --workspace=web-dashboard   # -> dist/
```

Demo logins (seeded): `officer@macra.mw` / `admin@macra.mw` / `admin@mps.mw`
— password `Password123!`. MACRA accounts complete the simulated MFA step
(code is pre-filled in development mode and also returned as `devCode`).

## Pages

| Route | Purpose |
|---|---|
| `/` | Command overview: live KPIs (volume, SLA compliance %, revenue assurance MWK, licence mix, open complaints/guardrails), volume/SLA/regional/revenue charts, operator compliance table, latest parcels/complaints/guardrails. Polls every 15s when “Live” is on. |
| `/operators` | Operator compliance register with licence badges, SLA %, fees, open items; expandable detail; MACRA licence-sync trigger. |
| `/parcels` | Tenant-scoped parcel register with status/SLA/operator/search filters and a lifecycle timeline drawer (immutable events, tariff breakdown, consent). |
| `/guardrails` | Explainable AI guardrail queue — trigger reason, rule inputs (JSON), action taken, **Human Override** (reason required, MACRA only) and resolve. |
| `/complaints` | Complaint queue → detail with parcel link, message thread (internal notes), status handling, evidence viewer (image preview + download), evidence upload and audited **evidence-pack (JSON) export**. |
| `/tariffs` | Effective-dated MWK tariff register + create/deactivate. |
| `/service-standards` | No-code SLA rule cards + create/toggle. |
| `/audit` | Immutable audit log browser with snapshot/metadata expansion. |

Access is role-gated in the UI (`MACRA_ADMIN`, `MACRA_OFFICER`,
`OPERATOR_ADMIN`) and enforced again by the API’s tenant middleware —
operator admins only ever receive their own tenant’s aggregates.
