import mongoose from "mongoose";

/**
 * Identity-verification challenges for public parcel tracking (Layer 4).
 * One active 6-digit OTP per (trackingId, phoneHash); only hashes are stored.
 * Documents expire via TTL index shortly after expiry.
 */
const trackingOtpSchema = new mongoose.Schema(
  {
    trackingId: { type: String, required: true, trim: true, uppercase: true, index: true },
    phoneHash: { type: String, required: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

trackingOtpSchema.index({ trackingId: 1, phoneHash: 1 }, { unique: true });
trackingOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 600, sparse: true });

export const TrackingOtp = mongoose.model("TrackingOtp", trackingOtpSchema);
