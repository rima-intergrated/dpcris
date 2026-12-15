import { Router } from "express";
import { ingestAuth } from "../middleware/apiKeyAuth.js";
import { enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { uploadCsv } from "../middleware/upload.js";
import { createParcelValidators } from "../validators/parcel.validators.js";
import { batchEventsValidators, ingestEventValidators } from "../validators/ingest.validators.js";
import {
  ingestBulkCsv,
  ingestEventsBatch,
  ingestParcel,
  ingestParcelEvent,
} from "../controllers/ingest.controller.js";

const router = Router();

// Layer 3 bridge: API-key (external operator systems) OR JWT (field app/dashboard).
// enforceTenantScope runs after ingestAuth to normalize req.tenant for JWT callers;
// API-key callers already carry req.tenant from ingestAuth.
router.use(ingestAuth, enforceTenantScope);

router.post("/parcels", createParcelValidators, validate, ingestParcel);
router.post("/parcels/:trackingId/events", ingestEventValidators, validate, ingestParcelEvent);
router.post("/events/batch", batchEventsValidators, validate, ingestEventsBatch);
router.post("/parcels/bulk-csv", uploadCsv, ingestBulkCsv);

export default router;


