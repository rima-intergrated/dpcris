import { body, param, query } from "express-validator";
import { LICENSE_STATUS_VALUES, OPERATOR_APPLICATION_STATUS } from "../utils/constants.js";

const operatorCode = (field) =>
  body(field)
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[A-Za-z0-9]{2,10}$/)
    .withMessage(`${field} must be 2-10 letters/digits (no spaces)`);

export const createOperatorApplicationValidators = [
  body("name").trim().isLength({ min: 2, max: 160 }).withMessage("Company legal name is required"),
  body("tradingName").optional({ checkFalsy: true }).trim().isLength({ max: 160 }),
  operatorCode("proposedCode"),
  body("licenseNumber").optional({ checkFalsy: true }).trim().isLength({ max: 40 }).withMessage("licenseNumber is too long"),
  body("contactName").trim().isLength({ min: 2 }).withMessage("Contact person name is required"),
  body("contactEmail").trim().isEmail().withMessage("A valid contact email is required").normalizeEmail(),
  body("contactPhone").trim().isLength({ min: 5 }).withMessage("Contact phone is required"),
  body("district").optional({ checkFalsy: true }).trim().isLength({ max: 80 }),
  body("address").optional({ checkFalsy: true }).trim().isLength({ max: 240 }),
  body("licensingReference").optional({ checkFalsy: true }).trim().isLength({ max: 80 }),
  body("notes").optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
  body("declarationAccepted")
    .custom((value) => value === true || value === "true")
    .withMessage("Please confirm the declaration to submit your application"),
];

export const trackOperatorApplicationValidators = [
  query("reference").trim().notEmpty().withMessage("reference is required"),
  query("email").trim().isEmail().withMessage("A valid email is required").normalizeEmail(),
];

export const operatorApplicationIdParam = [
  param("id").isMongoId().withMessage("Invalid operator application id"),
];

export const updateOperatorApplicationStatusValidators = [
  ...operatorApplicationIdParam,
  body("status")
    .isIn([OPERATOR_APPLICATION_STATUS.UNDER_REVIEW, OPERATOR_APPLICATION_STATUS.APPROVED, OPERATOR_APPLICATION_STATUS.REJECTED])
    .withMessage("status must be UNDER_REVIEW, APPROVED or REJECTED (conversion creates the operator)"),
  body("decisionReason").optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
];

export const convertOperatorApplicationValidators = [
  ...operatorApplicationIdParam,
  body("code").trim().matches(/^[A-Za-z0-9]{2,10}$/).withMessage("Operator code must be 2-10 letters/digits (no spaces)"),
  body("name").optional({ checkFalsy: true }).trim().isLength({ min: 2 }),
  body("tradingName").optional({ checkFalsy: true }).trim(),
  body("licenseNumber").trim().notEmpty().withMessage("License number is required to convert an application"),
  body("licenseStatus").optional().isIn(LICENSE_STATUS_VALUES).withMessage("Invalid licenseStatus"),
  body("licenseIssuedAt").optional({ nullable: true }).isISO8601().withMessage("licenseIssuedAt must be ISO-8601").toDate(),
  body("licenseExpiresAt").optional({ nullable: true }).isISO8601().withMessage("licenseExpiresAt must be ISO-8601").toDate(),
  body("contactEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid contactEmail").normalizeEmail(),
  body("contactPhone").optional({ checkFalsy: true }).trim(),
  body("district").optional({ checkFalsy: true }).trim(),
  body("address").optional({ checkFalsy: true }).trim(),
  body("adminFullName").trim().isLength({ min: 2 }).withMessage("First operator admin full name is required"),
  body("adminEmail").trim().isEmail().withMessage("A valid first admin email is required").normalizeEmail(),
  body("adminPhone").optional({ checkFalsy: true }).trim(),
];
