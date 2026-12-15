# DPCRIS Field Agent (Layer 1 — Capture)

Expo React Native app (SDK 51) for courier field agents, tied to a single
operator tenant by their login. Fully **offline-first**: captures and status
events are persisted to an on-device SQLite outbox with client-generated
**idempotency keys**, then synced in batches with **exponential backoff** —
retries can never create duplicate server records.

## Run

```bash
npm install --prefix mobile-field-agent
npm start --prefix mobile-field-agent     # then press a / i, or scan with Expo Go
```

The API base URL defaults to `http://10.0.2.2:4000/api/v1` (Android emulator).
On a physical phone, change `expo.extra.apiBaseUrl` in `app.json` to your dev
machine's LAN IP (same Wi-Fi), e.g. `http://192.168.1.10:4000/api/v1`.

Demo login: `agent@mps.mw` / `Password123!` (MPS Field Agent, seeded).
Sessions are stored in expo-secure-store.

## Features

- **Capture**: minimum parcel data set form with explicit customer consent
  switch; instant QR — a provisional code is shown offline and replaced by the
  official tracking QR (`qrPayload`) after first sync.
- **SQLite outbox + sync engine** (`src/db/database.js`, `src/services/syncEngine.js`):
  every save enqueues first, then `POST /parcels/sync` drains the queue;
  per-item failures back off exponentially (5s → capped 5min + jitter, stored
  as `next_retry_at`); connectivity regain (NetInfo) auto-triggers sync.
- **Scan**: expo-camera QR/barcode scanner (payload `MW-…|suffix` parsed to a
  tracking ID, debounced), manual entry fallback for simulators; status events
  (DISPATCHED → COLLECTED, RETURNED) enqueue offline the same way.
- **Queue tab**: pending items with attempts, next-retry time and last error.
- **Parcels tab**: synced tenant parcels from the API.

## Tests

```bash
npm test --prefix mobile-field-agent   # backoff, idempotency keys, QR parsing, form validation
```

Verified with `npx expo export --platform android` (bundles successfully).
