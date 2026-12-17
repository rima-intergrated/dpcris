# DPCRIS Consumer (Layer 4 — Connect) — LEGACY FALLBACK

> **Status:** superseded as the default consumer surface by the consumer PWA in
> `web-dashboard/` (`/consumer/track`, `/consumer/assistant`, `/consumer/complaints`)
> plus the USSD/WhatsApp channel adapters (`POST /api/v1/channels/...`). This Expo
> app is retained, working, as a fallback until PWA/channel adoption is measured
> in the pilot — do not delete it yet. New consumer work should land in the PWA.

Expo React Native app (SDK 51) for parcel recipients: identity-verified
tracking, notification-consent toggle, post-delivery ratings, formal
complaints with photo evidence, and an **English/Chichewa tracking chatbot**.

## Run

```bash
npm install --prefix mobile-consumer
npm start --prefix mobile-consumer     # then press a / i, or scan with Expo Go
```

API base URL defaults to `http://10.0.2.2:4000/api/v1` (Android emulator); on a
physical phone set `expo.extra.apiBaseUrl` in `app.json` to your machine's LAN IP.

Demo: register in-app, or sign in `consumer@example.mw` / `Password123!`.
Tracking needs no account: tracking ID + parcel phone → SMS OTP
(in development the code is returned as `devCode` and shown in-app).

## Features

- **Track**: request OTP → verify → verified parcel view (status timeline,
  route, SLA, expected delivery; minimized PII) with a short-lived tracking
  token stored in secure storage. Unverified public view shows logistics only.
- **Consent toggle**: opt in/out of SMS/WhatsApp/email alerts per parcel
  (audited server-side; dispatcher only sends ARRIVED/COLLECTED with consent).
- **Rate delivery**: 1–5 stars on a verified parcel.
- **Assistant (chatbot)**: deterministic, guardrailed bot (`POST /chatbot/message`)
  in English and basic Chichewa (“Moni”, “Phukusi langa lili kuti?”, “Kodi
  phukusi langa lafika?”). It asks tracking ID → phone → OTP before revealing
  anything, then answers status/arrival/delay questions for the verified parcel.
- **Complaints**: lodge with category, description and optional **photo
  evidence upload** (expo-image-picker); track your complaints and rate handling.

Multi-channel alerts themselves are dispatched server-side
(`server/src/services/notification.service.js`, mock SMS/WhatsApp/email with
consent gating) whenever a parcel reaches ARRIVED/COLLECTED.

Verified with `npx expo export --platform android` (bundles successfully).
