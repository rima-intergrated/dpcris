import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import { createTariffValidators, tariffIdParam, updateTariffValidators } from "../validators/tariff.validators.js";
import { createTariff, deactivateTariff, listTariffs, updateTariff } from "../controllers/tariff.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

router.get("/", requirePermission(PERMISSIONS.TARIFFS_READ), listTariffs);
router.post("/", requirePermission(PERMISSIONS.TARIFFS_MANAGE), createTariffValidators, validate, createTariff);
router.patch("/:id", requirePermission(PERMISSIONS.TARIFFS_MANAGE), updateTariffValidators, validate, updateTariff);
router.delete("/:id", requirePermission(PERMISSIONS.TARIFFS_MANAGE), tariffIdParam, validate, deactivateTariff);

export default router;
