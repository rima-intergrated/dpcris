import { Complaint } from "../models/Complaint.js";
import { Parcel } from "../models/Parcel.js";
import { ParcelEvent } from "../models/ParcelEvent.js";
import { ComplaintEvidence } from "../models/ComplaintEvidence.js";
import { ComplaintMessage } from "../models/ComplaintMessage.js";
import { ApiError } from "../utils/ApiError.js";
import { tenantFilterFrom } from "../middleware/authorize.js";
import { normalizePhoneKey } from "./tracking.service.js";

/**
 * Consumer-owned complaint access (Layer 4 mobile app):
 * a CONSUMER may only reach complaints lodged from their own phone number.
 * Cross-owner access hides as 404.
 */
export async function getComplaintForConsumer(complaintId, user) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) throw new ApiError(404, "Complaint not found");
  const ownPhone = normalizePhoneKey(user?.phone);
  const complaintPhone = normalizePhoneKey(complaint.complainantPhone);
  if (!ownPhone || ownPhone !== complaintPhone) {
    throw new ApiError(404, "Complaint not found");
  }
  return complaint;
}

/** Tenant-scoped complaint lookup (cross-tenant reads hide as 404). */
export async function getComplaintForTenant(complaintId, tenant) {
  const filter = { _id: complaintId, ...tenantFilterFrom(tenant) };
  const complaint = await Complaint.findOne(filter);
  if (!complaint) throw new ApiError(404, "Complaint not found");
  return complaint;
}

/** Pure evidence-pack builder (JSON export, audited by caller). */
export function buildEvidencePack({ complaint, parcel = null, events = [], evidence = [], messages = [], exportedBy = null, exportedAt = new Date() }) {
  const plain = (doc) => {
    if (!doc) return null;
    return typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  };
  return {
    pack: "DPCRIS_COMPLAINT_EVIDENCE_PACK",
    version: 1,
    exportedAt: exportedAt instanceof Date ? exportedAt.toISOString() : exportedAt,
    exportedBy: exportedBy
      ? { id: String(exportedBy._id || ""), email: exportedBy.email || null, role: exportedBy.role || null }
      : null,
    complaint: plain(complaint),
    parcel: plain(parcel),
    lifecycleEvents: events.map(plain),
    evidence: evidence.map((evidenceItem) => {
      const item = plain(evidenceItem) || {};
      // Internal storage path is not part of the evidentiary pack.
      delete item.storagePath;
      return item;
    }),
    messages: messages.map(plain),
  };
}

/** Collect related records and build the complaint evidence pack. */
export async function collectEvidencePack(complaint, { exportedBy = null } = {}) {
  const [parcel, evidence, messages] = await Promise.all([
    complaint.parcelId ? Parcel.findById(complaint.parcelId) : Promise.resolve(null),
    ComplaintEvidence.find({ complaintId: complaint._id }).sort({ createdAt: 1 }),
    ComplaintMessage.find({ complaintId: complaint._id }).sort({ createdAt: 1 }),
  ]);
  const events = parcel
    ? await ParcelEvent.find({ parcelId: parcel._id }).sort({ eventTime: 1, createdAt: 1 })
    : [];
  return buildEvidencePack({ complaint, parcel, events, evidence, messages, exportedBy });
}


