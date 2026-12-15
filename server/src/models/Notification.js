import mongoose from "mongoose";
import { NOTIFICATION_CHANNEL_VALUES, NOTIFICATION_STATUS, NOTIFICATION_STATUS_VALUES } from "../utils/constants.js";

const notificationSchema = new mongoose.Schema(
  {
    parcelId: { type: mongoose.Schema.Types.ObjectId, ref: "Parcel", default: null, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    channel: { type: String, enum: NOTIFICATION_CHANNEL_VALUES, required: true },
    recipient: { type: String, required: true, trim: true },
    templateKey: { type: String, required: true, trim: true }, // e.g. PARCEL_ARRIVED
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: NOTIFICATION_STATUS_VALUES, default: NOTIFICATION_STATUS.PENDING, index: true },
    consentChecked: { type: Boolean, default: false },
    providerRef: { type: String, trim: true },
    errorMessage: { type: String, trim: true },
    sentAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ status: 1, createdAt: -1 });

export const Notification = mongoose.model("Notification", notificationSchema);
