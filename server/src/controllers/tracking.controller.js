import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS } from "../utils/constants.js";
import { recordAudit } from "../services/audit.service.js";
import {
  buildPublicTrackingView,
  buildVerifiedTrackingView,
  findParcelByTrackingId,
  issueTrackingOtp,
  matchPhoneRole,
  signTrackingToken,
  TRACKING_TOKEN_TTL,
  verifyTrackingOtp,
} from "../services/tracking.service.js";

async function parcelOr404(trackingId) {
  const parcel = await findParcelByTrackingId(trackingId);
  if (!parcel) throw new ApiError(404, "Parcel not found");
  return parcel;
}

function assertTokenMatchesParcel(req, parcel) {
  if (req.tracking?.trackingId && req.tracking.trackingId !== parcel.trackingId) {
    throw new ApiError(403, "Tracking token does not belong to this parcel");
  }
}

/** GET /tracking/:trackingId/public — logistics-only, no personal data. */
export const getPublicTracking = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  res.json(buildPublicTrackingView(parcel));
});

/** POST /tracking/:trackingId/request-otp { phone } */
export const requestOtp = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  const role = matchPhoneRole(parcel, req.body.phone);
  if (!role) {
    const err = new ApiError(400, "Phone number does not match this parcel's records");
    err.code = "PHONE_MISMATCH";
    throw err;
  }
  const issued = await issueTrackingOtp(parcel, req.body.phone);
  await recordAudit({
    req,
    actorType: "SYSTEM",
    actorLabel: "tracking-otp",
    operatorId: parcel.operatorId,
    action: AUDIT_ACTIONS.SYSTEM,
    entityType: "Parcel",
    entityId: parcel.trackingId,
    summary: `Tracking OTP issued for parcel ${parcel.trackingId} (phone verified as ${role})`,
  });
  res.json({
    otpRequired: true,
    trackingId: parcel.trackingId,
    expiresAt: issued.expiresAt,
    message: "A 6-digit verification code has been sent to the phone number on file (simulated SMS).",
    ...(issued.devCode ? { devCode: issued.devCode } : {}),
  });
});

/** POST /tracking/:trackingId/verify-otp { phone, code } */
export const verifyOtp = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  const role = matchPhoneRole(parcel, req.body.phone);
  if (!role) {
    const err = new ApiError(400, "Phone number does not match this parcel's records");
    err.code = "PHONE_MISMATCH";
    throw err;
  }
  await verifyTrackingOtp(parcel, req.body.phone, req.body.code);
  const view = await buildVerifiedTrackingView(parcel, { matchedRole: role });
  await recordAudit({
    req,
    actorType: "SYSTEM",
    actorLabel: "tracking-otp",
    operatorId: parcel.operatorId,
    action: AUDIT_ACTIONS.SYSTEM,
    entityType: "Parcel",
    entityId: parcel.trackingId,
    summary: `Tracking identity verified for parcel ${parcel.trackingId} (as ${role})`,
  });
  res.json({
    trackingToken: signTrackingToken(parcel),
    expiresIn: TRACKING_TOKEN_TTL,
    parcel: view,
  });
});

/** GET /tracking/:trackingId — verified view (tracking token required). */
export const getVerifiedTracking = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  assertTokenMatchesParcel(req, parcel);
  const view = await buildVerifiedTrackingView(parcel, {
    matchedRole: req.tracking?.verifiedRole || null,
  });
  res.json(view);
});

/** PATCH /tracking/:trackingId/consent { notificationConsent } */
export const updateTrackingConsent = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  assertTokenMatchesParcel(req, parcel);
  const before = { notificationConsent: parcel.notificationConsent };
  parcel.notificationConsent = req.body.notificationConsent === true || req.body.notificationConsent === "true";
  parcel.consentCapturedAt = new Date();
  parcel.consentSource = "CONSUMER_APP";
  parcel.consentEvidence = "tracking-consent-toggle";
  await parcel.save();

  await recordAudit({
    req,
    actorType: "SYSTEM",
    actorLabel: "consumer-tracking",
    operatorId: parcel.operatorId,
    action: AUDIT_ACTIONS.CONSENT_UPDATED,
    entityType: "Parcel",
    entityId: parcel.trackingId,
    summary: `Notification consent for parcel ${parcel.trackingId} set to ${parcel.notificationConsent} by consumer`,
    before,
    after: { notificationConsent: parcel.notificationConsent },
  });

  res.json({
    trackingId: parcel.trackingId,
    notificationConsent: parcel.notificationConsent,
    consentCapturedAt: parcel.consentCapturedAt,
  });
});

/** POST /tracking/:trackingId/rating { rating, comment } */
export const rateParcelByTracking = asyncHandler(async (req, res) => {
  const parcel = await parcelOr404(req.params.trackingId);
  assertTokenMatchesParcel(req, parcel);
  parcel.rating = req.body.rating;
  parcel.ratingComment = req.body.comment || undefined;
  await parcel.save();

  await recordAudit({
    req,
    actorType: "SYSTEM",
    actorLabel: "consumer-tracking",
    operatorId: parcel.operatorId,
    action: AUDIT_ACTIONS.SYSTEM,
    entityType: "Parcel",
    entityId: parcel.trackingId,
    summary: `Consumer rated parcel ${parcel.trackingId} ${req.body.rating}/5`,
    after: { rating: req.body.rating },
  });

  res.json({ trackingId: parcel.trackingId, rating: parcel.rating, ratingComment: parcel.ratingComment || null });
});
