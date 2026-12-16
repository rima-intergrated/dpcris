import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { uploadEvidence } from "../middleware/upload.js";
import { PERMISSIONS } from "../utils/constants.js";
import {
  complaintIdParam,
  complaintMessageValidators,
  complaintRatingValidators,
  createComplaintValidators,
  evidenceIdParam,
  listComplaintsValidators,
  updateComplaintValidators,
} from "../validators/complaint.validators.js";
import {
  addComplaintMessage,
  createComplaint,
  downloadComplaintEvidence,
  exportEvidencePack,
  getComplaint,
  listComplaints,
  listMyComplaints,
  rateComplaint,
  updateComplaint,
  uploadComplaintEvidence,
} from "../controllers/complaint.controller.js";

const router = Router();
router.use(requireAuth, enforceTenantScope);

router.get("/", requirePermission(PERMISSIONS.COMPLAINTS_READ), listComplaintsValidators, validate, listComplaints);
router.post("/", requirePermission(PERMISSIONS.COMPLAINTS_CREATE), createComplaintValidators, validate, createComplaint);
router.get("/mine", requirePermission(PERMISSIONS.COMPLAINTS_READ_MINE), listComplaintsValidators, validate, listMyComplaints);
router.get(
  "/:id",
  requirePermission(PERMISSIONS.COMPLAINTS_READ, PERMISSIONS.COMPLAINTS_READ_OWN),
  complaintIdParam,
  validate,
  getComplaint
);
router.patch("/:id", requirePermission(PERMISSIONS.COMPLAINTS_MANAGE), updateComplaintValidators, validate, updateComplaint);
router.post(
  "/:id/rating",
  requirePermission(PERMISSIONS.COMPLAINTS_READ, PERMISSIONS.COMPLAINTS_READ_OWN),
  complaintRatingValidators,
  validate,
  rateComplaint
);
router.post("/:id/messages", requirePermission(PERMISSIONS.COMPLAINTS_MANAGE), complaintMessageValidators, validate, addComplaintMessage);
router.post(
  "/:id/evidence",
  requirePermission(PERMISSIONS.COMPLAINTS_MANAGE, PERMISSIONS.COMPLAINTS_READ_OWN),
  complaintIdParam,
  validate,
  uploadEvidence,
  uploadComplaintEvidence
);
router.get(
  "/:id/evidence/:evidenceId/download",
  requirePermission(PERMISSIONS.COMPLAINTS_READ, PERMISSIONS.COMPLAINTS_READ_OWN),
  [...complaintIdParam, ...evidenceIdParam],
  validate,
  downloadComplaintEvidence
);
router.get("/:id/evidence-pack", requirePermission(PERMISSIONS.COMPLAINTS_READ), complaintIdParam, validate, exportEvidencePack);

export default router;
