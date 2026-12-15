import { Operator } from "../models/Operator.js";
import { LicenseSyncRecord } from "../models/LicenseSyncRecord.js";
import { LICENSE_STATUS, LICENSE_STATUS_VALUES } from "../utils/constants.js";
import { recordAudit } from "./audit.service.js";
import { AUDIT_ACTIONS } from "../utils/constants.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Mock MACRA licensing registry (Layer 3).
 * In production this source is the MACRA licensing system of record;
 * here it is a deterministic in-code registry keyed by licenseNumber.
 * Expiry dates always win: a VALID license past its expiry becomes EXPIRED.
 */
export const MOCK_LICENSING_REGISTRY = {
  "MACRA-POST-001": { status: LICENSE_STATUS.VALID },
  "MACRA-COUR-014": { status: LICENSE_STATUS.VALID },
  "MACRA-COUR-022": { status: LICENSE_STATUS.SUSPENDED },
};

export function deriveMockLicense(operator, now = new Date()) {
  if (operator.licenseExpiresAt && new Date(operator.licenseExpiresAt).getTime() < now.getTime()) {
    return { status: LICENSE_STATUS.EXPIRED, reason: "License expiry date passed" };
  }
  const entry = MOCK_LICENSING_REGISTRY[operator.licenseNumber];
  if (entry) return { status: entry.status, reason: "Mock MACRA registry" };
  return { status: operator.licenseStatus || LICENSE_STATUS.PENDING, reason: "No registry entry; retaining current status" };
}

/**
 * Sync operator license credentials without duplicating tenant records.
 * Operators are matched by licenseNumber/_id and updated in place.
 *
 * Modes:
 * - { licenses: [{ licenseNumber, status, licenseExpiresAt? }] } — push sync.
 * - {} — pull sync from the mock registry for all (or selected) operators.
 */
export async function syncLicensing({ req = null, operatorIds = null, licenses = null, source = "MOCK_MACRA_LICENSING" } = {}) {
  const now = new Date();
  let targets = [];

  if (Array.isArray(licenses) && licenses.length > 0) {
    for (const entry of licenses) {
      if (!entry?.licenseNumber) throw new ApiError(400, "Each license sync entry requires licenseNumber");
      if (entry.status && !LICENSE_STATUS_VALUES.includes(entry.status)) {
        throw new ApiError(400, `Invalid license status: ${entry.status}`);
      }
      const operator = await Operator.findOne({ licenseNumber: entry.licenseNumber });
      if (!operator) continue; // unknown license: never auto-create tenants from sync
      targets.push({ operator, forced: entry });
    }
  } else {
    const filter = operatorIds?.length ? { _id: { $in: operatorIds } } : {};
    const operators = await Operator.find(filter);
    targets = operators.map((operator) => ({ operator, forced: null }));
  }

  const results = [];
  for (const { operator, forced } of targets) {
    const previousStatus = operator.licenseStatus;
    let newStatus;
    let reason;
    if (forced?.status) {
      newStatus = forced.status;
      reason = "Push sync from licensing authority";
    } else {
      const derived = deriveMockLicense(operator, now);
      newStatus = derived.status;
      reason = derived.reason;
    }

    if (forced) {
      if (forced.licenseExpiresAt) operator.licenseExpiresAt = new Date(forced.licenseExpiresAt);
      if (forced.licenseIssuedAt) operator.licenseIssuedAt = new Date(forced.licenseIssuedAt);
      if (forced.licenseNumber) operator.licenseNumber = forced.licenseNumber;
    }
    operator.licenseStatus = newStatus;
    operator.lastLicenseSyncAt = now;
    operator.lastLicenseSyncSource = source;
    await operator.save();

    await LicenseSyncRecord.create({
      operatorId: operator._id,
      source,
      previousStatus,
      newStatus,
      licenseNumber: operator.licenseNumber,
      syncedAt: now,
      payload: { reason, forced: forced || null },
    });

    await recordAudit({
      req,
      actorType: req?.user ? "USER" : "SYSTEM",
      actorUserId: req?.user?._id || null,
      actorLabel: source,
      operatorId: operator._id,
      action: AUDIT_ACTIONS.LICENSE_SYNCED,
      entityType: "Operator",
      entityId: String(operator._id),
      summary: `License sync for ${operator.code}: ${previousStatus} -> ${newStatus} (${reason})`,
      before: { licenseStatus: previousStatus },
      after: { licenseStatus: newStatus },
    });

    results.push({
      operatorId: String(operator._id),
      code: operator.code,
      licenseNumber: operator.licenseNumber,
      previousStatus,
      newStatus,
      changed: previousStatus !== newStatus,
    });
  }

  return {
    syncedAt: now,
    source,
    total: results.length,
    changed: results.filter((r) => r.changed).length,
    results,
  };
}

/** Periodic mock sync (scheduled job stub). Uses a plain interval — swap for node-cron/bullmq in production. */
export function scheduleLicensingSync({ intervalMs = 30 * 60 * 1000 } = {}) {
  const timer = setInterval(() => {
    syncLicensing({ source: "MOCK_MACRA_LICENSING_SCHEDULED" }).catch((err) =>
      console.error("[licensing-sync] scheduled sync failed:", err.message)
    );
  }, intervalMs);
  timer.unref?.();
  return timer;
}
