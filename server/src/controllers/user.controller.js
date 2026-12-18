import bcrypt from "bcryptjs";
import crypto from "crypto";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, USER_ROLES, USER_STATUS } from "../utils/constants.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { toPublicUser } from "../services/auth.service.js";
import { issueInviteLink, issuePasswordResetLink } from "../services/accountToken.service.js";
import { dispatchAccountLinkNotification } from "../services/notification.service.js";
import { recordAudit } from "../services/audit.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

const hashPassword = (plain) => bcrypt.hash(plain, 10);

function assertCanManageUser(req, target, patch = {}) {
  const actor = req.user;
  if (actor.role === USER_ROLES.MACRA_ADMIN) return true;
  if (actor.role === USER_ROLES.MACRA_OFFICER) {
    // Officers administer operator accounts, never MACRA accounts.
    if (target && isMacraRole(target.role)) {
      throw new ApiError(403, "MACRA officers cannot manage MACRA accounts");
    }
    if (patch.role && isMacraRole(patch.role)) {
      throw new ApiError(403, "MACRA officers cannot create MACRA accounts");
    }
    return true;
  }
  if (actor.role === USER_ROLES.OPERATOR_ADMIN) {
    // Operator admins manage only their own tenant, and may not create/promote MACRA roles.
    const targetOperatorId = patch.operatorId ?? target?.operatorId ?? actor.operatorId;
    if (targetOperatorId && String(targetOperatorId) !== String(actor.operatorId)) {
      throw new ApiError(403, "Cannot manage users outside your operator tenant");
    }
    if (target && String(target.operatorId) !== String(actor.operatorId)) {
      throw new ApiError(403, "Cannot manage users outside your operator tenant");
    }
    const resultingRole = patch.role ?? target?.role;
    if (resultingRole && isMacraRole(resultingRole)) {
      throw new ApiError(403, "Operator admins cannot create MACRA accounts");
    }
    if (resultingRole && resultingRole !== USER_ROLES.FIELD_AGENT) {
      throw new ApiError(403, "Operator admins may only manage FIELD_AGENT accounts in their tenant");
    }
    return true;
  }
  throw new ApiError(403, "Forbidden: insufficient role");
}

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (!isMacraRole(req.user.role)) {
    Object.assign(filter, tenantFilter(req));
  } else if (req.query.operatorId) {
    filter.operatorId = req.query.operatorId;
  }
  if (req.query.role) filter.role = req.query.role;
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  paginatedResponse(res, { items: items.map(toPublicUser), total, page, limit });
});

export const createUser = asyncHandler(async (req, res) => {
  const { fullName, email, phone, role, mfaEnabled, staffCode } = req.body;
  let { operatorId } = req.body;

  if (req.user.role === USER_ROLES.OPERATOR_ADMIN) {
    // Operator admins provision only their own field agents; tenant is forced.
    // (Consumers self-register; MACRA accounts are created by MACRA_ADMIN.)
    if (role !== USER_ROLES.FIELD_AGENT) {
      throw new ApiError(403, "Operator admins may only create FIELD_AGENT accounts");
    }
    operatorId = req.user.operatorId;
  }
  if (req.user.role === USER_ROLES.MACRA_OFFICER && isMacraRole(role)) {
    throw new ApiError(403, "MACRA officers cannot create MACRA accounts");
  }
  if ([USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT].includes(role) && !operatorId) {
    throw new ApiError(400, "operatorId is required for operator-scoped roles");
  }
  if ([USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER].includes(role)) operatorId = null;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, "An account with this email already exists");

  // No admin-chosen password: the account starts PENDING with an unusable
  // placeholder hash and only becomes ACTIVE when the user sets their own
  // password via the single-use invite link returned (once) below.
  const user = await User.create({
    fullName,
    staffCode: staffCode ? String(staffCode).toUpperCase() : undefined,
    email: email.toLowerCase(),
    phone,
    passwordHash: await hashPassword(crypto.randomBytes(32).toString("hex")),
    role,
    status: USER_STATUS.PENDING,
    operatorId: operatorId || null,
    mfaEnabled: Boolean(mfaEnabled),
  });

  const issued = await issueInviteLink(user, req);
  await dispatchAccountLinkNotification({ user, link: issued.link, kind: "invite", expiresAt: issued.expiresAt });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Created user ${user.email} (${user.role}) and issued an invite link`,
    after: { email: user.email, role: user.role, status: user.status, operatorId: user.operatorId ? String(user.operatorId) : null },
  });

  res.status(201).json({ user: toPublicUser(user), inviteLink: issued.link, inviteExpiresAt: issued.expiresAt });
});

/** Re-issue an invite link for a PENDING user (supersedes the previous link). */
export const resendInvite = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, {});
  if (user.status !== USER_STATUS.PENDING) {
    throw new ApiError(400, "Invite links can only be resent to users who have not activated their account");
  }
  const issued = await issueInviteLink(user, req);
  await dispatchAccountLinkNotification({ user, link: issued.link, kind: "invite", expiresAt: issued.expiresAt });
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_INVITED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Invite link resent to ${user.email}`,
    after: { inviteExpiresAt: issued.expiresAt },
  });
  res.json({ user: toPublicUser(user), inviteLink: issued.link, inviteExpiresAt: issued.expiresAt });
});

/** Generate a password-reset link for an existing user (admin-mediated sharing). */
export const createPasswordResetLink = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, {});
  if (user.status === USER_STATUS.DISABLED) {
    throw new ApiError(400, "Cannot issue a password reset link for a disabled account");
  }
  const issued = await issuePasswordResetLink(user, req);
  await dispatchAccountLinkNotification({ user, link: issued.link, kind: "reset", expiresAt: issued.expiresAt });
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Password reset link generated for ${user.email} by an administrator`,
    after: { resetExpiresAt: issued.expiresAt },
  });
  res.json({ user: toPublicUser(user), resetLink: issued.link, resetExpiresAt: issued.expiresAt });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, req.body);

  if (user.status === USER_STATUS.PENDING && req.body.status === USER_STATUS.ACTIVE) {
    throw new ApiError(400, "This user has not set a password yet. Resend the invite link instead of activating directly.");
  }
  const before = { role: user.role, status: user.status, operatorId: user.operatorId ? String(user.operatorId) : null };
  const allowed = ["fullName", "staffCode", "phone", "role", "operatorId", "status", "mfaEnabled"];
  for (const key of allowed) {
    if (req.body[key] !== undefined) user[key] = req.body[key];
  }
  if (user.staffCode) user.staffCode = String(user.staffCode).toUpperCase();
  // Passwords are never set here - only via invite/reset links (see accountToken.service).
  // MACRA accounts must never carry a tenant binding.
  if ([USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER].includes(user.role)) user.operatorId = null;
  await user.save();

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_UPDATED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Updated user ${user.email}`,
    before,
    after: { role: user.role, status: user.status, operatorId: user.operatorId ? String(user.operatorId) : null },
  });

  res.json({ user: toPublicUser(user) });
});

export const suspendUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, {});
  const before = { status: user.status };
  user.status = "SUSPENDED";
  await user.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_SUSPENDED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    severity: "WARN",
    summary: `Suspended user ${user.email}`,
    before,
    after: { status: user.status },
  });
  res.json({ user: toPublicUser(user) });
});

export const reactivateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, {});
  if (user.status === USER_STATUS.PENDING) {
    throw new ApiError(400, "This user has not accepted their invite yet. Resend the invite link instead.");
  }
  const before = { status: user.status };
  user.status = "ACTIVE";
  await user.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_REACTIVATED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Reactivated user ${user.email}`,
    before,
    after: { status: user.status },
  });
  res.json({ user: toPublicUser(user) });
});



