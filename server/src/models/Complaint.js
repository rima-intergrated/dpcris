import mongoose from "mongoose";
import { COMPLAINT_CATEGORY_VALUES, COMPLAINT_STATUS, COMPLAINT_STATUS_VALUES } from "../utils/constants.js";

const complaintSchema = new mongoose.Schema(
  {
    referenceNo: { type: String, required: true, unique: true, trim: true },
    parcelId: { type: mongoose.Schema.Types.ObjectId, ref: "Parcel", default: null, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    complainantName: { type: String, required: true, trim: true },
    complainantPhone: { type: String, required: true, trim: true },
    complainantEmail: { type: String, trim: true, lowercase: true },
    category: { type: String, enum: COMPLAINT_CATEGORY_VALUES, required: true },
    description: { type: String, required: true, trim: true },
    status: { type: String, enum: COMPLAINT_STATUS_VALUES, default: COMPLAINT_STATUS.OPEN, index: true },
    resolutionNotes: { type: String, trim: true },
    rating: { type: Number, min: 1, max: 5 },
    ratingComment: { type: String, trim: true },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

complaintSchema.index({ operatorId: 1, status: 1 });
complaintSchema.index({ status: 1, createdAt: -1 });

export const Complaint = mongoose.model("Complaint", complaintSchema);
