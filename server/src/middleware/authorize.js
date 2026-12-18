import { ApiError } from "../utils/ApiError.js";
import { ROLE_PERMISSIONS, USER_ROLES } from "../utils/constants.js";
import { getEffectivePermissions } from "../services/rolePermissions.service.js";

/** Defaults-only check (code bundles). Route enforcement uses effective (DB-backed) permissions via requirePermission. */
export function hasPermission(role, permission) {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

/**
 * Permission-based variant of requireRole. Usage:
 * requirePermission(PERMISSIONS.PARCELS_WRITE)
 * Any one of the listed permissions grants access (same semantics as requireRole).
 * Checks the role's effective (database-backed, admin-editable) bundle.
 */
export function requirePermission(...allowedPermissions) {
  return async (req, res, next) => {
    if (!req.user) return next(new ApiError(401, "Authentication required"));
    try {
      const effective = await getEffectivePermissions(req.user.role);
      req.effectivePermissions = effective;
      if (!allowedPermissions.some((permission) => effective.includes(permission))) {
        return next(new ApiError(403, "Forbidden: insufficient permission"));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Restrict a route to tokens issued for the given login surface(s) (web/field/consumer). */
export function requireAudience(...allowedAudiences) {
  return (req, res, next) => {
    const audience = req.auth?.payload?.aud;
    if (audience && !allowedAudiences.includes(audience)) {
      const err = new ApiError(403, "This session was issued for a different app");
      err.code = "AUDIENCE_MISMATCH";
      return next(err);
    }
    next();
  };
}

/**
 * Role-based access control.
 * Usage: requireRole(USER_ROLES.MACRA_ADMIN, USER_ROLES.MACRA_OFFICER)
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, "Authentication required"));
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, "Forbidden: insufficient role"));
    }
    next();
  };
}

export const isMacraRole = (role) =>
  role === USER_ROLES.MACRA_ADMIN || role === USER_ROLES.MACRA_OFFICER;

export const isOperatorRole = (role) =>
  role === USER_ROLES.OPERATOR_ADMIN || role === USER_ROLES.FIELD_AGENT;

/**
 * Multi-tenant isolation guard.
 * - MACRA roles: global access (can optionally filter by operatorId query).
 * - Operator roles: MUST be scoped to their own operatorId; any other operatorId is rejected.
 * - Consumers: no operator tenant scope.
 *
 * Sets req.tenant = { operatorId, isGlobal } for downstream services/queries.
 */
export function enforceTenantScope(req, res, next) {
  // API clients (Layer 3) carry their own tenant binding â€” see apiKeyAuth.
  if (req.apiClient) {
    req.tenant = { operatorId: String(req.apiClient.operatorId), isGlobal: false };
    return next();
  }
  if (!req.user) return next(new ApiError(401, "Authentication required"));

  const role = req.user.role;
  if (isMacraRole(role)) {
    const requested = req.query.operatorId || req.body?.operatorId || null;
    req.tenant = { operatorId: requested || null, isGlobal: true };
    return next();
  }

  if (isOperatorRole(role)) {
    const ownOperatorId = req.user.operatorId ? String(req.user.operatorId) : null;
    if (!ownOperatorId) return next(new ApiError(403, "Operator account missing tenant binding"));

    const requested = req.query.operatorId || req.body?.operatorId || req.params?.operatorId || null;
    if (requested && String(requested) !== ownOperatorId) {
      return next(new ApiError(403, "Tenant isolation violation: cannot access another operator's data"));
    }
    req.tenant = { operatorId: ownOperatorId, isGlobal: false };
    return next();
  }

  // Consumers / other roles: no operator tenant scope
  req.tenant = { operatorId: null, isGlobal: false };
  next();
}

/**
 * Helper to build a Mongo filter that enforces tenant scope.
 * Pass the field name that holds the operator id (default "operatorId").
 * Works from req.tenant (set by enforceTenantScope / ingestAuth).
 */
export function tenantFilter(req, field = "operatorId") {
  const tenant = req?.tenant || null;
  if (tenant?.isGlobal) {
    return tenant.operatorId ? { [field]: tenant.operatorId } : {};
  }
  if (tenant?.operatorId) return { [field]: tenant.operatorId };
  if (req?.apiClient) return { [field]: String(req.apiClient.operatorId) };
  if (req?.user?.operatorId) return { [field]: String(req.user.operatorId) };
  throw new ApiError(403, "Tenant scope missing");
}

/**
 * Service-layer variant: build a tenant filter from a tenant object
 * ({ operatorId, isGlobal }) rather than an Express request.
 */
export function tenantFilterFrom(tenant, field = "operatorId") {
  if (!tenant) throw new ApiError(403, "Tenant scope missing");
  if (tenant.isGlobal) return tenant.operatorId ? { [field]: tenant.operatorId } : {};
  if (!tenant.operatorId) throw new ApiError(403, "Tenant scope missing");
  return { [field]: tenant.operatorId };
}

/**
 * Assert a specific resource belongs to the caller's tenant.
 * Returns true for MACRA (global); throws 403 for cross-tenant operator access.
 * Use 404-style hiding at the controller layer for single-resource reads;
 * this helper is for mutations where an explicit 403 is clearer.
 */
export function assertTenantAccess(req, resourceOperatorId) {
  if (!resourceOperatorId) return true;
  const owner = String(resourceOperatorId);
  if (req?.apiClient) {
    if (String(req.apiClient.operatorId) !== owner) {
      throw new ApiError(403, "Tenant isolation violation: cannot access another operator's data");
    }
    return true;
  }
  if (isMacraRole(req?.user?.role)) return true;
  const own = req?.user?.operatorId ? String(req.user.operatorId) : req?.tenant?.operatorId;
  if (!own || own !== owner) {
    throw new ApiError(403, "Tenant isolation violation: cannot access another operator's data");
  }
  return true;
}

/** Tenant object for a JWT user (no Express request needed). */
export function tenantForUser(user, requestedOperatorId = null) {
  if (!user) return null;
  if (isMacraRole(user.role)) {
    return { operatorId: requestedOperatorId ? String(requestedOperatorId) : null, isGlobal: true };
  }
  if (isOperatorRole(user.role)) {
    return { operatorId: user.operatorId ? String(user.operatorId) : null, isGlobal: false };
  }
  return { operatorId: null, isGlobal: false };
}

