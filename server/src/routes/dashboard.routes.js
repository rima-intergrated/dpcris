import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { dashboardSummaryValidators } from "../validators/dashboard.validators.js";
import { getSummary } from "../controllers/dashboard.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);
router.get(
  "/summary",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  dashboardSummaryValidators,
  validate,
  getSummary
);

export default router;


