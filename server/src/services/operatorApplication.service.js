import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Operator } from "../models/Operator.js";
import { OperatorApplication } from "../models/OperatorApplication.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { AUDIT_ACTIONS, LICENSE_STATUS, OPERATOR_APPLICATION_STATUS, USER_ROLES, USER_STATUS } from "../utils/constants.js";
import { issueInviteLink } from "./accountToken.service.js";
import { dispatchAccountLinkNotification, dispatchOperatorApplicationNotification } from "./notification.service.js";
import { recordAudit } from "./audit.service.js";

const hashPassword = (plain) => bcrypt.hash(plain, 10);

function conflict(message, code) {
  const err = new ApiError(409, message);
  err.code = code;
  return err;
}

/**
 * Convert an APPROVED application into a live tenant: creates the Operator
 * plus its first OPERATOR_ADMIN (PENDING, invite link issued) and marks the
 * application CONVERTED. All duplicate checks run before any record is
 * created. MACRA_ADMIN-only at the route layer (OPERATORS_CREATE).
 */
export async function convertOperatorApplication({ application, data, actorUserId = null, req = null }) {
  if (application.status === OPERATOR_APPLICATION_STATUS.CONVERTED) {
    throw conflict("This application has already been converted to an operator", "APPLICATION_ALREADY_CONVERTED");
  }
  if (application.status !== OPERATOR_APPLICATION_STATUS.APPROVED) {
    throw conflict("Only APPROVED applications can be converted to an operator", "APPLICATION_NOT_APPROVED");
  }

  const code = String(data.code).toUpperCase();
  const licenseNumber = String(data.licenseNumber).trim();
  const licenseStatus = data.licenseStatus || LICENSE_STATUS.PENDING;
  if (licenseStatus === LICENSE_STATUS.VALID && !data.licenseExpiresAt) {
    throw new ApiError(400, "licenseExpiresAt is required when licenseStatus is VALID");
  }
  const adminEmail = String(data.adminEmail).toLowerCase();

  const [operatorClash, adminClash] = await Promise.all([
    Operator.findOne({ $or: [{ code }, { licenseNumber }] }),
    User.findOne({ email: adminEmail }),
  ]);
  if (operatorClash) throw conflict("Operator code or license number already exists", "OPERATOR_ALREADY_EXISTS");
  if (adminClash) throw conflict("An account with the first-admin email already exists", "USER_ALREADY_EXISTS");

  const operator = await Operator.create({
    code,
    name: data.name || application.name,
    tradingName: data.tradingName || application.tradingName,
    licenseNumber,
    licenseStatus,
    licenseIssuedAt: data.licenseIssuedAt || undefined,
    licenseExpiresAt: data.licenseExpiresAt || undefined,
    contactEmail: data.contactEmail || application.contactEmail,
    contactPhone: data.contactPhone || application.contactPhone,
    district: data.district || application.district,
    address: data.address || application.address,
  });

  const adminUser = await User.create({
    fullName: data.adminFullName,
    email: adminEmail,
    phone: data.adminPhone || application.contactPhone,
    passwordHash: await hashPassword(crypto.randomBytes(32).toString("hex")),
    role: USER_ROLES.OPERATOR_ADMIN,
    status: USER_STATUS.PENDING,
    operatorId: operator._id,
  });

  const issued = await issueInviteLink(adminUser, req);
  await dispatchAccountLinkNotification({ user: adminUser, link: issued.link, kind: "invite", expiresAt: issued.expiresAt });

  application.status = OPERATOR_APPLICATION_STATUS.CONVERTED;
  application.convertedOperatorId = operator._id;
  application.convertedAt = new Date();
  await application.save();
  await dispatchOperatorApplicationNotification(application);

  await recordAudit({
    req,
    actorUserId,
    operatorId: operator._id,
    action: AUDIT_ACTIONS.OPERATOR_CREATED,
    entityType: "Operator",
    entityId: String(operator._id),
    summary: `Created operator ${operator.code} (${operator.name}) from application ${application.reference}`,
    after: { code: operator.code, licenseNumber: operator.licenseNumber, licenseStatus: operator.licenseStatus },
    metadata: { applicationReference: application.reference },
  });
  await recordAudit({
    req,
    actorUserId,
    operatorId: operator._id,
    action: AUDIT_ACTIONS.OPERATOR_APPLICATION_CONVERTED,
    entityType: "OperatorApplication",
    entityId: String(application._id),
    summary: `Application ${application.reference} converted to operator ${operator.code} (first admin ${adminUser.email} invited)`,
    after: { operatorId: String(operator._id), code: operator.code },
  });

  return { operator, adminUser, issued, application };
}

// Re-exported for route-level transition checks in the controller.
export { OperatorApplication };
