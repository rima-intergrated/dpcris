import mongoose from "mongoose";
import { USER_ROLE_VALUES, USER_ROLES, USER_STATUS } from "../utils/constants.js";

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    fullName: { type: String, required: true, trim: true },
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
