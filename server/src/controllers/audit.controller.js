import { AuditLog } from "../models/AuditLog.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (!isMacraRole(req.user.role)) {
    Object.assign(filter, tenantFilter(req));
  } else if (req.query.operatorId) {
    filter.operatorId = req.query.operatorId;
  }
  if (req.query.action) filter.action = req.query.action;
  if (req.query.entityType) filter.entityType = req.query.entityType;
  if (req.query.entityId) filter.entityId = req.query.entityId;
  if (req.query.actorUserId) filter.actorUserId = req.query.actorUserId;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ occurredAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getAuditLog = asyncHandler(async (req, res) => {
  const log = await AuditLog.findById(req.params.id).lean();
  if (!log) throw new ApiError(404, "Audit log not found");
  if (!isMacraRole(req.user.role)) {
    const own = req.user.operatorId ? String(req.user.operatorId) : null;
    if (!log.operatorId || String(log.operatorId) !== own) {
      throw new ApiError(404, "Audit log not found");
    }
  }
  res.json({ auditLog: log });
});


