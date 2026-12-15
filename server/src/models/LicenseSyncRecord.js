import mongoose from "mongoose";
import { LICENSE_STATUS_VALUES } from "../utils/constants.js";

const licenseSyncRecordSchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    source: { type: String, default: "MOCK_MACRA_LICENSING", trim: true },
    previousStatus: { type: String, enum: LICENSE_STATUS_VALUES, default: null },
    newStatus: { type: String, enum: LICENSE_STATUS_VALUES, required: true },
    licenseNumber: { type: String, required: true, trim: true },
    syncedAt: { type: Date, default: Date.now },
    payload: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

licenseSyncRecordSchema.index({ operatorId: 1, syncedAt: -1 });

export const LicenseSyncRecord = mongoose.model("LicenseSyncRecord", licenseSyncRecordSchema);
