import { Router } from "express";
import { validate } from "../middleware/validate.js";
import { publicTrackingLimiter } from "../middleware/rateLimits.js";
import { requireTrackingToken } from "../middleware/trackingAuth.js";
import {
  consentValidators,
  parcelRatingValidators,
  requestOtpValidators,
  trackingIdParam,
  verifyOtpValidators,
} from "../validators/tracking.validators.js";
import {
  getPublicTracking,
  getVerifiedTracking,
  rateParcelByTracking,
  requestOtp,
  updateTrackingConsent,
  verifyOtp,
} from "../controllers/tracking.controller.js";

const router = Router();
router.use(publicTrackingLimiter);

router.get("/:trackingId/public", trackingIdParam, validate, getPublicTracking);
router.post("/:trackingId/request-otp", requestOtpValidators, validate, requestOtp);
router.post("/:trackingId/verify-otp", verifyOtpValidators, validate, verifyOtp);
router.get("/:trackingId", trackingIdParam, validate, requireTrackingToken, getVerifiedTracking);
router.patch("/:trackingId/consent", consentValidators, validate, requireTrackingToken, updateTrackingConsent);
router.post("/:trackingId/rating", parcelRatingValidators, validate, requireTrackingToken, rateParcelByTracking);

export default router;
