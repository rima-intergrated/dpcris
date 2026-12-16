import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import { getAuditLog, listAuditLogs } from "../controllers/audit.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);
router.get("/", requirePermission(PERMISSIONS.AUDIT_READ), listAuditLogs);
router.get(
  "/:id",
  requirePermission(PERMISSIONS.AUDIT_READ),
  [param("id").isMongoId().withMessage("Invalid audit log id")],
  validate,
  getAuditLog
);

export default router;
