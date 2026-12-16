import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import { dashboardSummaryValidators } from "../validators/dashboard.validators.js";
import { getSummary } from "../controllers/dashboard.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);
router.get(
  "/summary",
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  dashboardSummaryValidators,
  validate,
  getSummary
);

export default router;
