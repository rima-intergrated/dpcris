import { asyncHandler } from "../utils/asyncHandler.js";
import { AUDIT_ACTIONS } from "../utils/constants.js";
import { recordAudit } from "../services/audit.service.js";
import { getFieldConfig, resetFieldConfig, updateFieldConfig } from "../services/fieldConfig.service.js";

/** The operator whose options are being read/edited: the caller's tenant (MACRA may pass ?operatorId=). */
function targetOperatorId(req) {
  return req.tenant?.operatorId || req.query?.operatorId || null;
}

/** GET /operators/field-config — branches, service types and weight bands used by the field app. */
export const readFieldConfig = asyncHandler(async (req, res) => {
  res.json(await getFieldConfig(targetOperatorId(req)));
});

/** PUT /operators/field-config — replace the operator's options (field agents and operator admins). */
export const saveFieldConfig = asyncHandler(async (req, res) => {
  const operatorId = targetOperatorId(req);
  const config = await updateFieldConfig(operatorId, req.body || {}, req.user._id);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.FIELD_CONFIG_UPDATED,
    entityType: "Operator",
    entityId: String(operatorId),
    summary: `Field options updated: ${config.branches.length} branches, ${config.serviceTypes.length} service types, ${config.weightBands.length} weight bands`,
    after: config,
  });
  res.json(config);
});

/** POST /operators/field-config/reset — back to system defaults. */
export const restoreFieldConfig = asyncHandler(async (req, res) => {
  const operatorId = targetOperatorId(req);
  const config = await resetFieldConfig(operatorId);
  await recordAudit({
    req,
    action: AUDIT_ACTIONS.FIELD_CONFIG_UPDATED,
    entityType: "Operator",
    entityId: String(operatorId),
    summary: "Field options reset to system defaults",
  });
  res.json(config);
});
