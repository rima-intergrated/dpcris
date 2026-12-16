import mongoose from "mongoose";
import {
  INGEST_SOURCE_VALUES,
  LICENSE_STATUS_VALUES,
  PARCEL_STATUS,
  PARCEL_STATUS_VALUES,
  SERVICE_TYPE_VALUES,
  SLA_STATUS,
  SLA_STATUS_VALUES,
} from "../utils/constants.js";

const parcelSchema = new mongoose.Schema(
  {
    trackingId: { type: String, required: true, unique: true, trim: true },
    qrPayload: { type: String, required: true, unique: true, trim: true },

    // Tenant / operator
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    operatorLicenseStatusSnapshot: { type: String, enum: LICENSE_STATUS_VALUES, required: true },
    operatorLicenseNumberSnapshot: { type: String, required: true, trim: true },

    // Route & service
    origin: { type: String, required: true, trim: true },
    originDistrict: { type: String, required: true, trim: true },
    destination: { type: String, required: true, trim: true },
    destinationDistrict: { type: String, required: true, trim: true },
    serviceType: { type: String, enum: SERVICE_TYPE_VALUES, required: true },
    weightBand: { type: String, required: true, trim: true }, // e.g. "0-1kg"
    weightKg: { type: Number, min: 0 },

    // Tariff / revenue
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: "Tariff", default: null },
    declaredValueMwk: { type: Number, min: 0 },
    appliedTariffMwk: { type: Number, required: true, min: 0 },
    regulatoryFeeMwk: { type: Number, required: true, min: 0 },
    revenueBalanceMwk: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "MWK" },

    // Sender / receiver (PII - minimized; subject to retention/anonymization)
    senderName: { type: String, required: true, trim: true },
    senderPhone: { type: String, required: true, trim: true },
    senderEmail: { type: String, trim: true, lowercase: true },
    senderAddress: { type: String, trim: true },
    receiverName: { type: String, required: true, trim: true },
    receiverPhone: { type: String, required: true, trim: true },
    receiverEmail: { type: String, trim: true, lowercase: true },
    receiverAddress: { type: String, trim: true },

    // Consent (Data Protection Act, 2024)
    notificationConsent: { type: Boolean, default: false },
    consentCapturedAt: { type: Date },
    consentSource: { type: String, trim: true }, // FIELD_APP / WEB / API
    consentEvidence: { type: String, trim: true },

    // Status / SLA
    currentStatus: { type: String, enum: PARCEL_STATUS_VALUES, default: PARCEL_STATUS.REGISTERED, index: true },
    slaStatus: { type: String, enum: SLA_STATUS_VALUES, default: SLA_STATUS.UNKNOWN, index: true },
    expectedDeliveryAt: { type: Date },
    actualDeliveredAt: { type: Date },
    delayedReason: { type: String, trim: true },

    // Post-delivery consumer satisfaction (Layer 4, via verified tracking)
    rating: { type: Number, min: 1, max: 5 },
    ratingComment: { type: String, trim: true },

    // Capture metadata
    source: { type: String, enum: INGEST_SOURCE_VALUES, default: "FIELD_APP" },
    createdById: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Offline issuance provenance (server-side attribution only; never printed on labels)
    idAllocationId: { type: mongoose.Schema.Types.ObjectId, ref: "SequenceAllocation", default: null, index: true },
    captureDeviceId: { type: String, trim: true },
    idempotencyKey: { type: String, trim: true }, // scoped unique with operator
    anonymizedAt: { type: Date },
  },
  { timestamps: true }
);

parcelSchema.index({ operatorId: 1, createdAt: -1 });
parcelSchema.index({ destinationDistrict: 1 });
parcelSchema.index({ createdAt: -1 });
// Dedupe for offline/sync retries: only enforce uniqueness when key is present.
parcelSchema.index(
  { operatorId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

export const Parcel = mongoose.model("Parcel", parcelSchema);
