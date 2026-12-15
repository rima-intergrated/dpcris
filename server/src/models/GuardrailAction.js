import mongoose from "mongoose";

/**
 * Explainable AI/Rule-engine guardrail actions (Layer 5).
 * Records automated decisions with human-readable reasoning and supports human override.
 */
const guardrailActionSchema = new mongoose.Schema(
  {
    parcelId: { type: mongoose.Schema.Types.ObjectId, ref: "Parcel", default: null, index: true },
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", default: null, index: true },
    ruleKey: { type: String, required: true, trim: true }, // e.g. SLA_MINOR_DELAY_TRACE
    severity: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], required: true },
    status: { type: String, enum: ["TRIGGERED", "OVERRIDDEN", "RESOLVED"], default: "TRIGGERED", index: true },
    triggerReason: { type: String, required: true, trim: true }, // human-readable, required
    triggerSnapshot: { type: mongoose.Schema.Types.Mixed },
    actionTaken: { type: String, required: true, trim: true },
    aiMode: { type: String, enum: ["RULE_ENGINE", "LLM_ASSISTED"], default: "RULE_ENGINE" },
    humanOverride: { type: Boolean, default: false },
    overrideReason: { type: String, trim: true },
    overriddenById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    overriddenAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);

guardrailActionSchema.index({ operatorId: 1, createdAt: -1 });
guardrailActionSchema.index({ status: 1, severity: 1 });

export const GuardrailAction = mongoose.model("GuardrailAction", guardrailActionSchema);
