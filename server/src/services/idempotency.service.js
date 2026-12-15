import crypto from "crypto";
import { IdempotencyKey } from "../models/IdempotencyKey.js";
import { sha256Hash } from "../utils/helpers.js";

/** Stable hash of a request payload for conflict detection on key reuse. */
export function hashRequest(payload) {
  return sha256Hash(JSON.stringify(payload ?? {}));
}

/**
 * Look up a prior response for (operatorId, scope, key).
 * Returns the stored record or null. Callers compare requestHash to detect
 * accidental key reuse with a different payload.
 */
export async function findIdempotentResponse({ operatorId, scope, key }) {
  if (!operatorId || !key) return null;
  return IdempotencyKey.findOne({ operatorId, scope, key });
}

/** Persist the response for a successful idempotent operation. */
export async function storeIdempotentResponse({ operatorId, scope, key, requestHash, responseStatus, responseBody }) {
  if (!operatorId || !key) return null;
  try {
    return await IdempotencyKey.create({
      operatorId,
      scope,
      key,
      requestHash,
      responseStatus,
      responseBody,
      // Retain for 7 days to bound sync-retry windows (TTL index on expiresAt).
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
  } catch (err) {
    // Unique-index race: another request already stored this key.
    if (err?.code === 11000) return IdempotencyKey.findOne({ operatorId, scope, key });
    throw err;
  }
}

/** Generate a server-side request id for audit correlation. */
export function generateRequestId() {
  return crypto.randomUUID();
}


