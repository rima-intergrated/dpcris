import crypto from "crypto";
import { env } from "../config/env.js";
import { sha256Hash } from "../utils/helpers.js";
import { defaultAudienceForRole, signAccessToken, signRefreshToken } from "../middleware/auth.js";
import { isMacraRole } from "../middleware/authorize.js";
import { TOKEN_AUDIENCES, USER_ROLES } from "../utils/constants.js";
import { getEffectivePermissions } from "./rolePermissions.service.js";

/** Which login surfaces a role may obtain a session for. */
export function audiencesForRole(role) {
  if (role === USER_ROLES.MACRA_ADMIN || role === USER_ROLES.MACRA_OFFICER) return [TOKEN_AUDIENCES.WEB];
  if (role === USER_ROLES.OPERATOR_ADMIN) return [TOKEN_AUDIENCES.WEB, TOKEN_AUDIENCES.FIELD];
  if (role === USER_ROLES.FIELD_AGENT) return [TOKEN_AUDIENCES.FIELD];
  return [TOKEN_AUDIENCES.CONSUMER];
}

/**
 * Resolve the audience for a new session: the client's requested surface if
 * the role is allowed it, else the role's canonical surface.
 * Returns { audience } or { error } (403 AUDIENCE_MISMATCH).
 */
export function resolveAudience(user, requestedAudience) {
  if (!requestedAudience) return { audience: defaultAudienceForRole(user.role) };
  if (!audiencesForRole(user.role).includes(requestedAudience)) {
    return { error: `Role ${user.role} cannot sign in to the ${requestedAudience} app` };
  }
  return { audience: requestedAudience };
}

export const MFA_REQUIRED_ROLES = ["MACRA_ADMIN", "MACRA_OFFICER"];

export function requiresMfa(user) {
  return Boolean(user?.mfaEnabled && MFA_REQUIRED_ROLES.includes(user.role));
}

export function generateMfaCode() {
  // 6-digit simulated OTP (mock SMS/email delivery in prototype).
  return String(crypto.randomInt(100000, 1000000));
}

/** Issue a simulated MFA challenge: stores only the code hash + expiry on the user. */
export async function issueMfaChallenge(user) {
  const code = generateMfaCode();
  const ttlMs = env.mfaCodeTtlMinutes * 60 * 1000;
  user.mfaCodeHash = sha256Hash(code);
  user.mfaCodeExpiresAt = new Date(Date.now() + ttlMs);
  await user.save();
  return {
    code,
    expiresAt: user.mfaCodeExpiresAt,
    // Prototype affordance: surface the code outside production so testers
    // can complete the simulated step-up without a real SMS gateway.
    devCode: env.nodeEnv === "production" ? undefined : code,
  };
}

/** Verify a submitted MFA code against the stored hash. Clears the challenge on success. */
export async function verifyMfaCode(user, code) {
  if (!user.mfaCodeHash || !user.mfaCodeExpiresAt) return { ok: false, reason: "No MFA challenge pending" };
  if (new Date(user.mfaCodeExpiresAt).getTime() < Date.now()) {
    user.mfaCodeHash = undefined;
    user.mfaCodeExpiresAt = undefined;
    await user.save();
    return { ok: false, reason: "MFA code expired" };
  }
  if (sha256Hash(String(code).trim()) !== user.mfaCodeHash) {
    return { ok: false, reason: "Invalid MFA code" };
  }
  user.mfaCodeHash = undefined;
  user.mfaCodeExpiresAt = undefined;
  await user.save();
  return { ok: true };
}

export function toPublicUser(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject() : { ...user };
  delete obj.passwordHash;
  delete obj.mfaSecret;
  delete obj.mfaCodeHash;
  delete obj.mfaCodeExpiresAt;
  delete obj.nationalIdHash;
  delete obj.inviteTokenHash;
  delete obj.inviteExpiresAt;
  delete obj.passwordResetTokenHash;
  delete obj.passwordResetExpiresAt;
  delete obj.tokenVersion;
  return obj;
}

/** Standard login response payload (access + refresh + public user shape with effective permissions). */
export async function buildTokenResponse(user, { mfaVerified = false, audience } = {}) {
  const tokenClaims = { mfaVerified, ...(audience ? { audience } : {}) };
  return {
    accessToken: signAccessToken(user, tokenClaims),
    refreshToken: signRefreshToken(user, tokenClaims),
    tokenType: "Bearer",
    audience: audience || defaultAudienceForRole(user.role),
    expiresIn: env.jwtExpiresIn,
    user: { ...toPublicUser(user), permissions: await getEffectivePermissions(user.role) },
  };
}

export function isMacra(user) {
  return isMacraRole(user?.role);
}



