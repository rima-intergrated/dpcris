import { AuditLog } from "../models/AuditLog.js";

/**
 * Write-only audit log helper.
 * Never throws to caller by default (audit failure should not hide primary success in prototype),
 * but logs to console. For strict mode, pass { strict: true }.
 */
export async function recordAudit({
  req,
  actorType = "USER",
  actorUserId = null,
  actorLabel = null,
  operatorId = null,
  action,
  entityType = null,
  entityId = null,
  severity = "INFO",
  summary,
  before = null,
  after = null,
  metadata = null,
  strict = false,
}) {
  try {
    const resolvedActorUserId = actorUserId ?? req?.user?._id ?? null;
    const resolvedOperatorId =
      operatorId ?? req?.user?.operatorId ?? req?.tenant?.operatorId ?? null;

    await AuditLog.create({
      actorType,
      actorUserId: resolvedActorUserId,
      actorLabel,
      operatorId: resolvedOperatorId,
      action,
      entityType,
      entityId: entityId ? String(entityId) : null,
      severity,
      ipAddress: req?.ip,
      userAgent: req?.headers?.["user-agent"],
      requestId: req?.headers?.["x-request-id"],
      summary,
      snapshotBefore: before,
      snapshotAfter: after,
      auditMetadata: metadata,
    });
  } catch (err) {
    console.error("[audit] failed to write audit log:", err.message);
    if (strict) throw err;
  }
}
