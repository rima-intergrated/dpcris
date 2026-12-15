import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import {
  guardrailIdParam,
  listGuardrailsValidators,
  overrideGuardrailValidators,
  resolveGuardrailValidators,
} from "../validators/guardrail.validators.js";
import {
  getGuardrailAction,
  listGuardrailActions,
  overrideGuardrail,
  resolveGuardrail,
} from "../controllers/guardrail.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

const readRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN];
const macraRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER];

router.get("/", requireRole(...readRoles), listGuardrailsValidators, validate, listGuardrailActions);
router.get("/:id", requireRole(...readRoles), guardrailIdParam, validate, getGuardrailAction);
router.post("/:id/override", requireRole(...macraRoles), overrideGuardrailValidators, validate, overrideGuardrail);
router.post("/:id/resolve", requireRole(...macraRoles), resolveGuardrailValidators, validate, resolveGuardrail);

export default router;


