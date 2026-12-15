import crypto from "crypto";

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

export function generateTrackingId({ operatorCode, sequenceNumber }) {
  const year = new Date().getFullYear();
  const paddedSequence = String(sequenceNumber).padStart(6, "0");
  return `MW-${operatorCode.toUpperCase()}-${year}-${paddedSequence}`;
}

export function generateQrPayload(trackingId) {
  // Prototype payload is the tracking ID plus a short signature-like suffix for uniqueness.
  // In production this should be a signed token (HMAC/JWT) to prevent tampering.
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${trackingId}|${suffix}`;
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
