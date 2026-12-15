import { query } from "express-validator";

export const dashboardSummaryValidators = [
  query("days").optional().isInt({ min: 1, max: 90 }).withMessage("days must be 1-90").toInt(),
  query("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
];
