import { asyncHandler } from "../utils/asyncHandler.js";
import { getDashboardSummary } from "../services/dashboard.service.js";

/**
 * GET /api/v1/dashboard/summary?days=30&operatorId=
 * Tenant scope comes from enforceTenantScope (MACRA global / narrowed,
 * operator own-tenant). Aggregates are computed server-side so the
 * dashboard never ships raw national parcel dumps to operator tenants.
 */
export const getSummary = asyncHandler(async (req, res) => {
  const summary = await getDashboardSummary(req.tenant, {
    days: req.query.days ? Number(req.query.days) : 30,
  });
  res.json(summary);
});
