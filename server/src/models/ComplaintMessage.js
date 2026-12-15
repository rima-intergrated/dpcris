import mongoose from "mongoose";

const complaintMessageSchema = new mongoose.Schema(
  {
    complaintId: { type: mongoose.Schema.Types.ObjectId, ref: "Complaint", required: true, index: true },
    authorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    authorRole: { type: String, trim: true },
    message: { type: String, required: true, trim: true },
    isInternal: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

complaintMessageSchema.index({ complaintId: 1, createdAt: 1 });

export const ComplaintMessage = mongoose.model("ComplaintMessage", complaintMessageSchema);
