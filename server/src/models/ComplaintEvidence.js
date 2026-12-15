import mongoose from "mongoose";

const complaintEvidenceSchema = new mongoose.Schema(
  {
    complaintId: { type: mongoose.Schema.Types.ObjectId, ref: "Complaint", required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 0 },
    storagePath: { type: String, required: true },
    sha256: { type: String },
    uploadedById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const ComplaintEvidence = mongoose.model("ComplaintEvidence", complaintEvidenceSchema);
