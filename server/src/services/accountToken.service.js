import crypto from "crypto";
import { env } from "../config/env.js";
import { sha256Hash } from "../utils/helpers.js";

/**
 * Invite & password-reset links.
 * - Raw token: 32 random bytes, base64url (43 chars). Shown to the user /
 *   authorised admin exactly once, in the link itself.
 * - Stored: only its SHA-256 hash + expiry (select:false on User).
 * - Single use: cleared on consumption; issuing a new link overwrites the old.
 * - Purpose-bound: invite and reset tokens live in separate fields and are
 *   not interchangeable.
 */

export function generateAccountToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256Hash(token) };
}

export function buildSetPasswordLink({ type, token }) {
  const params = new URLSearchParams({ type, token });
  return `${env.webBaseUrl}/set-password?${params.toString()}`;
}

/** Issue (or re-issue) an invite link for a PENDING user. Returns the raw link once. */
export async function issueInviteLink(user) {
  const { token, tokenHash } = generateAccountToken();
  const expiresAt = new Date(Date.now() + env.inviteTtlHours * 60 * 60 * 1000);
  user.inviteTokenHash = tokenHash;
  user.inviteExpiresAt = expiresAt;
  await user.save();
  return { token, expiresAt, link: buildSetPasswordLink({ type: "invite", token }) };
}

/** Issue (or re-issue) a password-reset link. Returns the raw link once. */
export async function issuePasswordResetLink(user) {
  const { token, tokenHash } = generateAccountToken();
  const expiresAt = new Date(Date.now() + env.passwordResetTtlMinutes * 60 * 1000);
  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = expiresAt;
  await user.save();
  return { token, expiresAt, link: buildSetPasswordLink({ type: "reset", token }) };
}

/** Clear both link tokens (used after either is consumed). */
export function clearAccountTokens(user) {
  user.inviteTokenHash = undefined;
  user.inviteExpiresAt = undefined;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
}
