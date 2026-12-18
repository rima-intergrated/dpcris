import { Operator } from "../models/Operator.js";
import { OperatorApplication } from "../models/OperatorApplication.js";
import { nextSequence } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { APP_NOTIFICATION_TYPES, AUDIT_ACTIONS, OPERATOR_APPLICATION_STATUS } from "../utils/constants.js";
import { generateOperatorApplicationRef } from "../utils/helpers.js";
import { toPublicUser } from "../services/auth.service.js";
import { dispatchOperatorApplicationNotification } from "../services/notification.service.js";
import { convertOperatorApplication } from "../services/operatorApplication.service.js";
import { recordAudit } from "../services/audit.service.js";
import { notifyMacraUsers, notifySafely } from "../services/appNotification.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

const TERMINAL_STATUSES = [OPERATOR_APPLICATION_STATUS.REJECTED, OPERATOR_APPLICATION_STATUS.CONVERTED];
const ALLOWED_TRANSITIONS = {
  [OPERATOR_APPLICATION_STATUS.SUBMITTED]: [
    OPERATOR_APPLICATION_STATUS.UNDER_REVIEW,
    OPERATOR_APPLICATION_STATUS.APPROVED,
    OPERATOR_APPLICATION_STATUS.REJECTED,
  ],
  [OPERATOR_APPLICATION_STATUS.UNDER_REVIEW]: [OPERATOR_APPLICATION_STATUS.APPROVED, OPERATOR_APPLICATION_STATUS.REJECTED],
  [OPERATOR_APPLICATION_STATUS.APPROVED]: [],
  [OPERATOR_APPLICATION_STATUS.REJECTED]: [],
  [OPERATOR_APPLICATION_STATUS.CONVERTED]: [],
};

function conflict(message, code) {
  const err = new ApiError(409, message);
  err.code = code;
  return err;
}

async function assertNoDuplicateLicense(licenseNumber) {
  if (!licenseNumber) return;
  const [operator, pendingApplication] = await Promise.all([
    Operator.findOne({ licenseNumber }),
    OperatorApplication.findOne({
      licenseNumber,
      status: { $nin: TERMINAL_STATUSES },
    }),
  ]);
  if (operator || pendingApplication) {
    throw conflict("An operator or pending application with this license number already exists", "LICENSE_NUMBER_ALREADY_EXISTS");
  }
}

/** Public intake: anyone may apply; this creates NO tenant and NO login. */
export const submitOperatorApplication = asyncHandler(async (req, res) => {
  await assertNoDuplicateLicense(req.body.licenseNumber || undefined);

  const sequenceNumber = await nextSequence("operator-application");
  const application = await OperatorApplication.create({
    reference: generateOperatorApplicationRef(sequenceNumber),
    name: req.body.name,
    tradingName: req.body.tradingName || undefined,
    proposedCode: req.body.proposedCode ? String(req.body.proposedCode).toUpperCase() : undefined,
    licenseNumber: req.body.licenseNumber || undefined,
    contactName: req.body.contactName,
    contactEmail: req.body.contactEmail.toLowerCase(),
    contactPhone: req.body.contactPhone,
    district: req.body.district || undefined,
    address: req.body.address || undefined,
    licensingReference: req.body.licensingReference || undefined,
    notes: req.body.notes || undefined,
    declarationAccepted: true,
  });

  await dispatchOperatorApplicationNotification(application);
  await recordAudit({
    req,
    actorType: "SYSTEM",
    actorLabel: "PUBLIC_OPERATOR_APPLICATION",
    action: AUDIT_ACTIONS.OPERATOR_APPLICATION_SUBMITTED,
    entityType: "OperatorApplication",
    entityId: String(application._id),
    summary: `Operator application ${application.reference} submitted by ${application.contactEmail}`,
    after: { reference: application.reference, name: application.name, status: application.status },
  });

  await notifySafely(
    notifyMacraUsers({
      type: APP_NOTIFICATION_TYPES.APPLICATION,
      title: `New operator application ${application.reference}`,
      body: `${application.name} applied${application.district ? ` in ${application.district}` : ""}`,
      link: "/operator-applications",
      entityType: "OperatorApplication",
      entityId: application._id,
    })
  );

  res.status(201).json({
    application: {
      reference: application.reference,
      status: application.status,
      name: application.name,
      submittedAt: application.createdAt,
    },
    message: "Application received. Save your reference number to track its status.",
  });
});

/** Public status check: reference + the email used to apply must both match. */
export const trackOperatorApplication = asyncHandler(async (req, res) => {
  const application = await OperatorApplication.findOne({
    reference: String(req.query.reference).trim().toUpperCase(),
    contactEmail: String(req.query.email).trim().toLowerCase(),
  }).lean();
  if (!application) throw new ApiError(404, "No application found for that reference and email");
  res.json({
    application: {
      reference: application.reference,
      status: application.status,
      name: application.name,
      decisionReason: application.decisionReason || null,
      submittedAt: application.createdAt,
      reviewedAt: application.reviewedAt || null,
      converted: application.status === OPERATOR_APPLICATION_STATUS.CONVERTED,
    },
  });
});

export const listOperatorApplications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const [items, total] = await Promise.all([
    OperatorApplication.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    OperatorApplication.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getOperatorApplication = asyncHandler(async (req, res) => {
  const application = await OperatorApplication.findById(req.params.id).lean();
  if (!application) throw new ApiError(404, "Operator application not found");
  res.json({ application });
});

/** Officer review transitions. Approval is not licensing-by-itself: conversion is a separate MACRA_ADMIN step. */
export const updateOperatorApplicationStatus = asyncHandler(async (req, res) => {
  const application = await OperatorApplication.findById(req.params.id);
  if (!application) throw new ApiError(404, "Operator application not found");
  const nextStatus = req.body.status;
  if (!ALLOWED_TRANSITIONS[application.status]?.includes(nextStatus)) {
    throw conflict(`Application in status ${application.status} cannot move to ${nextStatus}`, "INVALID_APPLICATION_TRANSITION");
  }
  if (nextStatus === OPERATOR_APPLICATION_STATUS.REJECTED && !String(req.body.decisionReason || "").trim()) {
    throw new ApiError(400, "A decision reason is required when rejecting an application");
  }

  const before = { status: application.status };
  application.status = nextStatus;
  application.reviewedById = req.user._id;
  application.reviewedAt = new Date();
  if (req.body.decisionReason !== undefined) application.decisionReason = String(req.body.decisionReason).trim() || undefined;
  await application.save();

  await dispatchOperatorApplicationNotification(application);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.OPERATOR_APPLICATION_UPDATED,
    entityType: "OperatorApplication",
    entityId: String(application._id),
    summary: `Application ${application.reference} ${before.status} -> ${nextStatus}`,
    before,
    after: { status: nextStatus, decisionReason: application.decisionReason || null },
  });

  res.json({ application });
});

/** MACRA_ADMIN: approved application -> Operator tenant + invited first admin. */
export const convertOperatorApplicationEndpoint = asyncHandler(async (req, res) => {
  const application = await OperatorApplication.findById(req.params.id);
  if (!application) throw new ApiError(404, "Operator application not found");
  const { operator, adminUser, issued, application: converted } = await convertOperatorApplication({
    application,
    data: req.body,
    actorUserId: req.user._id,
    req,
  });
  res.status(201).json({
    application: converted,
    operator,
    operatorAdmin: toPublicUser(adminUser),
    inviteLink: issued.link,
    inviteExpiresAt: issued.expiresAt,
  });
});
