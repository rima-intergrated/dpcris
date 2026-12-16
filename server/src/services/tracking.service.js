import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { parseTrackingId, parseTrackingIdParts, sha256Hash } from "../utils/helpers.js";
import { TrackingOtp } from "../models/TrackingOtp.js";
import { Parcel } from "../models/Parcel.js";
import { ParcelEvent } from "../models/ParcelEvent.js";
import { Operator } from "../models/Operator.js";

export const TRACKING_TOKEN_PURPOSE = "tracking";
export const TRACKING_OTP_TTL_MINUTES = 10;
export const TRACKING_TOKEN_TTL = "30m";
const MAX_OTP_ATTEMPTS = 5;

/**
 * Normalize a Malawian phone number to a comparable key:
 * digits only, country code (265) and trunk zero stripped, last 9 digits kept.
 * "+265 881 234 567", "0881234567" and "881234567" all map to "881234567".
 */
export function normalizePhoneKey(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("265")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(-9);
}

export function phoneKeyMatches(firstPhone, secondPhone) {
  const firstKey = normalizePhoneKey(firstPhone);
  const secondKey = normalizePhoneKey(secondPhone);
  return firstKey.length >= 9 && firstKey === secondKey;
}

/** Which side of the parcel (if any) the phone belongs to: "receiver" | "sender" | null. */
export function matchPhoneRole(parcel, phone) {
  if (!parcel || !phone) return null;
  if (phoneKeyMatches(phone, parcel.receiverPhone)) return "receiver";
  if (phoneKeyMatches(phone, parcel.senderPhone)) return "sender";
  return null;
}

export function extractTrackingId(text) {
  return parseTrackingId(text);
}

export async function findParcelByTrackingId(trackingId) {
  const normalized = parseTrackingId(trackingId) || String(trackingId).trim().toUpperCase();
  const parcel = await Parcel.findOne({ trackingId: normalized });
  if (parcel) return parcel;
  // Legacy parcels stored without the check segment remain findable.
  const parts = parseTrackingIdParts(normalized);
  if (parts?.checkChar) return Parcel.findOne({ trackingId: parts.core });
  return null;
}

// ---- OTP challenges ----

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/** Issue (or re-issue) a tracking OTP. Only the code hash is persisted. */
export async function issueTrackingOtp(parcel, phone) {
  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + TRACKING_OTP_TTL_MINUTES * 60 * 1000);
  await TrackingOtp.findOneAndUpdate(
    { trackingId: parcel.trackingId, phoneHash: sha256Hash(normalizePhoneKey(phone)) },
    {
      codeHash: sha256Hash(code),
      attempts: 0,
      expiresAt,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return {
    code,
    expiresAt,
    // Prototype affordance outside production (mock SMS gateway).
    devCode: env.nodeEnv === "production" ? undefined : code,
  };
}

/** Verify an OTP code. Throws coded ApiErrors; deletes the challenge on success/expiry. */
export async function verifyTrackingOtp(parcel, phone, code) {
  const challenge = await TrackingOtp.findOne({
    trackingId: parcel.trackingId,
    phoneHash: sha256Hash(normalizePhoneKey(phone)),
  });
  if (!challenge) throw new ApiError(400, "No verification code is pending for this parcel and phone number");
  if (challenge.expiresAt.getTime() < Date.now()) {
    await challenge.deleteOne();
    throw new ApiError(400, "Verification code expired. Please request a new code.");
  }
  if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
    await challenge.deleteOne();
    const err = new ApiError(429, "Too many incorrect attempts. Please request a new code.");
    err.code = "OTP_TOO_MANY_ATTEMPTS";
    throw err;
  }
  if (sha256Hash(String(code).trim()) !== challenge.codeHash) {
    challenge.attempts += 1;
    await challenge.save();
    throw new ApiError(400, "Invalid verification code");
  }
  await challenge.deleteOne();
  return true;
}

// ---- Tracking tokens (short-lived, parcel-scoped) ----

export function signTrackingToken(parcel) {
  return jwt.sign(
    {
      sub: String(parcel._id),
      trackingId: parcel.trackingId,
      purpose: TRACKING_TOKEN_PURPOSE,
      type: "tracking",
    },
    env.jwtSecret,
    { expiresIn: TRACKING_TOKEN_TTL }
  );
}

export function verifyTrackingToken(token) {
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.purpose !== TRACKING_TOKEN_PURPOSE || payload.type !== "tracking") {
      throw new ApiError(401, "Invalid tracking token");
    }
    return payload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, "Invalid or expired tracking token");
  }
}

// ---- Parcel views (data-minimized) ----

/** Unverified public view: logistics only, zero personal data. */
export function buildPublicTrackingView(parcel) {
  return {
    trackingId: parcel.trackingId,
    currentStatus: parcel.currentStatus,
    slaStatus: parcel.slaStatus,
    serviceType: parcel.serviceType,
    originDistrict: parcel.originDistrict,
    destinationDistrict: parcel.destinationDistrict,
    expectedDeliveryAt: parcel.expectedDeliveryAt || null,
    actualDeliveredAt: parcel.actualDeliveredAt || null,
    createdAt: parcel.createdAt,
    updatedAt: parcel.updatedAt,
  };
}

/** Verified view: adds lifecycle timeline, operator identity and consent state. No phone numbers. */
export async function buildVerifiedTrackingView(parcel, { matchedRole = null } = {}) {
  const [operator, events] = await Promise.all([
    Operator.findById(parcel.operatorId).select("code name tradingName").lean(),
    ParcelEvent.find({ parcelId: parcel._id })
      .select("eventType eventTime location notes source")
      .sort({ eventTime: 1, createdAt: 1 })
      .lean(),
  ]);
  return {
    ...buildPublicTrackingView(parcel),
    operator: operator
      ? { code: operator.code, name: operator.tradingName || operator.name }
      : null,
    // Only the verified side's name is revealed (data minimization).
    receiverName: matchedRole === "receiver" ? parcel.receiverName : undefined,
    senderName: matchedRole === "sender" ? parcel.senderName : undefined,
    notificationConsent: Boolean(parcel.notificationConsent),
    weightBand: parcel.weightBand,
    verifiedAs: matchedRole,
    events: events.map((eventItem) => ({
      eventType: eventItem.eventType,
      eventTime: eventItem.eventTime,
      location: eventItem.location || null,
      notes: eventItem.notes || null,
      source: eventItem.source,
    })),
    rating: parcel.rating ?? null,
  };
}


