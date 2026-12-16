import mongoose from "mongoose";

/**
 * A contiguous block of tracking-ID sequence numbers reserved server-side
 * for one user/device (offline issuance). Parcels created with a
 * client-issued tracking ID must fall inside an allocation owned by the
 * creating user - see parcel.service.js.
 */
const sequenceAllocationSchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    operatorCode: { type: String, required: true, uppercase: true, trim: true },
    year: { type: Number, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    deviceId: { type: String, required: true, trim: true },
    startSequence: { type: Number, required: true },
    endSequence: { type: Number, required: true },
    isRevoked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

sequenceAllocationSchema.index({ operatorId: 1, userId: 1, deviceId: 1, startSequence: 1 });

export const SequenceAllocation = mongoose.model("SequenceAllocation", sequenceAllocationSchema);
