import mongoose from "mongoose";
import { SERVICE_TYPE_VALUES } from "../utils/constants.js";

const tariffSchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true }, // null = MACRA default/regulatory reference
    name: { type: String, required: true, trim: true },
    serviceType: { type: String, enum: SERVICE_TYPE_VALUES, required: true },
    originZone: { type: String, required: true, trim: true, default: "*" },
    destinationZone: { type: String, required: true, trim: true, default: "*" },
    weightBand: { type: String, required: true, trim: true }, // e.g. "0-1kg"
    currency: { type: String, default: "MWK" },
    basePriceMwk: { type: Number, required: true, min: 0 },
    regulatoryFeeMwk: { type: Number, required: true, min: 0 },
    regulatoryFeePct: { type: Number, min: 0, max: 100 },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    createdById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

tariffSchema.index({ operatorId: 1, serviceType: 1, isActive: 1 });
tariffSchema.index({ effectiveFrom: 1, effectiveTo: 1 });

export const Tariff = mongoose.model("Tariff", tariffSchema);
