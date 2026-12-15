import { Tariff } from "../models/Tariff.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, USER_ROLES } from "../utils/constants.js";
import { isMacraRole } from "../middleware/authorize.js";
import { recordAudit } from "../services/audit.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

function resolveTariffOperatorId(req, requested) {
  if (isMacraRole(req.user.role)) return requested || null; // null = national reference
  if (req.user.role === USER_ROLES.OPERATOR_ADMIN) {
    if (requested && String(requested) !== String(req.user.operatorId)) {
      throw new ApiError(403, "Cannot manage another operator's tariffs");
    }
    return req.user.operatorId;
  }
  throw new ApiError(403, "Insufficient role to manage tariffs");
}

export const listTariffs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (isMacraRole(req.user.role)) {
    if (req.query.operatorId) filter.operatorId = req.query.operatorId;
  } else if (req.user.operatorId) {
    // Operators see their own tariffs plus MACRA national reference rows.
    filter.$or = [{ operatorId: req.user.operatorId }, { operatorId: null }];
  }
  if (req.query.serviceType) filter.serviceType = req.query.serviceType;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === "true";

  const [items, total] = await Promise.all([
    Tariff.find(filter).sort({ effectiveFrom: -1 }).skip(skip).limit(limit).lean(),
    Tariff.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const createTariff = asyncHandler(async (req, res) => {
  const operatorId = resolveTariffOperatorId(req, req.body.operatorId);
  const tariff = await Tariff.create({
    ...req.body,
    operatorId,
    createdById: req.user._id,
    regulatoryFeeMwk: req.body.regulatoryFeeMwk ?? 0,
  });
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.TARIFF_CREATED,
    entityType: "Tariff",
    entityId: String(tariff._id),
    operatorId: tariff.operatorId,
    summary: `Created tariff "${tariff.name}" (${tariff.serviceType}, ${tariff.originZone} -> ${tariff.destinationZone}, ${tariff.weightBand})`,
    after: { basePriceMwk: tariff.basePriceMwk, regulatoryFeeMwk: tariff.regulatoryFeeMwk, effectiveFrom: tariff.effectiveFrom },
  });
  res.status(201).json({ tariff });
});

export const updateTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findById(req.params.id);
  if (!tariff) throw new ApiError(404, "Tariff not found");
  // Only MACRA or the owning operator may edit.
  if (!isMacraRole(req.user.role) && String(tariff.operatorId || "") !== String(req.user.operatorId || "")) {
    throw new ApiError(403, "Cannot edit another operator's tariff");
  }
  const before = { basePriceMwk: tariff.basePriceMwk, isActive: tariff.isActive };
  for (const key of ["name", "serviceType", "originZone", "destinationZone", "weightBand", "basePriceMwk", "regulatoryFeeMwk", "regulatoryFeePct", "effectiveFrom", "effectiveTo", "isActive"]) {
    if (req.body[key] !== undefined) tariff[key] = req.body[key];
  }
  await tariff.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.TARIFF_UPDATED,
    entityType: "Tariff",
    entityId: String(tariff._id),
    operatorId: tariff.operatorId,
    summary: `Updated tariff "${tariff.name}"`,
    before,
    after: { basePriceMwk: tariff.basePriceMwk, isActive: tariff.isActive },
  });
  res.json({ tariff });
});

export const deactivateTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findById(req.params.id);
  if (!tariff) throw new ApiError(404, "Tariff not found");
  if (!isMacraRole(req.user.role) && String(tariff.operatorId || "") !== String(req.user.operatorId || "")) {
    throw new ApiError(403, "Cannot edit another operator's tariff");
  }
  tariff.isActive = false;
  await tariff.save();
  res.json({ tariff });
});


