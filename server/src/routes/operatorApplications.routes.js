import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import {
  convertOperatorApplicationValidators,
  createOperatorApplicationValidators,
  operatorApplicationIdParam,
  trackOperatorApplicationValidators,
  updateOperatorApplicationStatusValidators,
} from "../validators/operatorApplication.validators.js";
import {
  convertOperatorApplicationEndpoint,
  getOperatorApplication,
  listOperatorApplications,
  submitOperatorApplication,
  trackOperatorApplication,
  updateOperatorApplicationStatus,
} from "../controllers/operatorApplication.controller.js";

const router = Router();

// Public intake + status tracking (rate-limited at mount in app.js).
router.post("/", createOperatorApplicationValidators, validate, submitOperatorApplication);
router.get("/track", trackOperatorApplicationValidators, validate, trackOperatorApplication);

// Officer review / conversion.
router.use(requireAuth, enforceTenantScope);
router.get("/", requirePermission(PERMISSIONS.OPERATORS_APPLICATIONS_READ), listOperatorApplications);
router.get(
  "/:id",
  requirePermission(PERMISSIONS.OPERATORS_APPLICATIONS_READ),
  operatorApplicationIdParam,
  validate,
  getOperatorApplication
);
router.patch(
  "/:id/status",
  requirePermission(PERMISSIONS.OPERATORS_APPLICATIONS_MANAGE),
  updateOperatorApplicationStatusValidators,
  validate,
  updateOperatorApplicationStatus
);
router.post(
  "/:id/convert",
  requirePermission(PERMISSIONS.OPERATORS_CREATE),
  convertOperatorApplicationValidators,
  validate,
  convertOperatorApplicationEndpoint
);

export default router;
