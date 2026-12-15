import { Parcel } from "../models/Parcel.js";
import { recordAudit } from "./audit.service.js";
import { AUDIT_ACTIONS } from "../utils/constants.js";
import { env } from "../config/env.js";

/** Retention cutoff: parcels created before this instant are expired for PII purposes. */
export function retentionCutoff(days, now = new Date()) {
  const d = Number(days ?? env.piiRetentionDays);
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - d);
  return cutoff;
}

const ANON = "ANONYMIZED";

/**
 * Data Protection Act, 2024 retention workflow (Layer 2/5):
 * parcels older than the retention window have sender/receiver PII replaced
 * with a constant marker and are stamped `anonymizedAt`. Logistics/financial
 * fields are retained for regulatory history. Idempotent: already-anonymized
 * parcels are never re-scanned. Supports dry runs for MACRA review.
 */
export async function anonymizeExpiredPii({ days, dryRun = false, req = null, limit = 1000 } = {}) {
  const cutoff = retentionCutoff(days);
  const candidates = await Parcel.find({
    createdAt: { $lt: cutoff },
    anonymizedAt: null,
  })
    .limit(limit)
    .lean();

  if (!dryRun) {
    for (const expiredParcel of candidates) {
      await Parcel.updateOne(
        { _id: expiredParcel._id },
        {
          $set: {
            senderName: ANON,
            senderPhone: ANON,
            senderEmail: undefined,
            senderAddress: undefined,
            receiverName: ANON,
            receiverPhone: ANON,
            receiverEmail: undefined,
            receiverAddress: undefined,
            consentEvidence: undefined,
            anonymizedAt: new Date(),
          },
        }
      );
    }
  }

  await recordAudit({
    req,
    actorType: req?.user ? "USER" : "SYSTEM",
    actorUserId: req?.user?._id || null,
    actorLabel: "privacy-retention",
    action: AUDIT_ACTIONS.PII_ANONYMIZED,
    entityType: "ParcelPII",
    severity: "WARN",
    summary: `PII anonymization ${dryRun ? "(dry run) " : ""}over ${candidates.length} expired parcel(s) before ${cutoff.toISOString()}`,
    metadata: { count: candidates.length, cutoff: cutoff.toISOString(), dryRun },
  });

  return {
    cutoff: cutoff.toISOString(),
    scanned: candidates.length,
    anonymized: dryRun ? 0 : candidates.length,
    dryRun,
  };
}
