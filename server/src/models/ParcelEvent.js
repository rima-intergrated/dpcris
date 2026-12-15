import mongoose from "mongoose";
import { ACTOR_TYPE_VALUES, INGEST_SOURCE_VALUES, PARCEL_STATUS_VALUES } from "../utils/constants.js";

/**
 * Immutable lifecycle event log.
 * Application code must only create events; updates/deletes are blocked.
 */
const parcelEventSchema = new mongoose.Schema(
  {
    parcelId: { type: mongoose.Schema.Types.ObjectId, ref: "Parcel", required: true, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true }, // denormalized for tenant scoping
    eventType: { type: String, enum: PARCEL_STATUS_VALUES, required: true, index: true },
    eventTime: { type: Date, default: Date.now, required: true },
    recordedAt: { type: Date, default: Date.now, required: true },
    location: { type: String, trim: true },
    notes: { type: String, trim: true },
    source: { type: String, enum: INGEST_SOURCE_VALUES, default: "FIELD_APP" },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    actorType: { type: String, enum: ACTOR_TYPE_VALUES, default: "USER" },
    idempotencyKey: { type: String, trim: true },
    eventMetadata: { type: mongoose.Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // append-only
  }
);

parcelEventSchema.index({ parcelId: 1, eventTime: 1 });
parcelEventSchema.index({ operatorId: 1, eventTime: -1 });
parcelEventSchema.index(
  { parcelId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

// Immutability guards
function blockMutation(next) {
  next(new Error("ParcelEvent is immutable and cannot be modified or deleted"));
}
parcelEventSchema.pre("updateOne", blockMutation);
parcelEventSchema.pre("updateMany", blockMutation);
parcelEventSchema.pre("findOneAndUpdate", blockMutation);
parcelEventSchema.pre("findOneAndDelete", blockMutation);
parcelEventSchema.pre("deleteOne", blockMutation);
parcelEventSchema.pre("deleteMany", blockMutation);

export const ParcelEvent = mongoose.model("ParcelEvent", parcelEventSchema);
