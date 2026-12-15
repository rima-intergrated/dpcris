import mongoose from "mongoose";
import { SERVICE_TYPE_VALUES } from "../utils/constants.js";

const serviceStandardRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true }, // null = national default
    serviceType: { type: String, enum: SERVICE_TYPE_VALUES, required: true },
    originZone: { type: String, default: "*", trim: true },
    destinationZone: { type: String, default: "*", trim: true },
    maxTransitHours: { type: Number, required: true, min: 1 },
    atRiskThresholdPct: { type: Number, default: 80, min: 1, max: 100 },
    isActive: { type: Boolean, default: true },
    // No-code configurable metadata for rule engine
    ruleConfig: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

serviceStandardRuleSchema.index({ operatorId: 1, serviceType: 1, isActive: 1 });

export const ServiceStandardRule = mongoose.model("ServiceStandardRule", serviceStandardRuleSchema);
