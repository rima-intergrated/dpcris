import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import {
  createApiClientValidators,
  createOperatorValidators,
  licenseSyncValidators,
  operatorIdParam,
  updateOperatorValidators,
} from "../validators/operator.validators.js";
import {
  createApiClient,
  createOperator,
  getOperator,
  listApiClients,
  listLicenseSyncHistory,
  listOperators,
  revokeApiClient,
  triggerLicenseSync,
  updateOperator,
} from "../controllers/operator.controller.js";
import { readFieldConfig, restoreFieldConfig, saveFieldConfig } from "../controllers/fieldConfig.controller.js";

const router = Router();

router.use(requireAuth, enforceTenantScope);

// Licensing sync must be declared before /:id so "license-sync" is not parsed as an id.
router.post(
  "/license-sync",
  requirePermission(PERMISSIONS.OPERATORS_LICENSE_SYNC),
  licenseSyncValidators,
  validate,
  triggerLicenseSync
);

router.get("/", requirePermission(PERMISSIONS.OPERATORS_READ), listOperators);
router.post("/", requirePermission(PERMISSIONS.OPERATORS_CREATE), createOperatorValidators, validate, createOperator);

// Configurable field-capture options (branches / service types / weight bands).
// Declared before /:id so "field-config" is not parsed as an operator id.
// Readable by anyone with operators:read; editable by roles holding
// operators:fieldConfig (field agents + operator admins by default).
router.get("/field-config", requirePermission(PERMISSIONS.OPERATORS_READ), readFieldConfig);
router.put("/field-config", requirePermission(PERMISSIONS.OPERATORS_FIELD_CONFIG), saveFieldConfig);
router.post("/field-config/reset", requirePermission(PERMISSIONS.OPERATORS_FIELD_CONFIG), restoreFieldConfig);

router.get("/:id", operatorIdParam, validate, getOperator);
router.patch(
  "/:id",
  requirePermission(PERMISSIONS.OPERATORS_UPDATE),
  updateOperatorValidators,
  validate,
  updateOperator
);

router.get("/:id/license-sync-history", operatorIdParam, validate, listLicenseSyncHistory);

router.post(
  "/:id/api-clients",
  requirePermission(PERMISSIONS.OPERATORS_API_KEY_MANAGE),
  createApiClientValidators,
  validate,
  createApiClient
);
router.get(
  "/:id/api-clients",
  requirePermission(PERMISSIONS.OPERATORS_API_KEY_MANAGE),
  operatorIdParam,
  validate,
  listApiClients
);
router.delete(
  "/:id/api-clients/:clientId",
  requirePermission(PERMISSIONS.OPERATORS_API_KEY_MANAGE),
  [param("id").isMongoId().withMessage("Invalid operator id"), param("clientId").isMongoId().withMessage("Invalid client id")],
  validate,
  revokeApiClient
);

export default router;
