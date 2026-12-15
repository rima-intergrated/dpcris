import mongoose from "mongoose";

const apiClientSchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    name: { type: String, required: true, trim: true },
    keyHash: { type: String, required: true, unique: true },
    keyPrefix: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    lastUsedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { timestamps: true }
);

apiClientSchema.index({ operatorId: 1, isActive: 1 });

export const ApiClient = mongoose.model("ApiClient", apiClientSchema);
