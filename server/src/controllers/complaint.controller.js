import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { Complaint } from "../models/Complaint.js";
import { ComplaintEvidence } from "../models/ComplaintEvidence.js";
import { ComplaintMessage } from "../models/ComplaintMessage.js";
import { Parcel } from "../models/Parcel.js";
import { nextSequence } from "../models/Counter.js";
import { escapeRegExp, generateComplaintRef } from "../utils/helpers.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, COMPLAINT_STATUS } from "../utils/constants.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { recordAudit } from "../services/audit.service.js";
import { APP_NOTIFICATION_TYPES } from "../utils/constants.js";
import { notifyMacraUsers, notifyOperatorAdmins, notifySafely } from "../services/appNotification.service.js";
import {
  collectEvidencePack,
  getComplaintForConsumer,
  getComplaintForTenant,
} from "../services/complaint.service.js";
import { findParcelByTrackingId, normalizePhoneKey } from "../services/tracking.service.js";

/** MACRA/operator -> tenant lookup; CONSUMER -> own-phone lookup. */
async function resolveComplaintAccess(req, id) {
  if (req.user?.role === "CONSUMER") return getComplaintForConsumer(id, req.user);
  return getComplaintForTenant(id, req.tenant);
}

const populateComplaint = (query) =>
  query
    .populate("parcelId", "trackingId currentStatus slaStatus originDistrict destinationDistrict serviceType appliedTariffMwk regulatoryFeeMwk")
    .populate("operatorId", "code name licenseStatus");

function complaintTenantFilter(req) {
  // MACRA: global (enforceTenantScope may narrow via ?operatorId=).
  // Operator principals: own tenant only (tenantFilter throws otherwise).
  return tenantFilter(req);
}

export const listComplaints = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...complaintTenantFilter(req) };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.search) {
    const searchPattern = { $regex: escapeRegExp(req.query.search), $options: "i" };
    filter.$or = [{ referenceNo: searchPattern }, { complainantName: searchPattern }, { complainantPhone: req.query.search }];
  }

  const [items, total] = await Promise.all([
    populateComplaint(Complaint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)).lean(),
    Complaint.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getComplaint = asyncHandler(async (req, res) => {
  const base = await resolveComplaintAccess(req, req.params.id);
  const complaint = await populateComplaint(Complaint.findById(base._id)).lean();
  const [evidence, messages] = await Promise.all([
    ComplaintEvidence.find({ complaintId: complaint._id }).sort({ createdAt: 1 }).lean(),
    ComplaintMessage.find({ complaintId: complaint._id }).sort({ createdAt: 1 }).lean(),
  ]);
  res.json({ complaint, evidence, messages });
});

export const createComplaint = asyncHandler(async (req, res) => {
  let parcel = null;
  if (req.body.trackingId) {
    parcel = await findParcelByTrackingId(req.body.trackingId);
    if (!parcel) throw new ApiError(404, "Parcel referenced by trackingId was not found");
  } else if (req.body.parcelId) {
    parcel = await Parcel.findById(req.body.parcelId);
    if (!parcel) throw new ApiError(404, "Parcel not found");
  }

  let operatorId = parcel?.operatorId || null;
  if (!operatorId) {
    if (isMacraRole(req.user.role) && req.body.operatorId) operatorId = req.body.operatorId;
    else if (req.user.operatorId) operatorId = req.user.operatorId;
    else if (req.body.operatorId && req.user.role === "CONSUMER") operatorId = req.body.operatorId;
  }

  const sequenceNumber = await nextSequence("complaint");
  const complaint = await Complaint.create({
    referenceNo: generateComplaintRef(sequenceNumber),
    parcelId: parcel?._id || null,
    operatorId,
    complainantName: req.body.complainantName,
    complainantPhone: req.body.complainantPhone,
    complainantEmail: req.body.complainantEmail || undefined,
    category: req.body.category,
    description: req.body.description,
  });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_CREATED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Complaint ${complaint.referenceNo} lodged (${complaint.category})${parcel ? ` for parcel ${parcel.trackingId}` : ""}`,
    after: { referenceNo: complaint.referenceNo, category: complaint.category, status: complaint.status },
  });

  const complaintNotifyArgs = {
    type: APP_NOTIFICATION_TYPES.COMPLAINT,
    title: `New complaint ${complaint.referenceNo}`,
    body: `${complaint.category}: ${complaint.description}`,
    link: "/complaints",
    entityType: "Complaint",
    entityId: complaint._id,
    operatorId: complaint.operatorId,
    excludeUserId: req.user._id,
  };
  await notifySafely(notifyMacraUsers(complaintNotifyArgs));
  await notifySafely(notifyOperatorAdmins(complaint.operatorId, complaintNotifyArgs));

  const populated = await populateComplaint(Complaint.findById(complaint._id)).lean();
  res.status(201).json({ complaint: populated });
});

export const updateComplaint = asyncHandler(async (req, res) => {
  const complaint = await getComplaintForTenant(req.params.id, req.tenant);
  const before = { status: complaint.status };
  if (req.body.status !== undefined) complaint.status = req.body.status;
  if (req.body.resolutionNotes !== undefined) complaint.resolutionNotes = req.body.resolutionNotes;
  if (complaint.status === COMPLAINT_STATUS.RESOLVED && !complaint.resolvedAt) {
    complaint.resolvedAt = new Date();
  }
  if (complaint.status !== COMPLAINT_STATUS.RESOLVED) complaint.resolvedAt = undefined;
  await complaint.save();

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_UPDATED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Complaint ${complaint.referenceNo} updated: ${before.status} -> ${complaint.status}`,
    before,
    after: { status: complaint.status, resolutionNotes: complaint.resolutionNotes || null },
  });

  // Notify the other side: MACRA updates alert the operator's admins and vice versa.
  const updateNotifyArgs = {
    type: APP_NOTIFICATION_TYPES.COMPLAINT,
    title: `Complaint ${complaint.referenceNo} ${complaint.status === COMPLAINT_STATUS.RESOLVED ? "resolved" : "updated"}`,
    body: complaint.resolutionNotes || `Status changed ${before.status} -> ${complaint.status}`,
    link: "/complaints",
    entityType: "Complaint",
    entityId: complaint._id,
    operatorId: complaint.operatorId,
    excludeUserId: req.user._id,
  };
  if (isMacraRole(req.user.role)) {
    await notifySafely(notifyOperatorAdmins(complaint.operatorId, updateNotifyArgs));
  } else {
    await notifySafely(notifyMacraUsers(updateNotifyArgs));
  }

  const populated = await populateComplaint(Complaint.findById(complaint._id)).lean();
  res.json({ complaint: populated });
});

export const addComplaintMessage = asyncHandler(async (req, res) => {
  const complaint = await getComplaintForTenant(req.params.id, req.tenant);
  const message = await ComplaintMessage.create({
    complaintId: complaint._id,
    authorUserId: req.user._id,
    authorRole: req.user.role,
    message: req.body.message,
    isInternal: Boolean(req.body.isInternal),
  });
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_UPDATED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Message added to complaint ${complaint.referenceNo}${message.isInternal ? " (internal)" : ""}`,
  });
  res.status(201).json({ message });
});

function sanitizeFileName(name) {
  return String(name || "evidence")
    .replace(/[^\w.\-]+/g, "_")
    .slice(0, 120);
}

export const uploadComplaintEvidence = asyncHandler(async (req, res) => {
  const complaint = await resolveComplaintAccess(req, req.params.id);
  if (!req.file) throw new ApiError(400, "An evidence file upload (field: file) is required");

  const dir = path.resolve(env.uploadDir, "complaints", String(complaint._id));
  await fs.mkdir(dir, { recursive: true });
  const storedName = `${Date.now()}-${sanitizeFileName(req.file.originalname)}`;
  const absolute = path.join(dir, storedName);
  await fs.writeFile(absolute, req.file.buffer);
  const sha256 = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

  const evidence = await ComplaintEvidence.create({
    complaintId: complaint._id,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    storagePath: path.relative(path.resolve(env.uploadDir), absolute).split(path.sep).join("/"),
    sha256,
    uploadedById: req.user._id,
  });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_UPDATED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Evidence "${evidence.fileName}" uploaded to complaint ${complaint.referenceNo}`,
    after: { evidenceId: String(evidence._id), fileName: evidence.fileName, sha256 },
  });

  const evidenceNotifyArgs = {
    type: APP_NOTIFICATION_TYPES.COMPLAINT,
    title: `Evidence added to complaint ${complaint.referenceNo}`,
    body: evidence.fileName,
    link: "/complaints",
    entityType: "Complaint",
    entityId: complaint._id,
    operatorId: complaint.operatorId,
    excludeUserId: req.user._id,
  };
  await notifySafely(notifyMacraUsers(evidenceNotifyArgs));
  await notifySafely(notifyOperatorAdmins(complaint.operatorId, evidenceNotifyArgs));

  res.status(201).json({ evidence: { ...evidence.toObject(), storagePath: undefined } });
});

export const downloadComplaintEvidence = asyncHandler(async (req, res) => {
  const complaint = await resolveComplaintAccess(req, req.params.id);
  const evidence = await ComplaintEvidence.findOne({
    _id: req.params.evidenceId,
    complaintId: complaint._id,
  });
  if (!evidence) throw new ApiError(404, "Evidence record not found");

  const uploadsRoot = path.resolve(env.uploadDir);
  const absolute = path.resolve(uploadsRoot, evidence.storagePath);
  if (!absolute.startsWith(uploadsRoot)) throw new ApiError(400, "Invalid evidence path");

  try {
    await fs.access(absolute);
  } catch {
    throw new ApiError(404, "Evidence file is not available on the server");
  }

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_EVIDENCE_EXPORTED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Evidence file "${evidence.fileName}" downloaded for complaint ${complaint.referenceNo}`,
    metadata: { evidenceId: String(evidence._id) },
  });

  res.download(absolute, sanitizeFileName(evidence.fileName));
});

export const exportEvidencePack = asyncHandler(async (req, res) => {
  const complaint = await getComplaintForTenant(req.params.id, req.tenant);
  const pack = await collectEvidencePack(complaint, { exportedBy: req.user });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_EVIDENCE_EXPORTED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Evidence pack exported for complaint ${complaint.referenceNo} by ${req.user.email}`,
    metadata: { evidenceCount: pack.evidence.length, messagesCount: pack.messages.length },
  });

  const filename = `evidence-pack-${complaint.referenceNo}.json`;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(JSON.stringify(pack, null, 2));
});

/** GET /complaints/mine Ã¢â‚¬â€ consumer's own complaints (matched by account phone). */
export const listMyComplaints = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const ownKey = normalizePhoneKey(req.user.phone);
  if (!ownKey) throw new ApiError(400, "Your consumer account has no phone number on file");
  // Phone formats vary (spaces/+265/0Ã¢â‚¬Â¦): filter in JS over the candidate set is
  // avoided by normalizing on read for this prototype-scale endpoint.
  const candidates = await Complaint.find({}).sort({ createdAt: -1 }).lean();
  const mine = candidates.filter((c) => normalizePhoneKey(c.complainantPhone) === ownKey);
  const total = mine.length;
  const items = mine.slice(skip, skip + limit);
  const populated = await populateComplaint(
    Complaint.find({ _id: { $in: items.map((i) => i._id) } })
  ).lean();
  const order = new Map(items.map((c, idx) => [String(c._id), idx]));
  populated.sort((a, b) => (order.get(String(a._id)) ?? 0) - (order.get(String(b._id)) ?? 0));
  paginatedResponse(res, { items: populated, total, page, limit });
});

/** POST /complaints/:id/rating Ã¢â‚¬â€ post-delivery satisfaction (owning consumer or MACRA/operator). */
export const rateComplaint = asyncHandler(async (req, res) => {
  const complaint = await resolveComplaintAccess(req, req.params.id);
  complaint.rating = req.body.rating;
  complaint.ratingComment = req.body.comment || undefined;
  await complaint.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.COMPLAINT_UPDATED,
    entityType: "Complaint",
    entityId: complaint.referenceNo,
    operatorId: complaint.operatorId,
    summary: `Complaint ${complaint.referenceNo} rated ${req.body.rating}/5`,
    after: { rating: complaint.rating },
  });
  res.json({ complaint: { _id: complaint._id, referenceNo: complaint.referenceNo, rating: complaint.rating, ratingComment: complaint.ratingComment || null } });
});


