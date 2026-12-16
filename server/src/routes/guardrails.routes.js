import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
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

router.get("/", requirePermission(PERMISSIONS.GUARDRAILS_READ), listGuardrailsValidators, validate, listGuardrailActions);
router.get("/:id", requirePermission(PERMISSIONS.GUARDRAILS_READ), guardrailIdParam, validate, getGuardrailAction);
router.post("/:id/override", requirePermission(PERMISSIONS.GUARDRAILS_OVERRIDE), overrideGuardrailValidators, validate, overrideGuardrail);
router.post("/:id/resolve", requirePermission(PERMISSIONS.GUARDRAILS_OVERRIDE), resolveGuardrailValidators, validate, resolveGuardrail);

export default router;
