# Tracking ID & Label Specification

How parcel identifiers are issued (online and offline), encoded as QR/barcode,
and verified. Implementing code: `server/src/utils/helpers.js`,
`server/src/services/parcel.service.js`, `mobile-field-agent/src/utils/backoff.js`,
`mobile-field-agent/src/utils/code128.js`.

## 1. Human-readable tracking ID

```
MW-<OPERATOR>-<YEAR>-<SEQ>-<CHECK>
MW-MPS-2026-000042-K
```

| Segment | Meaning |
|---|---|
| `MW` | Malawi (fixed prefix) |
| `<OPERATOR>` | Licensed operator code (`Operator.code`, e.g. `MPS`, `SKYNET`) — never a person's name or initials |
| `<YEAR>` | 4-digit allocation year |
| `<SEQ>` | Zero-padded sequence from the per-operator `Counter` (`parcel:<OPERATOR>`), min 6 digits |
| `<CHECK>` | One base-36 check character (see §2) |

The ID deliberately contains no personal data (no agent name, sender/receiver
details) and no time-of-day. Capture time lives in `Parcel.createdAt` /
`ParcelEvent.eventTime`; the responsible user/device lives server-side in
`Parcel.createdById` / `captureDeviceId` (audit-grade attribution), never on
the label.

## 2. Check character

Over the hyphen-stripped core (`MWMPS2026000042`): map `0-9` → 0–9,
`A-Z` → 10–35, multiply each value by its 1-based position, sum, mod 36,
index into `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ`.

Known vectors (server and field app must agree):

| Core | Check | Full ID |
|---|---|---|
| `MW-MPS-2026-000001` | `L` | `MW-MPS-2026-000001-L` |
| `MW-MPS-2026-000042` | `K` | `MW-MPS-2026-000042-K` |
| `MW-MPS-2026-123456` | `Y` | `MW-MPS-2026-123456-Y` |

Purpose: catch transcription errors when the ID is typed. It is **not** a
secret and provides no anti-forgery protection (that is the QR signature, §4).
Legacy IDs without the check segment (`MW-MPS-2026-000042`) remain valid and
findable; lookups accept either form.

## 3. Issuance

### Online / server-issued (default)

`nextSequence("parcel:<OPERATOR>")` atomically increments the counter and the
server returns the formatted ID. Used by the web/API/CSV-ingest paths.

### Offline blocks (field-agent app)

1. On sign-in (and whenever the local block runs low, <10 left), the app calls
   `POST /parcels/id-blocks { deviceId, size }` (permission `parcels:reserveIds`).
2. The server reserves a contiguous range from the **same** per-operator
   counter via `nextSequenceBlock`, so blocks never overlap server-issued IDs,
   and records a `SequenceAllocation` (operator, user, device, year, range).
3. The app stores the block in SQLite (`id_blocks`) and issues final IDs
   locally (`generateTrackingIdFromSequence`) — the printed label is final
   from capture; nothing is reprinted after sync.
4. At sync/creation the server validates a client-supplied `trackingId`:
   operator segment must match, check character must be valid
   (`400 INVALID_TRACKING_ID`), and the sequence must be inside a non-revoked
   allocation for that year owned by the creating user
   (`400 TRACKING_ID_NOT_ALLOCATED` otherwise).
5. Unused numbers in an expired/lost block are simply gaps — numbers are
   never re-issued, which is what makes collisions impossible regardless of
   device clocks. (Revoking a lost device's block is supported by
   `SequenceAllocation.isRevoked`; an admin endpoint is future work.)

A provisional QR (`DPCRIS-PENDING|<idempotencyKey>`) remains only as a
fallback before any block has ever been reserved (e.g. first-ever sign-in
attempted fully offline — login itself needs connectivity regardless).

## 4. QR payload (signed)

Server records encode:

```
DPCRIS1|<trackingId>|<SIGNATURE>
SIGNATURE = first 8 hex chars (upper-cased) of HMAC-SHA256(QR_SIGNING_SECRET, trackingId)
```

`QR_SIGNING_SECRET` is required in production (falls back to `JWT_SECRET` in
development). `parseSignedQrPayload` verifies with a constant-time compare;
tampered or unsigned payloads are rejected as *signed* payloads, though
scanners still accept plain tracking IDs (printed labels, §5). Verification
is a server-side/forgery check — consumer scans route to public tracking,
where parcel details remain OTP-gated.

## 5. Printed label

One ID, three representations:

- **Human-readable ID** — large, for typing/dictation.
- **QR code** — signed payload when reprinted from the Command Centre;
  plain tracking ID when printed by the field app offline (no signing key
  exists on devices). Scanners accept both.
- **Code 128-B barcode** — same tracking ID without signature overhead, for
  thermal printers and warehouse scanners (`encodeCode128B`; identical
  symbol table to the web dashboard's JsBarcode rendering).

Labels print no sender/receiver personal data — route districts and service
only.

## 6. Tracking from the code

Lookup (`findParcelByTrackingId`, tenant-scoped parcel reads, chatbot) accepts
typed IDs, signed QR payloads, tracking URLs, and legacy IDs via the shared
parser. The tracking ID is an identifier, not a credential: public views show
logistics only, and full details require the existing OTP verification.
