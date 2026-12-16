/**
 * Pure helpers for the offline sync engine (unit-tested with node --test).
 */

/** Exponential backoff with cap + jitter: base * 2^(attempt-1), capped, plus jitter. */
export function computeBackoffMs(attempt, { baseMs = 5000, maxMs = 300000, jitterRatio = 0.2, random = Math.random } = {}) {
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  const exponential = baseMs * 2 ** (n - 1);
  const capped = Math.min(maxMs, exponential);
  const jitter = capped * jitterRatio * random();
  return Math.round(capped + jitter);
}

/** UUID-v4-shaped idempotency key (no native crypto dependency needed). */
export function createIdempotencyKey() {
  const seg = (len) => {
    let s = "";
    const hex = "0123456789abcdef";
    for (let i = 0; i < len; i += 1) s += hex[Math.floor(Math.random() * 16)];
    return s;
  };
  return `${seg(8)}-${seg(4)}-4${seg(3)}-${seg(4)}-${seg(12)}`;
}

/** Provisional QR payload shown before sync assigns the real tracking ID. */
export function provisionalQrPayload(idempotencyKey) {
  return `DPCRIS-PENDING|${idempotencyKey}`;
}

/**
 * Tracking ID check character. Identical algorithm to the server
 * (server/src/utils/helpers.js, docs/TRACKING_ID_SPEC.md):
 * weighted sum of base-36 char values over the hyphen-stripped core, mod 36.
 */
const CHECK_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function checkCharValue(char) {
  if (char >= "0" && char <= "9") return char.charCodeAt(0) - 48;
  if (char >= "A" && char <= "Z") return char.charCodeAt(0) - 55;
  return 0;
}

export function computeTrackingCheckChar(coreTrackingId) {
  const stripped = String(coreTrackingId).replace(/-/g, "").toUpperCase();
  let sum = 0;
  for (let index = 0; index < stripped.length; index += 1) {
    sum += checkCharValue(stripped[index]) * (index + 1);
  }
  return CHECK_ALPHABET[sum % 36];
}

/** Build a final tracking ID from a reserved offline-block sequence number. */
export function generateTrackingIdFromSequence(operatorCode, year, sequenceNumber) {
  const core = `MW-${String(operatorCode).toUpperCase()}-${year}-${String(sequenceNumber).padStart(6, "0")}`;
  return `${core}-${computeTrackingCheckChar(core)}`;
}

/** True when the ID carries no check segment (legacy) or its check char matches. */
export function hasValidTrackingCheckChar(trackingId) {
  const segments = String(trackingId ?? "").trim().toUpperCase().split("-");
  if (segments.length === 4) return true;
  if (segments.length !== 5) return false;
  return segments[4] === computeTrackingCheckChar(segments.slice(0, 4).join("-"));
}

/**
 * Parse a scanned QR/barcode payload into a tracking ID.
 * Accepts plain IDs, signed QR payloads ("DPCRIS1|MW-…|SIG"), legacy
 * "MW-…|suffix" payloads, and tracking URLs.
 */
export function parseScannedTrackingId(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  const match = text.toUpperCase().match(/MW-[A-Z0-9]+-\d{4}-\d+(?:-[0-9A-Z])?/);
  if (match) return match[0];
  return text || null;
}

const REQUIRED = [
  ["origin", "Origin is required"],
  ["originDistrict", "Origin district is required"],
  ["destination", "Destination is required"],
  ["destinationDistrict", "Destination district is required"],
  ["serviceType", "Service type is required"],
  ["weightBand", "Weight band is required"],
  ["senderName", "Sender name is required"],
  ["senderPhone", "Sender phone is required"],
  ["receiverName", "Receiver name is required"],
  ["receiverPhone", "Receiver phone is required"],
];

/** Validate the capture form before enqueueing (mirrors server validators). */
export function validateParcelForm(form) {
  const errors = {};
  for (const [field, message] of REQUIRED) {
    if (!String(form?.[field] ?? "").trim()) errors[field] = message;
  }
  if (form?.weightKg && Number(form.weightKg) < 0) errors.weightKg = "Weight must be >= 0";
  return errors;
}

export function hasErrors(errors) {
  return Object.keys(errors || {}).length > 0;
}
