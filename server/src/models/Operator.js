import mongoose from "mongoose";
import { LICENSE_STATUS_VALUES, LICENSE_STATUS } from "../utils/constants.js";

const operatorSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    tradingName: { type: String, trim: true },
    licenseNumber: { type: String, required: true, unique: true, trim: true },
    licenseStatus: { type: String, enum: LICENSE_STATUS_VALUES, default: LICENSE_STATUS.PENDING, index: true },
    licenseIssuedAt: { type: Date },
    licenseExpiresAt: { type: Date },
    contactEmail: { type: String, trim: true, lowercase: true },
    contactPhone: { type: String, trim: true },
    address: { type: String, trim: true },
    district: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    lastLicenseSyncAt: { type: Date },
    lastLicenseSyncSource: { type: String, trim: true },
  },
  { timestamps: true }
);

operatorSchema.index({ name: 1 });

export const Operator = mongoose.model("Operator", operatorSchema);
