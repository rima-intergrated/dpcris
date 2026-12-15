import { Router } from "express";
import { body } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import {
  createParcelValidators,
  listParcelValidators,
  parcelEventValidators,
  parcelTrackingValidators,
} from "../validators/parcel.validators.js";
import {
  appendEvent,
  createParcel,
  getParcel,
  listParcelEvents,
  listParcels,
  reevaluateSla,
  syncParcels,
} from "../controllers/parcel.controller.js";

const router = Router();

router.use(requireAuth, enforceTenantScope);

const readRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT];
const writeRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT];

router.get("/", requireRole(...readRoles), listParcelValidators, validate, listParcels);
router.post("/", requireRole(...writeRoles), createParcelValidators, validate, createParcel);

// Offline-first batch sync for the field-agent app.
router.post(
  "/sync",
  requireRole(...writeRoles),
  [
    body("parcels").optional().isArray().withMessage("parcels must be an array"),
    body("events").optional().isArray().withMessage("events must be an array"),
  ],
  validate,
  syncParcels
);

router.get("/:trackingId", requireRole(...readRoles), parcelTrackingValidators, validate, getParcel);
router.get("/:trackingId/events", requireRole(...readRoles), parcelTrackingValidators, validate, listParcelEvents);
router.post("/:trackingId/events", requireRole(...writeRoles), parcelEventValidators, validate, appendEvent);
router.post("/:trackingId/reevaluate-sla", requireRole(...readRoles), parcelTrackingValidators, validate, reevaluateSla);

export default router;


