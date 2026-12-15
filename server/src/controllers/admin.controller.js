import { asyncHandler } from "../utils/asyncHandler.js";
import { anonymizeExpiredPii } from "../services/privacy.service.js";

/**
 * POST /api/v1/admin/anonymize-expired-pii { days?, dryRun? }
 * MACRA_ADMIN only (Data Protection Act retention job; schedule via cron in production).
 */
export const runAnonymization = asyncHandler(async (req, res) => {
  const result = await anonymizeExpiredPii({
    days: req.body?.days,
    dryRun: Boolean(req.body?.dryRun),
    req,
  });
  res.json(result);
});
