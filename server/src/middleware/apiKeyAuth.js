import { ApiClient } from "../models/ApiClient.js";
import { Operator } from "../models/Operator.js";
import { ApiError } from "../utils/ApiError.js";
import { sha256Hash } from "../utils/helpers.js";
import { requireAuth } from "./auth.js";

/**
 * Layer 3 API-client authentication.
 * Clients present the raw key once-issued in the `x-api-key` header.
 * Only its SHA-256 hash is stored (ApiClient.keyHash).
 */
async function authenticateApiKey(req) {
  const rawKey = req.headers["x-api-key"];
  if (!rawKey) return false;
  const client = await ApiClient.findOne({ keyHash: sha256Hash(rawKey), isActive: true });
  if (!client || client.revokedAt) throw new ApiError(401, "Invalid or revoked API key");
  const operator = await Operator.findById(client.operatorId);
  if (!operator || !operator.isActive) throw new ApiError(401, "API client operator unavailable");
  req.apiClient = client;
  req.operator = operator;
  req.tenant = { operatorId: String(client.operatorId), isGlobal: false };
  // Fire-and-forget usage stamp (never block the request on it).
  ApiClient.updateOne({ _id: client._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  return true;
}

/** Strict API-key only (external operator systems). */
export async function requireApiKey(req, res, next) {
  try {
    const ok = await authenticateApiKey(req);
    if (!ok) return next(new ApiError(401, "x-api-key header is required"));
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Ingest bridge auth: accept API key OR JWT.
 * API key takes precedence when present (external courier systems);
 * otherwise falls back to Bearer JWT (field app / dashboard batch tools).
 * Downstream must call enforceTenantScope (or read req.tenant set here).
 */
export async function ingestAuth(req, res, next) {
  try {
    if (req.headers["x-api-key"]) {
      const ok = await authenticateApiKey(req);
      if (ok) return next();
    }
    return requireAuth(req, res, (err) => {
      if (err) return next(err);
      // Derive tenant from the JWT user (enforceTenantScope also runs per-route).
      if (req.user && req.user.operatorId) {
        req.tenant = { operatorId: String(req.user.operatorId), isGlobal: false };
      } else if (req.user) {
        const isMacra = ["MACRA_ADMIN", "MACRA_OFFICER"].includes(req.user.role);
        req.tenant = { operatorId: req.query?.operatorId || req.body?.operatorId || null, isGlobal: isMacra };
      }
      next();
    });
  } catch (err) {
    next(err);
  }
}


