import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { enforceTenantScope, requireAudience, requirePermission } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { PERMISSIONS, TOKEN_AUDIENCES } from "../utils/constants.js";
import { createUserValidators, updateUserValidators } from "../validators/admin.validators.js";
import {
  createPasswordResetLink,
  createUser,
  listUsers,
  reactivateUser,
  resendInvite,
  suspendUser,
  updateUser,
} from "../controllers/user.controller.js";

const router = Router();

// User administration is a web (Command Centre / operator workspace) surface only.
router.use(requireAuth, enforceTenantScope, requireAudience(TOKEN_AUDIENCES.WEB));
router.get("/", requirePermission(PERMISSIONS.USERS_READ), listUsers);
router.post("/", requirePermission(PERMISSIONS.USERS_WRITE), createUserValidators, validate, createUser);
router.patch("/:id", requirePermission(PERMISSIONS.USERS_WRITE), updateUserValidators, validate, updateUser);
const userIdParam = [param("id").isMongoId().withMessage("Invalid user id")];
router.post("/:id/suspend", requirePermission(PERMISSIONS.USERS_SUSPEND), userIdParam, validate, suspendUser);
router.post("/:id/reactivate", requirePermission(PERMISSIONS.USERS_WRITE), userIdParam, validate, reactivateUser);
router.post("/:id/resend-invite", requirePermission(PERMISSIONS.USERS_WRITE), userIdParam, validate, resendInvite);
router.post("/:id/reset-password-link", requirePermission(PERMISSIONS.USERS_WRITE), userIdParam, validate, createPasswordResetLink);

export default router;
