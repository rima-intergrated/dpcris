import crypto from "crypto";
import { env } from "../config/env.js";
import { sha256Hash } from "../utils/helpers.js";
import { signAccessToken, signRefreshToken } from "../middleware/auth.js";
import { isMacraRole } from "../middleware/authorize.js";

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
  return obj;
}

/** Standard login response payload (access + refresh + public user shape). */
export function buildTokenResponse(user, { mfaVerified = false } = {}) {
  return {
    accessToken: signAccessToken(user, { mfaVerified }),
    refreshToken: signRefreshToken(user),
    tokenType: "Bearer",
    expiresIn: env.jwtExpiresIn,
    user: toPublicUser(user),
  };
}

export function isMacra(user) {
  return isMacraRole(user?.role);
}



