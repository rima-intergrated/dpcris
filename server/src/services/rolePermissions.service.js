import { RolePermission } from "../models/RolePermission.js";
import { User } from "../models/User.js";
import { PERMISSION_VALUES, ROLE_PERMISSIONS, USER_ROLES, USER_ROLE_VALUES } from "../utils/constants.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Flexible role permissions.
 * - Defaults live in ROLE_PERMISSIONS (constants.js) and apply whenever a
 *   role has no RolePermission document.
 * - MACRA_ADMIN is the immutable super-admin: always all permissions,
 *   never editable (prevents lock-out of the platform itself).
 * - Effective permissions are read from the DB on every check (no cache),
 *   so changes apply immediately on every instance.
 */

export const ALL_PERMISSIONS = [...PERMISSION_VALUES];

export function defaultPermissionsFor(role) {
  return [...(ROLE_PERMISSIONS[role] || [])];
}

function roleError(status, message, code) {
  const err = new ApiError(status, message);
  err.code = code;
  return err;
}

/** Validate + normalise a proposed permission set for a role (canonical order, deduped). */
export function normalizePermissionSet(role, permissions) {
  if (!USER_ROLE_VALUES.includes(role)) {
    throw roleError(404, `Unknown role: ${role}`, "ROLE_NOT_FOUND");
  }
  if (role === USER_ROLES.MACRA_ADMIN) {
    throw roleError(403, "MACRA_ADMIN permissions are immutable — the super-admin always has every permission", "ROLE_IMMUTABLE");
  }
  if (!Array.isArray(permissions) || permissions.some((p) => typeof p !== "string")) {
    throw roleError(400, "permissions must be an array of permission strings", "INVALID_PERMISSIONS");
  }
  const unknown = [...new Set(permissions.filter((p) => !PERMISSION_VALUES.includes(p)))];
  if (unknown.length) {
    throw roleError(400, `Unknown permission(s): ${unknown.join(", ")}`, "UNKNOWN_PERMISSION");
  }
  return PERMISSION_VALUES.filter((p) => permissions.includes(p));
}

/** Effective permissions for a role: DB bundle if customised, else code defaults. */
export async function getEffectivePermissions(role) {
  if (role === USER_ROLES.MACRA_ADMIN) return [...ALL_PERMISSIONS];
  if (!USER_ROLE_VALUES.includes(role)) return [];
  const doc = await RolePermission.findOne({ role }).lean();
  if (!doc) return defaultPermissionsFor(role);
  return PERMISSION_VALUES.filter((p) => (doc.permissions || []).includes(p));
}

export async function updateRolePermissions(role, permissions, actorUserId) {
  const normalized = normalizePermissionSet(role, permissions);
  return RolePermission.findOneAndUpdate(
    { role },
    { permissions: normalized, updatedBy: actorUserId || null },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
}

export async function resetRolePermissions(role) {
  if (!USER_ROLE_VALUES.includes(role)) {
    throw roleError(404, `Unknown role: ${role}`, "ROLE_NOT_FOUND");
  }
  if (role === USER_ROLES.MACRA_ADMIN) {
    throw roleError(403, "MACRA_ADMIN permissions are immutable — the super-admin always has every permission", "ROLE_IMMUTABLE");
  }
  await RolePermission.deleteOne({ role });
  return defaultPermissionsFor(role);
}

/** Matrix payload for the Roles & Permissions admin UI. */
export async function listRoleSummaries() {
  const docs = await RolePermission.find({}).lean();
  const byRole = new Map(docs.map((doc) => [doc.role, doc]));
  return Promise.all(
    USER_ROLE_VALUES.map(async (role) => {
      const defaults = defaultPermissionsFor(role);
      const doc = byRole.get(role);
      const permissions =
        role === USER_ROLES.MACRA_ADMIN
          ? [...ALL_PERMISSIONS]
          : doc
            ? PERMISSION_VALUES.filter((p) => (doc.permissions || []).includes(p))
            : defaults;
      const defaultSet = new Set(defaults);
      const customized =
        role !== USER_ROLES.MACRA_ADMIN &&
        Boolean(doc) &&
        (permissions.length !== defaults.length || permissions.some((p) => !defaultSet.has(p)));
      return {
        role,
        permissions,
        defaults,
        customized,
        editable: role !== USER_ROLES.MACRA_ADMIN,
        userCount: await User.countDocuments({ role }),
        updatedAt: doc?.updatedAt || null,
      };
    })
  );
}
