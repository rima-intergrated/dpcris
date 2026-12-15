import { ApiError } from "../utils/ApiError.js";
import { verifyTrackingToken } from "../services/tracking.service.js";

/** Require a parcel-scoped tracking token (issued after OTP verification). */
export function requireTrackingToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    const raw =
      (scheme === "Bearer" ? token : null) || req.headers["x-tracking-token"] || req.query?.trackingToken;
    if (!raw) return next(new ApiError(401, "Verified tracking token is required"));
    req.tracking = verifyTrackingToken(raw);
    next();
  } catch (err) {
    next(err);
  }
}
