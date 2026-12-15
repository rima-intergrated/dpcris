import mongoose from "mongoose";

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g. "parcel:MW-MPS", "complaint"
    sequenceNumber: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Counter = mongoose.model("Counter", counterSchema);

export async function nextSequence(name, { session } = {}) {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { sequenceNumber: 1 } },
    { new: true, upsert: true, session }
  );
  return doc.sequenceNumber;
}
