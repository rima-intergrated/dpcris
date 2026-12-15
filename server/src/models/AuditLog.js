import mongoose from "mongoose";
import { ACTOR_TYPE_VALUES, AUDIT_ACTION_VALUES } from "../utils/constants.js";

/**
 * Immutable audit log. Write-only by convention; mutation hooks block updates/deletes.
 */
const auditLogSchema = new mongoose.Schema(
  {
    occurredAt: { type: Date, default: Date.now, required: true, index: true },
    actorType: { type: String, enum: ACTOR_TYPE_VALUES, required: true },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    actorLabel: { type: String, trim: true }, // system job name / api client name
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    action: { type: String, enum: AUDIT_ACTION_VALUES, required: true, index: true },
    entityType: { type: String, trim: true },
    entityId: { type: String, trim: true },
    severity: { type: String, enum: ["INFO", "WARN", "CRITICAL"], default: "INFO" },
    ipAddress: { type: String, trim: true },
    userAgent: { type: String, trim: true },
    requestId: { type: String, trim: true },
    summary: { type: String, required: true, trim: true },
    snapshotBefore: { type: mongoose.Schema.Types.Mixed },
    snapshotAfter: { type: mongoose.Schema.Types.Mixed },
    auditMetadata: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ operatorId: 1, occurredAt: -1 });
auditLogSchema.index({ actorUserId: 1, occurredAt: -1 });
auditLogSchema.index({ action: 1, occurredAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1 });

function blockMutation(next) {
  next(new Error("AuditLog is immutable and cannot be modified or deleted"));
}
auditLogSchema.pre("updateOne", blockMutation);
auditLogSchema.pre("updateMany", blockMutation);
auditLogSchema.pre("findOneAndUpdate", blockMutation);
auditLogSchema.pre("findOneAndDelete", blockMutation);
auditLogSchema.pre("deleteOne", blockMutation);
auditLogSchema.pre("deleteMany", blockMutation);

export const AuditLog = mongoose.model("AuditLog", auditLogSchema);
