import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { User } from "../models/User.js";

const baseClaims = (user) => ({
  sub: String(user._id),
  role: user.role,
  operatorId: user.operatorId ? String(user.operatorId) : null,
});

export function signToken(user, extra = {}, expiresIn = env.jwtExpiresIn) {
  return jwt.sign({ ...baseClaims(user), type: "access", ...extra }, env.jwtSecret, {
    expiresIn,
  });
}

export function signAccessToken(user, extra = {}) {
  return signToken(user, extra, env.jwtExpiresIn);
}

export function signRefreshToken(user) {
  return jwt.sign({ ...baseClaims(user), type: "refresh" }, env.jwtSecret, {
    expiresIn: env.jwtRefreshExpiresIn,
  });
}

export function decodeToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

function invalidSession(message = "Invalid or expired token") {
  const err = new ApiError(401, message);
  err.code = "SESSION_INVALID";
  return err;
}

async function loadUserFromPayload(req, payload) {
  if (!payload?.sub || payload.type === "refresh" || payload.purpose) {
    throw invalidSession("Invalid token subject");
  }
  if (!mongoose.isValidObjectId(payload.sub)) throw invalidSession("Invalid token subject");
  const user = await User.findById(payload.sub).select(
    "-passwordHash -mfaSecret -mfaCodeHash -mfaCodeExpiresAt -nationalIdHash"
  );
  if (!user || user.status !== "ACTIVE") throw invalidSession("Invalid or inactive account");
  req.user = user;
  return user;
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) return next(new ApiError(401, "Authentication required"));
    let payload;
    try {
      payload = decodeToken(token);
    } catch {
      return next(invalidSession());
    }
    await loadUserFromPayload(req, payload);
    req.auth = { token, payload };
    next();
  } catch (err) {
    next(err.code === "SESSION_INVALID" ? err : err);
  }
}

export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return next();
  return requireAuth(req, res, next);
}

