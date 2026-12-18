import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, PERMISSION_VALUES } from "../utils/constants.js";
import { recordAudit } from "../services/audit.service.js";
import {
  listRoleSummaries,
  resetRolePermissions,
  updateRolePermissions,
} from "../services/rolePermissions.service.js";

/** GET /roles — every role, its effective + default permission bundles, and user counts. */
export const listRoles = asyncHandler(async (_req, res) => {
  const roles = await listRoleSummaries();
  res.json({ roles, permissions: PERMISSION_VALUES });
});

/** PUT /roles/:role/permissions — replace a role's bundle (MACRA_ADMIN immutable, enforced in the service). */
export const updateRole = asyncHandler(async (req, res) => {
  const { role } = req.params;
  const doc = await updateRolePermissions(role, req.body?.permissions, req.user._id);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.ROLE_PERMISSIONS_UPDATED,
    entityType: "Role",
    entityId: role,
    summary: `Updated permissions for role ${role} (${doc.permissions.length} granted)`,
    after: { permissions: doc.permissions },
  });
  res.json({ role, permissions: doc.permissions, customized: true });
});

/** POST /roles/:role/reset — discard the custom bundle and restore code defaults. */
export const resetRole = asyncHandler(async (req, res) => {
  const { role } = req.params;
  const permissions = await resetRolePermissions(role);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.ROLE_PERMISSIONS_RESET,
    entityType: "Role",
    entityId: role,
    summary: `Reset permissions for role ${role} to system defaults`,
    after: { permissions },
  });
  res.json({ role, permissions, customized: false });
});
