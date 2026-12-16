import { body, param } from "express-validator";
import { USER_ROLE_VALUES, USER_STATUS } from "../utils/constants.js";

export const createUserValidators = [
  body("fullName").trim().isLength({ min: 2 }).withMessage("Full name is required"),
  body("staffCode").optional({ checkFalsy: true }).trim().isLength({ max: 24 }).withMessage("staffCode is too long"),
  body("email").trim().isEmail().withMessage("Valid email is required").normalizeEmail(),
  body("phone").optional().trim(),
  // No password at creation: the user sets one via a single-use invite link.
  body("role").isIn(USER_ROLE_VALUES).withMessage("Invalid role"),
  body("operatorId").optional({ nullable: true }).isMongoId().withMessage("Invalid operatorId"),
  body("mfaEnabled").optional().isBoolean().withMessage("mfaEnabled must be boolean"),
];

export const anonymizeValidators = [
  body("days").optional().isInt({ min: 1, max: 3650 }).withMessage("days must be 1-3650").toInt(),
  body("dryRun").optional().isBoolean().withMessage("dryRun must be boolean"),
];

export const updateUserValidators = [
  param("id").isMongoId().withMessage("Invalid user id"),
  body("fullName").optional().trim().isLength({ min: 2 }).withMessage("Name too short"),
  body("staffCode").optional({ checkFalsy: true }).trim().isLength({ max: 24 }).withMessage("staffCode is too long"),
  body("phone").optional().trim(),
  body("role").optional().isIn(USER_ROLE_VALUES).withMessage("Invalid role"),
  body("operatorId").optional({ nullable: true }).isMongoId().withMessage("Invalid operatorId"),
  body("status").optional().isIn(Object.values(USER_STATUS)).withMessage("Invalid status"),
  body("mfaEnabled").optional().isBoolean().withMessage("mfaEnabled must be boolean"),
  // Passwords are only ever set via invite/reset links - never by an admin here.
];
