import { ServiceStandardRule } from "../models/ServiceStandardRule.js";
import { Parcel } from "../models/Parcel.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, PARCEL_STATUS, USER_ROLES } from "../utils/constants.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { recordAudit } from "../services/audit.service.js";
import { evaluateParcelSla, isTerminalStatus } from "../services/sla.service.js";
import { evaluateParcelGuardrails } from "../services/guardrail.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

function resolveRuleOperatorId(req, requested) {
  if (isMacraRole(req.user.role)) return requested || null;
  if (req.user.role === USER_ROLES.OPERATOR_ADMIN) {
    if (requested && String(requested) !== String(req.user.operatorId)) {
      throw new ApiError(403, "Cannot manage another operator's service standards");
    }
    return req.user.operatorId;
  }
  throw new ApiError(403, "Insufficient role to manage service standards");
}

export const listSlaRules = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (isMacraRole(req.user.role)) {
    if (req.query.operatorId) filter.operatorId = req.query.operatorId;
  } else if (req.user.operatorId) {
    filter.$or = [{ operatorId: req.user.operatorId }, { operatorId: null }];
  }
  if (req.query.serviceType) filter.serviceType = req.query.serviceType;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === "true";

  const [items, total] = await Promise.all([
    ServiceStandardRule.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ServiceStandardRule.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const createSlaRule = asyncHandler(async (req, res) => {
  const operatorId = resolveRuleOperatorId(req, req.body.operatorId);
  const rule = await ServiceStandardRule.create({
    ...req.body,
    operatorId,
    createdById: req.user._id,
  });
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.SLA_RULE_CREATED,
    entityType: "ServiceStandardRule",
    entityId: String(rule._id),
    operatorId: rule.operatorId,
    summary: `Created service standard "${rule.name}" (${rule.serviceType}, max ${rule.maxTransitHours}h)`,
    after: { maxTransitHours: rule.maxTransitHours, atRiskThresholdPct: rule.atRiskThresholdPct },
  });
  res.status(201).json({ rule });
});

export const updateSlaRule = asyncHandler(async (req, res) => {
  const rule = await ServiceStandardRule.findById(req.params.id);
  if (!rule) throw new ApiError(404, "Service standard rule not found");
  if (!isMacraRole(req.user.role) && String(rule.operatorId || "") !== String(req.user.operatorId || "")) {
    throw new ApiError(403, "Cannot edit another operator's service standard");
  }
  const before = { maxTransitHours: rule.maxTransitHours, isActive: rule.isActive };
  for (const key of ["name", "serviceType", "originZone", "destinationZone", "maxTransitHours", "atRiskThresholdPct", "isActive", "ruleConfig"]) {
    if (req.body[key] !== undefined) rule[key] = req.body[key];
  }
  await rule.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.SLA_RULE_UPDATED,
    entityType: "ServiceStandardRule",
    entityId: String(rule._id),
    operatorId: rule.operatorId,
    summary: `Updated service standard "${rule.name}"`,
    before,
    after: { maxTransitHours: rule.maxTransitHours, isActive: rule.isActive },
  });
  res.json({ rule });
});

/**
 * Batch re-evaluation: recompute SLA for all in-flight parcels in scope
 * and fire guardrails. MACRA runs it nationally; operators within tenant.
 */
export const evaluateOverdue = asyncHandler(async (req, res) => {
  const filter = {
    ...tenantFilter(req),
    currentStatus: { $nin: [PARCEL_STATUS.COLLECTED, PARCEL_STATUS.RETURNED, PARCEL_STATUS.CANCELLED] },
  };
  if (req.body?.operatorId && isMacraRole(req.user.role)) filter.operatorId = req.body.operatorId;

  const parcels = await Parcel.find(filter).limit(1000);
  let updated = 0;
  let guardrailsCreated = 0;
  const delayed = [];
  for (const parcel of parcels) {
    const beforeStatus = parcel.slaStatus;
    const slaMeta = await evaluateParcelSla(parcel, { save: true });
    if (slaMeta.slaStatus !== beforeStatus) updated += 1;
    const created = await evaluateParcelGuardrails(parcel, slaMeta, { req });
    guardrailsCreated += created.length;
    if (slaMeta.slaStatus === "DELAYED") {
      delayed.push({ trackingId: parcel.trackingId, hoursOverdue: slaMeta.hoursOverdue });
    }
  }

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.SYSTEM,
    entityType: "ServiceStandard",
    summary: `SLA batch evaluation: ${parcels.length} in-flight parcels scanned, ${updated} status changes, ${guardrailsCreated} guardrails`,
    severity: delayed.length ? "WARN" : "INFO",
    metadata: { delayedCount: delayed.length },
  });

  res.json({ scanned: parcels.length, updated, guardrailsCreated, delayed });
});


