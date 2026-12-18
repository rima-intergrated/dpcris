# Deploying DPCRIS on Vercel (multi-service project)

One Vercel project, two services, one domain (see repo-root `vercel.json`):

| Service | Root | Framework | Public path |
|---|---|---|---|
| `server` | `server/` | Express (entrypoint `src/vercel.js`) | `/api/*` |
| `web-dashboard` | `web-dashboard/` | Vite | `/*` (catch-all, last) |

Nothing calls another service server-side, so there are **no service
bindings**: the dashboard is a static SPA whose browser calls the relative
`/api/v1` on the same origin, which the top-level rewrite routes to the
`server` service. The Express app receives the original `/api/...` path, so
its existing route mounts are unchanged. Mobile apps point
`expo.extra.apiBaseUrl` at the same deployment origin + `/api/v1`.

## Deploy

1. Import this repo into Vercel (project root = repo root). Vercel reads
   `vercel.json`; each branch/PR gets a preview deployment with both services.
2. Create a **MongoDB Atlas** cluster (Vercel functions cannot run the local
   Docker Mongo/Redis). Allow egress from Vercel; create a DB user.
3. Set environment variables (Production, and Preview if previews need their
   own data — otherwise previews share the same database):

   | Variable | Notes |
   |---|---|
   | `MONGO_URI` | Atlas `mongodb+srv://…` (required in production) |
   | `JWT_SECRET`, `QR_SIGNING_SECRET` | Long random secrets (required in production) |
   | `NODE_ENV` | `production` (see MFA caveat below) |
   | `WEB_BASE_URL` | Optional but recommended — the canonical public web origin for invite/reset links (e.g. `https://dpcris-recx.vercel.app`). When unset, links resolve from `VERCEL_PROJECT_PRODUCTION_URL`, then `VERCEL_URL`, then the request's verified `*.vercel.app` origin; localhost is only ever used in local development |
   | `CORS_ORIGIN` | Same-origin browser calls don't need CORS; keep for direct API/native clients |
   | `LICENSING_SYNC_MODE=mock`, `NOTIFICATION_MODE=mock`, `AI_MODE=mock` | Prototype defaults |
   | `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp channel (optional — leave blank for mock logging; USSD needs no server config) |

4. Seed demo data against Atlas (`MONGO_URI=… npm run seed -- --reset`) if wanted.

## Local development with all services

```bash
npx vercel dev          # both services + top-level rewrites, binding env injected
# or, without authenticating:
npx vercel dev --local
```

The classic local flow (`npm run dev` with Docker Mongo) is unchanged.

## Vercel-specific caveats (know before production)

- **Entrypoint:** `server/src/vercel.js` lazily connects Mongoose (cached per
  warm instance) and delegates to the Express app. `server.js` (`listen` +
  30-minute licensing-sync interval) only runs outside Vercel — on Vercel the
  scheduled sync does not fire; use Vercel Cron against an endpoint or an
  external scheduler invoking `POST /operators/license-sync`.
- **Uploads:** complaint evidence writes to `UPLOAD_DIR`, which defaults to
  ephemeral `/tmp/dpcris-uploads` on Vercel. Evidence will not reliably
  persist — move to Vercel Blob/S3-compatible storage before production.
- **Rate limits** are in-process memory (per warm instance), as before;
  production needs the shared Redis store already noted in the security plan.
- **Function duration/timeouts** bound slow operations (CSV imports up to
  1,000 rows, large sync batches); `maxDuration: 60` is configured for the
  API entrypoint — raise per plan if batch endpoints time out.
- **MFA/OTP/notification mocks:** with `NODE_ENV=production` the simulated
  MFA `devCode` is not returned (existing production-gate item R1), so MACRA
  logins need the real TOTP/WebAuth + SMS delivery before production use.
  Previews that need demo logins should keep the API service in development mode.
- **Preview data:** dashboard previews by default hit the same API/database
  as production. For isolated previews, create separate Preview-scoped env
  vars pointing at a staging API/Atlas database.

## Lockfile caveat (Windows → Linux builds)

Regenerating a lockfile on Windows with npm can drop other platforms'
optional native packages (`@rollup/rollup-linux-x64-gnu`, `@esbuild/linux-x64`,
`lightningcss-linux-*`), which then fails the Linux Vercel build with
`Cannot find module @rollup/rollup-linux-x64-gnu` despite a locally passing
build. After any lockfile regeneration, confirm those entries exist in the
root `package-lock.json` (or regenerate on Linux/CI), and run a clean-room
`npm ci` before pushing.

## Mobile apps

Native field/consumer apps are not Vercel services in this configuration —
they call the public API origin directly. Browser previews of the Expo apps
can be added later as separate services/projects via
`expo export --platform web` (see `OPERATOR_ONBOARDING.md`), with the caveat
that offline SQLite/camera behaviour is native-only.
