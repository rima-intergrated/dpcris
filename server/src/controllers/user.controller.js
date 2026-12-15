import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, USER_ROLES } from "../utils/constants.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { toPublicUser } from "../services/auth.service.js";
import { recordAudit } from "../services/audit.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

const hashPassword = (plain) => bcrypt.hash(plain, 10);

function assertCanManageUser(req, target, patch = {}) {
  const actor = req.user;
  if (isMacraRole(actor.role)) return true;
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
    if (resultingRole && [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER].includes(resultingRole)) {
      throw new ApiError(403, "Operator admins cannot create MACRA accounts");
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
  const { fullName, email, phone, password, role, mfaEnabled } = req.body;
  let { operatorId } = req.body;

  if (req.user.role === USER_ROLES.OPERATOR_ADMIN) {
    if (role && [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN].includes(role) && role !== USER_ROLES.FIELD_AGENT) {
      // Operator admins may only provision field agents (and consumers) in-tenant.
      if (role !== USER_ROLES.CONSUMER) {
        throw new ApiError(403, "Operator admins may only create FIELD_AGENT or CONSUMER accounts");
      }
    }
    operatorId = req.user.operatorId;
  }
  if ([USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT].includes(role) && !operatorId) {
    throw new ApiError(400, "operatorId is required for operator-scoped roles");
  }
  if ([USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER].includes(role)) operatorId = null;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, "An account with this email already exists");

  const user = await User.create({
    fullName,
    email: email.toLowerCase(),
    phone,
    passwordHash: await hashPassword(password),
    role,
    operatorId: operatorId || null,
    mfaEnabled: Boolean(mfaEnabled),
  });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: "User",
    entityId: String(user._id),
    operatorId: user.operatorId,
    summary: `Created user ${user.email} (${user.role})`,
    after: { email: user.email, role: user.role, operatorId: user.operatorId ? String(user.operatorId) : null },
  });

  res.status(201).json({ user: toPublicUser(user) });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  assertCanManageUser(req, user, req.body);

  const before = { role: user.role, status: user.status, operatorId: user.operatorId ? String(user.operatorId) : null };
  const allowed = ["fullName", "phone", "role", "operatorId", "status", "mfaEnabled"];
  for (const key of allowed) {
    if (req.body[key] !== undefined) user[key] = req.body[key];
  }
  if (req.body.password) user.passwordHash = await hashPassword(req.body.password);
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



