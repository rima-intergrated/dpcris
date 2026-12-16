import mongoose from "mongoose";
import { USER_ROLE_VALUES, USER_ROLES, USER_STATUS } from "../utils/constants.js";

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    fullName: { type: String, required: true, trim: true },
    // Stable non-personal staff code for operator staff (e.g. "MPS-AG-014").
    // Shown on devices/dashboards for attribution; never encoded in parcel IDs.
    staffCode: { type: String, trim: true, uppercase: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: USER_ROLE_VALUES, required: true, index: true },
    status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    // MFA (simulated for MACRA officers/admins per spec)
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false }, // never exposed by default
    mfaCodeHash: { type: String, select: false },
    mfaCodeExpiresAt: { type: Date, select: false },
    lastLoginAt: { type: Date },
    lastLoginIp: { type: String },
    // Invite / password-reset links: only SHA-256 hashes are stored (select:false),
    // single-use (cleared on consumption), overwritten when a new link is issued.
    inviteTokenHash: { type: String, select: false },
    inviteExpiresAt: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    passwordSetAt: { type: Date },
    // Bumped on password reset completion; JWTs carry the version they were
    // issued with, so a reset revokes all pre-reset sessions immediately.
    tokenVersion: { type: Number, default: 0 },
    // Consumer identity verification support (minimized/hashed)
    nationalIdHash: { type: String, select: false },
  },
  { timestamps: true }
);

// Enforce operator tenancy for operator-scoped roles
userSchema.pre("validate", function (next) {
  const operatorScoped = [USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT];
  if (operatorScoped.includes(this.role) && !this.operatorId) {
    return next(new Error("operatorId is required for operator-scoped roles"));
  }
  if ([USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER].includes(this.role)) {
    this.operatorId = null;
  }
  next();
});

export const User = mongoose.model("User", userSchema);
