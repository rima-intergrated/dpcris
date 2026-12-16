import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import { anonymizeValidators } from "../validators/admin.validators.js";
import { runAnonymization } from "../controllers/admin.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);
router.post(
  "/anonymize-expired-pii",
  requirePermission(PERMISSIONS.ADMIN_ANONYMIZE),
  anonymizeValidators,
  validate,
  runAnonymization
);

export default router;
