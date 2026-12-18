import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, TOKEN_AUDIENCES, USER_ROLES, USER_STATUS } from "../utils/constants.js";
import { env } from "../config/env.js";
import { decodeToken } from "../middleware/auth.js";
import {
  buildTokenResponse,
  issueMfaChallenge,
  requiresMfa,
  resolveAudience,
  toPublicUser,
  verifyMfaCode,
} from "../services/auth.service.js";

function audienceOr403(user, requestedAudience) {
  const { audience, error } = resolveAudience(user, requestedAudience);
  if (error) {
    const err = new ApiError(403, error);
    err.code = "AUDIENCE_MISMATCH";
    throw err;
  }
  return audience;
}
import { recordAudit } from "../services/audit.service.js";
import { clearAccountTokens, issuePasswordResetLink } from "../services/accountToken.service.js";
import { dispatchAccountLinkNotification } from "../services/notification.service.js";
import { getEffectivePermissions } from "../services/rolePermissions.service.js";
import { sha256Hash } from "../utils/helpers.js";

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
  const audience = audienceOr403(user, req.body.audience);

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
      audience,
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

  res.json(await buildTokenResponse(user, { mfaVerified: !requiresMfa(user), audience }));
});

export const verifyMfa = asyncHandler(async (req, res) => {
  const { email, userId, code } = req.body;
  const filter = userId ? { _id: userId } : { email: String(email || "").toLowerCase() };
  const user = await User.findOne(filter).select("+mfaCodeHash +mfaCodeExpiresAt");
  if (!user) throw new ApiError(404, "User not found");
  const audience = audienceOr403(user, req.body.audience);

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

  res.json(await buildTokenResponse(user, { mfaVerified: true, audience }));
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
  res.json(await buildTokenResponse(user, { mfaVerified: Boolean(payload.mfaVerified), audience: payload.aud || undefined }));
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
  res.status(201).json({ user: toPublicUser(user), ...(await buildTokenResponse(user, { audience: TOKEN_AUDIENCES.CONSUMER })) });
});

function invalidAccountLink() {
  const err = new ApiError(400, "This link is invalid or has expired. Please request a new link.");
  err.code = "ACCOUNT_LINK_INVALID";
  return err;
}

/**
 * Shared invite-acceptance / password-reset completion.
 * Token is looked up by SHA-256 hash and purpose-bound field, must be
 * unexpired, and is cleared on use (single-use). Completing a reset bumps
 * tokenVersion, revoking every session issued before it.
 */
async function consumeAccountLink(req, res, kind) {
  const isInvite = kind === "invite";
  const tokenHash = sha256Hash(String(req.body.token || "").trim());
  const filter = isInvite ? { inviteTokenHash: tokenHash } : { passwordResetTokenHash: tokenHash };
  const select = isInvite ? "+inviteTokenHash +inviteExpiresAt" : "+passwordResetTokenHash +passwordResetExpiresAt";
  const user = await User.findOne(filter).select(select);
  const expiresAt = isInvite ? user?.inviteExpiresAt : user?.passwordResetExpiresAt;
  if (!user || !expiresAt || expiresAt.getTime() < Date.now()) throw invalidAccountLink();
  if (isInvite && user.status !== USER_STATUS.PENDING) throw invalidAccountLink();
  if (!isInvite && user.status === USER_STATUS.DISABLED) throw invalidAccountLink();

  user.passwordHash = await hashPassword(req.body.password);
  user.passwordSetAt = new Date();
  clearAccountTokens(user);
  user.mfaCodeHash = undefined;
  user.mfaCodeExpiresAt = undefined;
  if (isInvite || user.status === USER_STATUS.PENDING) user.status = USER_STATUS.ACTIVE;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordAudit({
    req,
    actorUserId: user._id,
    operatorId: user.operatorId,
    action: isInvite ? AUDIT_ACTIONS.INVITE_ACCEPTED : AUDIT_ACTIONS.PASSWORD_RESET_COMPLETED,
    entityType: "User",
    entityId: String(user._id),
    summary: isInvite ? `User ${user.email} accepted invite and set a password` : `User ${user.email} reset their password via link`,
  });

  // MACRA accounts step up through MFA before any session is issued (as at login).
  if (requiresMfa(user)) {
    const challenge = await issueMfaChallenge(user);
    return res.json({
      mfaRequired: true,
      userId: String(user._id),
      email: user.email,
      message: "Password saved. Sign in with your new password to complete two-step verification.",
      expiresAt: challenge.expiresAt,
      ...(challenge.devCode ? { devCode: challenge.devCode } : {}),
    });
  }

  res.json({
    message: isInvite ? "Account activated. You are signed in." : "Password updated. You are signed in on this device; other sessions have been signed out.",
    ...(await buildTokenResponse(user, { mfaVerified: true })),
  });
}

export const acceptInvite = asyncHandler(async (req, res) => consumeAccountLink(req, res, "invite"));
export const resetPassword = asyncHandler(async (req, res) => consumeAccountLink(req, res, "reset"));

/**
 * Public password-reset request. The response is identical whether or not the
 * account exists (no enumeration); a link is only dispatched to the account's
 * own email/phone. Outside production the link is also returned as `devLink`
 * (same prototype affordance as MFA devCode) so testers can complete the flow.
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body.email || "").toLowerCase();
  const user = await User.findOne({ email });
  let devLink;
  if (user && [USER_STATUS.ACTIVE, USER_STATUS.PENDING].includes(user.status)) {
    const issued = await issuePasswordResetLink(user, req);
    await dispatchAccountLinkNotification({ user, link: issued.link, kind: "reset", expiresAt: issued.expiresAt });
    await recordAudit({
      req,
      actorUserId: user._id,
      operatorId: user.operatorId,
      action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
      entityType: "User",
      entityId: String(user._id),
      summary: `Password reset link issued for ${user.email}`,
    });
    if (env.nodeEnv !== "production") devLink = issued.link;
  }
  res.json({
    message: "If an account exists for that email, a password reset link has been sent. Check your email or SMS.",
    ...(devLink ? { devLink } : {}),
  });
});

export const me = asyncHandler(async (req, res) => {
  res.json({
    user: { ...toPublicUser(req.user), permissions: await getEffectivePermissions(req.user.role) },
  });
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

