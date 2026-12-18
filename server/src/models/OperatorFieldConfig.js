import mongoose from "mongoose";

/**
 * Per-operator configurable field capture options (branches, service types,
 * weight bands). Absence of a document means the code defaults apply
 * (see fieldConfig.service.js). Managed from the field-agent app.
 */
const operatorFieldConfigSchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, unique: true, index: true },
    branches: [
      {
        _id: false,
        name: { type: String, required: true, trim: true },
        district: { type: String, trim: true, default: "" },
      },
    ],
    serviceTypes: { type: [String], default: [] },
    weightBands: { type: [String], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export const OperatorFieldConfig = mongoose.model("OperatorFieldConfig", operatorFieldConfigSchema);
