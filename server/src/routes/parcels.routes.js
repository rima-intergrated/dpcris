import { Router } from "express";
import { body } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS } from "../utils/constants.js";
import {
  createParcelValidators,
  listParcelValidators,
  parcelEventValidators,
  parcelTrackingValidators,
  reserveIdBlockValidators,
} from "../validators/parcel.validators.js";
import {
  appendEvent,
  createParcel,
  getParcel,
  listParcelEvents,
  listParcels,
  reevaluateSla,
  reserveIdBlock,
  syncParcels,
} from "../controllers/parcel.controller.js";

const router = Router();

router.use(requireAuth, enforceTenantScope);

router.get("/", requirePermission(PERMISSIONS.PARCELS_READ), listParcelValidators, validate, listParcels);
router.post("/", requirePermission(PERMISSIONS.PARCELS_WRITE), createParcelValidators, validate, createParcel);

// Reserve a block of tracking-ID sequence numbers for offline issuance on one device.
router.post(
  "/id-blocks",
  requirePermission(PERMISSIONS.PARCELS_RESERVE_IDS),
  reserveIdBlockValidators,
  validate,
  reserveIdBlock
);

// Offline-first batch sync for the field-agent app.
router.post(
  "/sync",
  requirePermission(PERMISSIONS.PARCELS_WRITE),
  [
    body("parcels").optional().isArray().withMessage("parcels must be an array"),
    body("events").optional().isArray().withMessage("events must be an array"),
  ],
  validate,
  syncParcels
);

router.get("/:trackingId", requirePermission(PERMISSIONS.PARCELS_READ), parcelTrackingValidators, validate, getParcel);
router.get("/:trackingId/events", requirePermission(PERMISSIONS.PARCELS_READ), parcelTrackingValidators, validate, listParcelEvents);
router.post("/:trackingId/events", requirePermission(PERMISSIONS.PARCELS_WRITE), parcelEventValidators, validate, appendEvent);
router.post("/:trackingId/reevaluate-sla", requirePermission(PERMISSIONS.PARCELS_READ), parcelTrackingValidators, validate, reevaluateSla);

export default router;
