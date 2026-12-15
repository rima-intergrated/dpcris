import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { createSlaRuleValidators, slaRuleIdParam, updateSlaRuleValidators } from "../validators/sla.validators.js";
import { createSlaRule, evaluateOverdue, listSlaRules, updateSlaRule } from "../controllers/sla.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

const readRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT];
const manageRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN];

router.get("/", requireRole(...readRoles), listSlaRules);
// Batch SLA evaluation (declared before /:id PATCH semantics; POST-only so no clash).
router.post("/evaluate-overdue", requireRole(...manageRoles), evaluateOverdue);
router.post("/", requireRole(...manageRoles), createSlaRuleValidators, validate, createSlaRule);
router.patch("/:id", requireRole(...manageRoles), [...slaRuleIdParam, ...updateSlaRuleValidators.slice(1)], validate, updateSlaRule);

export default router;


