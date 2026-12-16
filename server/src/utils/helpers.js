import crypto from "crypto";
import { env } from "../config/env.js";

/** Round a numeric amount to 2 decimal places (shared money helper). */
export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Round a numeric value to 1 decimal place (percentages/KPI rates). */
export function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

/** Escape a string for safe literal use inside a RegExp (search inputs). */
export function escapeRegExp(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Tracking ID format (see docs/TRACKING_ID_SPEC.md):
 *   MW-<OPERATOR>-<YEAR>-<SEQ6>-<CHECK>
 * Operator code = stable licensed-operator code (never an agent's name/initials).
 * CHECK is one base-36 character over the hyphen-stripped core; it catches
 * transcription errors only - it is not a security control (the QR signature is).
 * The same algorithm is duplicated in mobile-field-agent/src/utils/backoff.js.
 */
const CHECK_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function checkCharValue(char) {
  if (char >= "0" && char <= "9") return char.charCodeAt(0) - 48;
  if (char >= "A" && char <= "Z") return char.charCodeAt(0) - 55; // A=10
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

export function generateTrackingId({ operatorCode, sequenceNumber, year = new Date().getFullYear() }) {
  const paddedSequence = String(sequenceNumber).padStart(6, "0");
  const core = `MW-${String(operatorCode).toUpperCase()}-${year}-${paddedSequence}`;
  return `${core}-${computeTrackingCheckChar(core)}`;
}

/** Extract a tracking ID (with optional check segment) from any scanned/typed text. */
export function parseTrackingId(text) {
  const match = String(text ?? "").trim().toUpperCase().match(/MW-[A-Z0-9]+-\d{4}-\d+(?:-[0-9A-Z])?/);
  return match ? match[0] : null;
}

/** Parse a tracking ID into parts, or null if it is not a DPCRIS tracking ID. */
export function parseTrackingIdParts(trackingId) {
  const normalized = parseTrackingId(trackingId);
  if (!normalized) return null;
  const segments = normalized.split("-");
  const hasCheckChar = segments.length === 5;
  const core = hasCheckChar ? segments.slice(0, 4).join("-") : normalized;
  return {
    trackingId: hasCheckChar ? normalized : `${core}-${computeTrackingCheckChar(core)}`,
    core,
    operatorCode: segments[1],
    year: Number(segments[2]),
    sequenceNumber: Number(segments[3]),
    checkChar: hasCheckChar ? segments[4] : null,
  };
}

/** Legacy IDs without a check segment are accepted; IDs with one must match it. */
export function hasValidTrackingCheckChar(trackingId) {
  const parts = parseTrackingIdParts(trackingId);
  if (!parts) return false;
  if (!parts.checkChar) return true;
  return parts.checkChar === computeTrackingCheckChar(parts.core);
}

function signTrackingId(trackingId) {
  return crypto
    .createHmac("sha256", env.qrSigningSecret)
    .update(String(trackingId).toUpperCase())
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
}

/** Signed QR payload: DPCRIS1|<trackingId>|<8-char HMAC>. Verify with parseSignedQrPayload. */
export function generateQrPayload(trackingId) {
  const normalized = String(trackingId).toUpperCase();
  return `DPCRIS1|${normalized}|${signTrackingId(normalized)}`;
}

/** Returns the tracking ID iff the payload carries a valid signature, else null. */
export function parseSignedQrPayload(payload) {
  const segments = String(payload ?? "").trim().split("|");
  if (segments.length !== 3 || segments[0].toUpperCase() !== "DPCRIS1") return null;
  const trackingId = parseTrackingId(segments[1]);
  if (!trackingId) return null;
  const expected = signTrackingId(trackingId);
  const given = segments[2].trim().toUpperCase();
  if (given.length !== expected.length) return null;
  const valid = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  return valid ? trackingId : null;
}

export function generateOperatorApplicationRef(sequenceNumber) {
  const year = new Date().getFullYear();
  return `APP-${year}-${String(sequenceNumber).padStart(6, "0")}`;
}

export function generateComplaintRef(sequenceNumber) {
  const year = new Date().getFullYear();
  return `CMP-${year}-${String(sequenceNumber).padStart(6, "0")}`;
}

/** SHA-256 hex digest of a string value. */
export function sha256Hash(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

export function normalizePhone(phone) {
  if (!phone) return phone;
  return String(phone).replace(/[\s-]/g, "").trim();
}
