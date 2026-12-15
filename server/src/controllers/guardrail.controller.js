import { GuardrailAction } from "../models/GuardrailAction.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { tenantFilter } from "../middleware/authorize.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import {
  overrideGuardrailAction,
  resolveGuardrailAction,
} from "../services/guardrail.service.js";

const populateGuardrail = (query) =>
  query
    .populate("parcelId", "trackingId currentStatus slaStatus originDistrict destinationDistrict serviceType")
    .populate("operatorId", "code name licenseStatus")
    .populate("overriddenById", "fullName email role");

export const listGuardrailActions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...tenantFilter(req) };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.severity) filter.severity = req.query.severity;
  if (req.query.ruleKey) filter.ruleKey = req.query.ruleKey;
  if (req.query.parcelId) filter.parcelId = req.query.parcelId;

  const [items, total] = await Promise.all([
    populateGuardrail(GuardrailAction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)).lean(),
    GuardrailAction.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getGuardrailAction = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, ...tenantFilter(req) };
  const action = await populateGuardrail(GuardrailAction.findOne(filter)).lean();
  if (!action) throw new ApiError(404, "Guardrail action not found");
  res.json({ guardrailAction: action });
});

export const overrideGuardrail = asyncHandler(async (req, res) => {
  const action = await GuardrailAction.findById(req.params.id);
  if (!action) throw new ApiError(404, "Guardrail action not found");
  const updated = await overrideGuardrailAction(action, {
    user: req.user,
    reason: req.body.reason,
    req,
  });
  const populated = await populateGuardrail(GuardrailAction.findById(updated._id)).lean();
  res.json({ guardrailAction: populated });
});

export const resolveGuardrail = asyncHandler(async (req, res) => {
  const action = await GuardrailAction.findById(req.params.id);
  if (!action) throw new ApiError(404, "Guardrail action not found");
  const updated = await resolveGuardrailAction(action, {
    user: req.user,
    notes: req.body.notes || null,
    req,
  });
  const populated = await populateGuardrail(GuardrailAction.findById(updated._id)).lean();
  res.json({ guardrailAction: populated });
});


