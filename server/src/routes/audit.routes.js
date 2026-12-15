import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { getAuditLog, listAuditLogs } from "../controllers/audit.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

router.get(
  "/",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  listAuditLogs
);
router.get(
  "/:id",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  [param("id").isMongoId().withMessage("Invalid audit log id")],
  validate,
  getAuditLog
);

export default router;


