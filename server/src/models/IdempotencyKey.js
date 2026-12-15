import mongoose from "mongoose";

/**
 * Idempotency store for offline-first sync and API ingestion retries.
 * Scoped by operator + scope + key to prevent duplicate records.
 */
const idempotencyKeySchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    key: { type: String, required: true, trim: true },
    scope: { type: String, required: true, trim: true }, // e.g. "parcel.create", "parcel.event"
    requestHash: { type: String, trim: true },
    responseStatus: { type: Number },
    responseBody: { type: mongoose.Schema.Types.Mixed },
    expiresAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

idempotencyKeySchema.index({ operatorId: 1, scope: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });

export const IdempotencyKey = mongoose.model("IdempotencyKey", idempotencyKeySchema);
