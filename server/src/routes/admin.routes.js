import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { anonymizeValidators } from "../validators/admin.validators.js";
import { runAnonymization } from "../controllers/admin.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);
router.post(
  "/anonymize-expired-pii",
  requireRole(USER_ROLES.MACRA_ADMIN),
  anonymizeValidators,
  validate,
  runAnonymization
);

export default router;


