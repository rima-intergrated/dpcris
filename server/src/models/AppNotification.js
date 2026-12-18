import mongoose from "mongoose";
import { APP_NOTIFICATION_TYPE_VALUES } from "../utils/constants.js";

/**
 * In-app (bell/panel) notification for a specific web user — separate from
 * the Notification model, which logs outbound SMS/WhatsApp/email dispatches.
 * One document per recipient; readAt null = unread.
 */
const appNotificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    type: { type: String, enum: APP_NOTIFICATION_TYPE_VALUES, required: true, index: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, trim: true, default: "" },
    link: { type: String, trim: true, default: null }, // internal web path, e.g. /complaints
    entityType: { type: String, trim: true, default: null },
    entityId: { type: String, trim: true, default: null },
    readAt: { type: Date, default: null, index: true },
  },
  { timestamps: true }
);

appNotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });

export const AppNotification = mongoose.model("AppNotification", appNotificationSchema);
