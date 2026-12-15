import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { uploadEvidence } from "../middleware/upload.js";
import { USER_ROLES } from "../utils/constants.js";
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

const readRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN];
const manageRoles = [USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN];

router.get("/", requireRole(...readRoles), listComplaintsValidators, validate, listComplaints);
router.post(
  "/",
  requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN, USER_ROLES.FIELD_AGENT, USER_ROLES.CONSUMER),
  createComplaintValidators,
  validate,
  createComplaint
);
router.get("/mine", requireRole(USER_ROLES.CONSUMER), listComplaintsValidators, validate, listMyComplaints);
router.get("/:id", requireRole(...readRoles, USER_ROLES.CONSUMER), complaintIdParam, validate, getComplaint);
router.patch("/:id", requireRole(...manageRoles), updateComplaintValidators, validate, updateComplaint);
router.post("/:id/rating", requireRole(...readRoles, USER_ROLES.CONSUMER), complaintRatingValidators, validate, rateComplaint);
router.post("/:id/messages", requireRole(...manageRoles), complaintMessageValidators, validate, addComplaintMessage);
router.post("/:id/evidence", requireRole(...manageRoles, USER_ROLES.CONSUMER), complaintIdParam, validate, uploadEvidence, uploadComplaintEvidence);
router.get(
  "/:id/evidence/:evidenceId/download",
  requireRole(...readRoles, USER_ROLES.CONSUMER),
  [...complaintIdParam, ...evidenceIdParam],
  validate,
  downloadComplaintEvidence
);
router.get("/:id/evidence-pack", requireRole(...readRoles), complaintIdParam, validate, exportEvidencePack);

export default router;


