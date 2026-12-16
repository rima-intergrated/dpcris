import crypto from "crypto";
import { Operator } from "../models/Operator.js";
import { ApiClient } from "../models/ApiClient.js";
import { LicenseSyncRecord } from "../models/LicenseSyncRecord.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS, USER_ROLES } from "../utils/constants.js";
import { isMacraRole } from "../middleware/authorize.js";
import { sha256Hash } from "../utils/helpers.js";
import { recordAudit } from "../services/audit.service.js";
import { syncLicensing } from "../services/licensing.service.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";

function assertOperatorAccess(req, operatorId) {
  if (isMacraRole(req.user?.role)) return true;
  if (req.apiClient) {
    if (String(req.apiClient.operatorId) !== String(operatorId)) {
      throw new ApiError(403, "Tenant isolation violation");
    }
    return true;
  }
  if (req.user?.role === USER_ROLES.OPERATOR_ADMIN || req.user?.role === USER_ROLES.FIELD_AGENT) {
    if (String(req.user.operatorId) !== String(operatorId)) {
      throw new ApiError(403, "Tenant isolation violation: cannot access another operator");
    }
    return true;
  }
  throw new ApiError(403, "Forbidden");
}

export const listOperators = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (!isMacraRole(req.user.role) && req.user.operatorId) {
    filter._id = req.user.operatorId;
  }
  if (req.query.licenseStatus) filter.licenseStatus = req.query.licenseStatus;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === "true";

  const [items, total] = await Promise.all([
    Operator.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Operator.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getOperator = asyncHandler(async (req, res) => {
  const operator = await Operator.findById(req.params.id);
  if (!operator) throw new ApiError(404, "Operator not found");
  assertOperatorAccess(req, operator._id);
  res.json({ operator });
});

export const createOperator = asyncHandler(async (req, res) => {
  const body = { ...req.body, code: String(req.body.code).toUpperCase() };
  if (body.licenseStatus === "VALID" && !body.licenseExpiresAt) {
    throw new ApiError(400, "licenseExpiresAt is required when licenseStatus is VALID");
  }
  const existing = await Operator.findOne({
    $or: [{ code: body.code }, { licenseNumber: body.licenseNumber }],
  });
  if (existing) throw new ApiError(409, "Operator code or license number already exists");

  const operator = await Operator.create(body);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.OPERATOR_CREATED,
    entityType: "Operator",
    entityId: String(operator._id),
    operatorId: operator._id,
    summary: `Created operator ${operator.code} (${operator.name})`,
    after: { code: operator.code, licenseNumber: operator.licenseNumber, licenseStatus: operator.licenseStatus },
  });
  res.status(201).json({ operator });
});

export const updateOperator = asyncHandler(async (req, res) => {
  const operator = await Operator.findById(req.params.id);
  if (!operator) throw new ApiError(404, "Operator not found");
  assertOperatorAccess(req, operator._id);

  const before = { licenseStatus: operator.licenseStatus, name: operator.name };
  const isMacra = isMacraRole(req.user.role);
  // License/code fields are MACRA-only; operator admins may fix contact details.
  const macraOnly = ["licenseStatus", "licenseIssuedAt", "licenseExpiresAt", "isActive"];
  const operatorAllowed = ["tradingName", "contactEmail", "contactPhone", "address", "district"];
  const allowed = isMacra ? [...operatorAllowed, ...macraOnly, "name"] : operatorAllowed;
  for (const key of allowed) {
    if (req.body[key] !== undefined) operator[key] = req.body[key];
  }
  await operator.save();

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.OPERATOR_UPDATED,
    entityType: "Operator",
    entityId: String(operator._id),
    operatorId: operator._id,
    summary: `Updated operator ${operator.code}`,
    before,
    after: { licenseStatus: operator.licenseStatus, name: operator.name },
  });
  res.json({ operator });
});

// ---- MACRA licensing sync (Layer 3 mock) ----

export const triggerLicenseSync = asyncHandler(async (req, res) => {
  const result = await syncLicensing({
    req,
    operatorIds: req.body?.operatorIds || null,
    licenses: req.body?.licenses || null,
  });
  res.json(result);
});

export const listLicenseSyncHistory = asyncHandler(async (req, res) => {
  const operator = await Operator.findById(req.params.id);
  if (!operator) throw new ApiError(404, "Operator not found");
  assertOperatorAccess(req, operator._id);
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { operatorId: operator._id };
  const [items, total] = await Promise.all([
    LicenseSyncRecord.find(filter).sort({ syncedAt: -1 }).skip(skip).limit(limit).lean(),
    LicenseSyncRecord.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

// ---- API clients (Layer 3 ingestion credentials) ----

export const createApiClient = asyncHandler(async (req, res) => {
  const operator = await Operator.findById(req.params.id);
  if (!operator) throw new ApiError(404, "Operator not found");
  assertOperatorAccess(req, operator._id);

  const rawKey = `dpcris_${crypto.randomBytes(24).toString("hex")}`;
  const client = await ApiClient.create({
    operatorId: operator._id,
    name: req.body.name,
    keyHash: sha256Hash(rawKey),
    keyPrefix: rawKey.slice(0, 12),
  });

  await recordAudit({
    req,
    action: AUDIT_ACTIONS.API_KEY_CREATED,
    entityType: "ApiClient",
    entityId: String(client._id),
    operatorId: operator._id,
    summary: `Created API key for operator ${operator.code}: ${req.body.name}`,
    after: { name: client.name, keyPrefix: client.keyPrefix },
  });

  // Raw key is returned exactly once.
  res.status(201).json({
    apiClient: { ...client.toObject(), keyHash: undefined },
    apiKey: rawKey,
    warning: "Store this key securely ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â it will not be shown again. Present it via the x-api-key header.",
  });
});

export const listApiClients = asyncHandler(async (req, res) => {
  const operator = await Operator.findById(req.params.id);
  if (!operator) throw new ApiError(404, "Operator not found");
  assertOperatorAccess(req, operator._id);
  const items = await ApiClient.find({ operatorId: operator._id })
    .select("-keyHash")
    .sort({ createdAt: -1 })
    .lean();
  res.json({ data: items });
});

export const revokeApiClient = asyncHandler(async (req, res) => {
  const client = await ApiClient.findOne({ _id: req.params.clientId, operatorId: req.params.id });
  if (!client) throw new ApiError(404, "API client not found");
  assertOperatorAccess(req, client.operatorId);
  client.isActive = false;
  client.revokedAt = new Date();
  await client.save();
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.API_KEY_REVOKED,
    entityType: "ApiClient",
    entityId: String(client._id),
    operatorId: client.operatorId,
    severity: "WARN",
    summary: `Revoked API key ${client.keyPrefix} for operator ${client.operatorId}`,
  });
  res.json({ apiClient: { ...client.toObject(), keyHash: undefined } });
});



