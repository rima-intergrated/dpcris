import { body, param } from "express-validator";
import { SERVICE_TYPE_VALUES } from "../utils/constants.js";

export const createTariffValidators = [
  body("name").trim().notEmpty().withMessage("Tariff name is required"),
  body("serviceType").isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  body("originZone").optional().trim(),
  body("destinationZone").optional().trim(),
  body("weightBand").trim().notEmpty().withMessage("Weight band is required"),
  body("basePriceMwk").isFloat({ min: 0 }).withMessage("basePriceMwk must be >= 0").toFloat(),
  body("regulatoryFeeMwk").optional().isFloat({ min: 0 }).withMessage("regulatoryFeeMwk must be >= 0").toFloat(),
  body("regulatoryFeePct").optional().isFloat({ min: 0, max: 100 }).withMessage("regulatoryFeePct must be 0-100").toFloat(),
  body("effectiveFrom").isISO8601().withMessage("effectiveFrom must be ISO-8601").toDate(),
  body("effectiveTo").optional({ nullable: true }).isISO8601().withMessage("effectiveTo must be ISO-8601").toDate(),
  body("operatorId").optional({ nullable: true }).isMongoId().withMessage("Invalid operatorId"),
  body("isActive").optional().isBoolean().withMessage("isActive must be boolean"),
];

export const updateTariffValidators = [
  param("id").isMongoId().withMessage("Invalid tariff id"),
  body("name").optional().trim(),
  body("serviceType").optional().isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  body("basePriceMwk").optional().isFloat({ min: 0 }).toFloat(),
  body("regulatoryFeeMwk").optional().isFloat({ min: 0 }).toFloat(),
  body("regulatoryFeePct").optional().isFloat({ min: 0, max: 100 }).toFloat(),
  body("effectiveFrom").optional().isISO8601().toDate(),
  body("effectiveTo").optional({ nullable: true }).isISO8601().toDate(),
  body("isActive").optional().isBoolean(),
];

export const tariffIdParam = [param("id").isMongoId().withMessage("Invalid tariff id")];
