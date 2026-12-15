import { body, param } from "express-validator";
import { SERVICE_TYPE_VALUES } from "../utils/constants.js";

export const createSlaRuleValidators = [
  body("name").trim().notEmpty().withMessage("Rule name is required"),
  body("serviceType").isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  body("operatorId").optional({ nullable: true }).isMongoId().withMessage("Invalid operatorId"),
  body("originZone").optional().trim(),
  body("destinationZone").optional().trim(),
  body("maxTransitHours").isInt({ min: 1 }).withMessage("maxTransitHours must be >= 1").toInt(),
  body("atRiskThresholdPct").optional().isInt({ min: 1, max: 100 }).toInt(),
  body("isActive").optional().isBoolean(),
  body("ruleConfig").optional().isObject().withMessage("ruleConfig must be an object"),
];

export const updateSlaRuleValidators = [
  param("id").isMongoId().withMessage("Invalid rule id"),
  body("name").optional().trim(),
  body("serviceType").optional().isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  body("maxTransitHours").optional().isInt({ min: 1 }).toInt(),
  body("atRiskThresholdPct").optional().isInt({ min: 1, max: 100 }).toInt(),
  body("isActive").optional().isBoolean(),
  body("ruleConfig").optional().isObject(),
];

export const slaRuleIdParam = [param("id").isMongoId().withMessage("Invalid rule id")];
