import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireAudience, requirePermission } from "../middleware/authorize.js";
import { PERMISSIONS, TOKEN_AUDIENCES } from "../utils/constants.js";
import { listRoles, resetRole, updateRole } from "../controllers/roles.controller.js";

const router = Router();

// Roles & permissions are a web (Command Centre) surface only.
router.use(requireAuth, requireAudience(TOKEN_AUDIENCES.WEB));
router.get("/", requirePermission(PERMISSIONS.ROLES_READ), listRoles);
router.put("/:role/permissions", requirePermission(PERMISSIONS.ROLES_MANAGE), updateRole);
router.post("/:role/reset", requirePermission(PERMISSIONS.ROLES_MANAGE), resetRole);

export default router;
