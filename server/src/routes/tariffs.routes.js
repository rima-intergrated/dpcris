import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { createTariffValidators, tariffIdParam, updateTariffValidators } from "../validators/tariff.validators.js";
import { createTariff, deactivateTariff, listTariffs, updateTariff } from "../controllers/tariff.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

const readRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT];
const manageRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN];

router.get("/", requireRole(...readRoles), listTariffs);
router.post("/", requireRole(...manageRoles), createTariffValidators, validate, createTariff);
router.patch("/:id", requireRole(...manageRoles), updateTariffValidators, validate, updateTariff);
router.delete("/:id", requireRole(...manageRoles), tariffIdParam, validate, deactivateTariff);

export default router;


