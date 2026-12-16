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

/**
 * Atomically reserve a contiguous block of `size` sequence numbers.
 * Returns the inclusive range so offline devices can issue final tracking
 * IDs from their block without colliding with any other issuer.
 */
export async function nextSequenceBlock(name, size, { session } = {}) {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { sequenceNumber: size } },
    { new: true, upsert: true, session }
  );
  return {
    startSequence: doc.sequenceNumber - size + 1,
    endSequence: doc.sequenceNumber,
  };
}
