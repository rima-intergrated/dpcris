import mongoose from "mongoose";
import { OPERATOR_APPLICATION_STATUS, OPERATOR_APPLICATION_STATUS_VALUES } from "../utils/constants.js";

/**
 * A public application from a company seeking to operate as a licensed
 * postal/courier operator. This is intentionally NOT the Operator tenant:
 * approval means "verified enough to convert"; only MACRA_ADMIN conversion
 * (or direct registration) creates the tenant + first operator admin.
 */
const operatorApplicationSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, trim: true, index: true }, // APP-YYYY-NNNNNN
    status: { type: String, enum: OPERATOR_APPLICATION_STATUS_VALUES, default: OPERATOR_APPLICATION_STATUS.SUBMITTED, index: true },
    name: { type: String, required: true, trim: true },
    tradingName: { type: String, trim: true },
    proposedCode: { type: String, trim: true, uppercase: true },
    licenseNumber: { type: String, trim: true, index: true }, // existing/applied-for licence, if any
    contactName: { type: String, required: true, trim: true },
    contactEmail: { type: String, required: true, trim: true, lowercase: true, index: true },
    contactPhone: { type: String, required: true, trim: true },
    district: { type: String, trim: true },
    address: { type: String, trim: true },
    licensingReference: { type: String, trim: true }, // reference from MACRA's licensing process, if any
    notes: { type: String, trim: true },
    declarationAccepted: { type: Boolean, required: true },
    decisionReason: { type: String, trim: true },
    reviewedById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date },
    convertedOperatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    convertedAt: { type: Date },
  },
  { timestamps: true }
);

export const OperatorApplication = mongoose.model("OperatorApplication", operatorApplicationSchema);
