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

/**
 * Base origin for account links. A configured canonical origin (explicit
 * WEB_BASE_URL or Vercel's production/deployment URL) always wins. When the
 * configured value is only the local-dev localhost fallback (or empty in
 * production), fall back to the request origin the admin is actually using —
 * but only for *.vercel.app hosts, so a forged Host header on the public
 * forgot-password endpoint cannot steer emailed links to an attacker domain.
 */
export function resolveLinkBase(req) {
  const configured = env.webBaseUrl || "";
  const configuredIsLocalhost = /(^|\/\/)(localhost|127\.0\.0\.1)(:|\/|$)/.test(configured);
  if (configured && !configuredIsLocalhost) return configured;

  const host = (typeof req?.get === "function" ? req.get("host") : undefined) || req?.headers?.host;
  const hostname = String(host || "").split(":")[0].toLowerCase();
  if (hostname && /\.vercel\.app$/i.test(hostname)) return `https://${host}`;

  if (configured) return configured;
  if (host) return `${req?.protocol || "http"}://${host}`;
  return "";
}

export function buildSetPasswordLink({ type, token }, req) {
  const params = new URLSearchParams({ type, token });
  return `${resolveLinkBase(req)}/set-password?${params.toString()}`;
}

/** Issue (or re-issue) an invite link for a PENDING user. Returns the raw link once. */
export async function issueInviteLink(user, req) {
  const { token, tokenHash } = generateAccountToken();
  const expiresAt = new Date(Date.now() + env.inviteTtlHours * 60 * 60 * 1000);
  user.inviteTokenHash = tokenHash;
  user.inviteExpiresAt = expiresAt;
  await user.save();
  return { token, expiresAt, link: buildSetPasswordLink({ type: "invite", token }, req) };
}

/** Issue (or re-issue) a password-reset link. Returns the raw link once. */
export async function issuePasswordResetLink(user, req) {
  const { token, tokenHash } = generateAccountToken();
  const expiresAt = new Date(Date.now() + env.passwordResetTtlMinutes * 60 * 1000);
  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = expiresAt;
  await user.save();
  return { token, expiresAt, link: buildSetPasswordLink({ type: "reset", token }, req) };
}

/** Clear both link tokens (used after either is consumed). */
export function clearAccountTokens(user) {
  user.inviteTokenHash = undefined;
  user.inviteExpiresAt = undefined;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
}
