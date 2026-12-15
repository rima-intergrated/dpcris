import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, USER_ROLES, USER_STATUS } from "../utils/constants.js";
import { env } from "../config/env.js";
import { decodeToken } from "../middleware/auth.js";
import {
  buildTokenResponse,
  issueMfaChallenge,
  requiresMfa,
  toPublicUser,
  verifyMfaCode,
} from "../services/auth.service.js";
import { recordAudit } from "../services/audit.service.js";

const hashPassword = (plain) => bcrypt.hash(plain, 10);

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select("+mfaCodeHash +mfaCodeExpiresAt");
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    await recordAudit({
      req,
      actorType: "USER",
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      summary: `Failed login attempt for ${email}`,
    });
    throw new ApiError(401, "Invalid email or password");
  }
  if (user.status !== USER_STATUS.ACTIVE) {
    throw new ApiError(403, "Account is not active");
  }

  user.lastLoginAt = new Date();
  user.lastLoginIp = req.ip;
  await user.save();

  // MFA simulation: MACRA officers/admins must step up before a session issues.
  if (requiresMfa(user)) {
    const challenge = await issueMfaChallenge(user);
    await recordAudit({
      req,
      actorUserId: user._id,
      operatorId: user.operatorId,
      action: AUDIT_ACTIONS.MFA_CHALLENGE,
      entityType: "User",
      entityId: String(user._id),
      summary: `MFA challenge issued for ${user.email}`,
    });
    return res.json({
      mfaRequired: true,
      userId: String(user._id),
      email: user.email,
      message: "Enter the 6-digit MFA code sent to your registered device (simulated).",
      expiresAt: challenge.expiresAt,
      ...(challenge.devCode ? { devCode: challenge.devCode } : {}),
    });
  }

  await recordAudit({
    req,
    actorUserId: user._id,
    operatorId: user.operatorId,
    action: AUDIT_ACTIONS.LOGIN,
    entityType: "User",
    entityId: String(user._id),
    summary: `User ${user.email} (${user.role}) logged in`,
  });

  res.json(buildTokenResponse(user, { mfaVerified: !requiresMfa(user) }));
});

export const verifyMfa = asyncHandler(async (req, res) => {
  const { email, userId, code } = req.body;
  const filter = userId ? { _id: userId } : { email: String(email || "").toLowerCase() };
  const user = await User.findOne(filter).select("+mfaCodeHash +mfaCodeExpiresAt");
  if (!user) throw new ApiError(404, "User not found");

  const result = await verifyMfaCode(user, code);
  if (!result.ok) {
    await recordAudit({
      req,
      actorUserId: user._id,
      operatorId: user.operatorId,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: "User",
      entityId: String(user._id),
      summary: `MFA verification failed for ${user.email}: ${result.reason}`,
    });
    throw new ApiError(401, result.reason);
  }

  await recordAudit({
    req,
    actorUserId: user._id,
    operatorId: user.operatorId,
    action: AUDIT_ACTIONS.MFA_VERIFIED,
    entityType: "User",
    entityId: String(user._id),
    summary: `MFA verified for ${user.email}`,
  });
  await recordAudit({
    req,
    actorUserId: user._id,
    operatorId: user.operatorId,
    action: AUDIT_ACTIONS.LOGIN,
    entityType: "User",
    entityId: String(user._id),
    summary: `User ${user.email} (${user.role}) logged in via MFA`,
  });

  res.json(buildTokenResponse(user, { mfaVerified: true }));
});

export const refreshToken = asyncHandler(async (req, res) => {
  const { refreshToken: token } = req.body;
  let payload;
  try {
    payload = decodeToken(token);
  } catch {
    throw new ApiError(401, "Invalid or expired refresh token");
  }
  if (payload.type !== "refresh") throw new ApiError(401, "Invalid token type");
  const user = await User.findById(payload.sub);
  if (!user || user.status !== USER_STATUS.ACTIVE) throw new ApiError(401, "Invalid or inactive account");
  res.json(buildTokenResponse(user, { mfaVerified: Boolean(payload.mfaVerified) }));
});

export const registerConsumer = asyncHandler(async (req, res) => {
  const { fullName, email, phone, password } = req.body;
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, "An account with this email already exists");
  const user = await User.create({
    fullName,
    email: email.toLowerCase(),
    phone,
    passwordHash: await hashPassword(password),
    role: USER_ROLES.CONSUMER,
    status: USER_STATUS.ACTIVE,
  });
  await recordAudit({
    req,
    actorUserId: user._id,
    action: AUDIT_ACTIONS.USER_CREATED,
    entityType: "User",
    entityId: String(user._id),
    summary: `Consumer ${user.email} registered`,
  });
  res.status(201).json({ user: toPublicUser(user), ...buildTokenResponse(user) });
});

export const me = asyncHandler(async (req, res) => {
  res.json({ user: toPublicUser(req.user) });
});

export const logout = asyncHandler(async (req, res) => {
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.LOGOUT,
    entityType: "User",
    entityId: String(req.user._id),
    summary: `User ${req.user.email} logged out`,
  });
  res.json({ ok: true });
});

// Re-export for route wiring convenience / tests
export { jwt, env };

