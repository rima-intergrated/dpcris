import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import { createSlaRuleValidators, slaRuleIdParam, updateSlaRuleValidators } from "../validators/sla.validators.js";
import { createSlaRule, evaluateOverdue, listSlaRules, updateSlaRule } from "../controllers/sla.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

router.get("/", requirePermission(PERMISSIONS.SLA_READ), listSlaRules);
// Batch SLA evaluation (declared before /:id PATCH semantics; POST-only so no clash).
router.post("/evaluate-overdue", requirePermission(PERMISSIONS.SLA_MANAGE), evaluateOverdue);
router.post("/", requirePermission(PERMISSIONS.SLA_MANAGE), createSlaRuleValidators, validate, createSlaRule);
router.patch("/:id", requirePermission(PERMISSIONS.SLA_MANAGE), [...slaRuleIdParam, ...updateSlaRuleValidators.slice(1)], validate, updateSlaRule);

export default router;
