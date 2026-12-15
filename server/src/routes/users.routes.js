import { Router } from "express";
import { param } from "express-validator";
import { requireAuth } from "../middleware/auth.js";
import { requireRole, enforceTenantScope } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { USER_ROLES } from "../utils/constants.js";
import { createUserValidators, updateUserValidators } from "../validators/admin.validators.js";
import { createUser, listUsers, suspendUser, updateUser } from "../controllers/user.controller.js";

const router = Router();

router.use(requireAuth, enforceTenantScope);
router.get("/", requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN), listUsers);
router.post("/", requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN), createUserValidators, validate, createUser);
router.patch("/:id", requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN), updateUserValidators, validate, updateUser);
router.post("/:id/suspend", requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER, USER_ROLES.OPERATOR_ADMIN), [param("id").isMongoId().withMessage("Invalid user id")], validate, suspendUser);

export default router;


