import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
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

const router = Router();

router.use(requireAuth, enforceTenantScope);

// Licensing sync must be declared before /:id so "license-sync" is not parsed as an id.
router.post(
  "/license-sync",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER),
  licenseSyncValidators,
  validate,
  triggerLicenseSync
);

router.get("/", requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT), listOperators);
router.post("/", requireRole(USER_ROLES.MACRA_ADMIN), createOperatorValidators, validate, createOperator);
router.get("/:id", operatorIdParam, validate, getOperator);
router.patch(
  "/:id",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  updateOperatorValidators,
  validate,
  updateOperator
);

router.get("/:id/license-sync-history", operatorIdParam, validate, listLicenseSyncHistory);

router.post(
  "/:id/api-clients",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  createApiClientValidators,
  validate,
  createApiClient
);
router.get(
  "/:id/api-clients",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  operatorIdParam,
  validate,
  listApiClients
);
router.delete(
  "/:id/api-clients/:clientId",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN),
  [param("id").isMongoId().withMessage("Invalid operator id"), param("clientId").isMongoId().withMessage("Invalid client id")],
  validate,
  revokeApiClient
);

export default router;


