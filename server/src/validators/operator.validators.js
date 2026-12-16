import { body, param } from "express-validator";
import { LICENSE_STATUS_VALUES } from "../utils/constants.js";

const licenseDate = (field) =>
  body(field).optional({ nullable: true }).isISO8601().withMessage(`${field} must be ISO-8601`).toDate();

export const createOperatorValidators = [
  body("code").trim().matches(/^[A-Za-z0-9]{2,10}$/).withMessage("Operator code must be 2-10 letters/digits (no spaces)"),
  body("name").trim().notEmpty().withMessage("Operator name is required"),
  body("tradingName").optional().trim(),
  body("licenseNumber").trim().notEmpty().withMessage("License number is required"),
  body("licenseStatus").optional().isIn(LICENSE_STATUS_VALUES).withMessage("Invalid licenseStatus"),
  licenseDate("licenseIssuedAt"),
  licenseDate("licenseExpiresAt"),
  body("contactEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid contactEmail").normalizeEmail(),
  body("contactPhone").optional().trim(),
  body("address").optional().trim(),
  body("district").optional().trim(),
  body("isActive").optional().isBoolean().withMessage("isActive must be boolean"),
];

export const updateOperatorValidators = [
  param("id").isMongoId().withMessage("Invalid operator id"),
  body("name").optional().trim().notEmpty(),
  body("tradingName").optional().trim(),
  body("licenseStatus").optional().isIn(LICENSE_STATUS_VALUES).withMessage("Invalid licenseStatus"),
  licenseDate("licenseIssuedAt"),
  licenseDate("licenseExpiresAt"),
  body("contactEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid contactEmail").normalizeEmail(),
  body("contactPhone").optional().trim(),
  body("address").optional().trim(),
  body("district").optional().trim(),
  body("isActive").optional().isBoolean().withMessage("isActive must be boolean"),
];

export const createApiClientValidators = [
  param("id").isMongoId().withMessage("Invalid operator id"),
  body("name").trim().notEmpty().withMessage("API client name is required"),
];

export const licenseSyncValidators = [
  body("operatorIds").optional().isArray().withMessage("operatorIds must be an array"),
  body("operatorIds.*").optional().isMongoId().withMessage("Invalid operator id"),
  body("licenses").optional().isArray().withMessage("licenses must be an array"),
];

export const operatorIdParam = [param("id").isMongoId().withMessage("Invalid operator id")];
