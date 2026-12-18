// UI mirror of server ROLE_PERMISSIONS (server/src/utils/constants.js).
// Used only as a fallback to shape navigation/actions before /auth/me
// returns the role's effective (database-backed) permissions, which always
// win when present; the server always enforces permissions.
const ALL_PERMISSIONS = [
  "users:read", "users:write", "users:suspend",
  "dashboard:read", "audit:read",
  "guardrails:read", "guardrails:override",
  "operators:read", "operators:create", "operators:update", "operators:licenseSync", "operators:apiKeyManage",
  "operators:applicationsRead", "operators:applicationsManage", "operators:fieldConfig",
  "tariffs:read", "tariffs:manage", "sla:read", "sla:manage",
  "parcels:read", "parcels:write", "parcels:reserveIds",
  "complaints:read", "complaints:create", "complaints:readOwn", "complaints:readMine", "complaints:manage",
  "admin:anonymize", "roles:read", "roles:manage",
];

export const ROLE_PERMISSIONS = {
  MACRA_ADMIN: ALL_PERMISSIONS,
  MACRA_OFFICER: ALL_PERMISSIONS.filter(
    (permission) => permission !== "operators:create" && permission !== "admin:anonymize" && permission !== "roles:manage"
  ),
  OPERATOR_ADMIN: [
    "users:read", "users:write", "users:suspend",
    "dashboard:read", "audit:read", "guardrails:read",
    "operators:read", "operators:update", "operators:apiKeyManage",
    "tariffs:read", "tariffs:manage", "sla:read", "sla:manage",
    "parcels:read", "parcels:write", "parcels:reserveIds",
    "complaints:read", "complaints:create", "complaints:readOwn", "complaints:manage",
  ],
  FIELD_AGENT: ["operators:read", "tariffs:read", "sla:read", "parcels:read", "parcels:write", "parcels:reserveIds", "complaints:create"],
  CONSUMER: ["complaints:create", "complaints:readOwn", "complaints:readMine"],
};

export function hasPermission(role, permission) {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}
