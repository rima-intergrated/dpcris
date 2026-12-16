import { body } from "express-validator";
import { TOKEN_AUDIENCE_VALUES } from "../utils/constants.js";

const audienceField = body("audience")
  .optional()
  .isIn(TOKEN_AUDIENCE_VALUES)
  .withMessage("audience must be web, field or consumer");

export const loginValidators = [
  body("email").trim().isEmail().withMessage("Valid email is required").normalizeEmail(),
  body("password").notEmpty().withMessage("Password is required"),
  audienceField,
];

export const mfaVerifyValidators = [
  body("email").optional().trim().isEmail().withMessage("Valid email is required").normalizeEmail(),
  body("userId").optional().trim().notEmpty().withMessage("userId is required"),
  body("code").trim().matches(/^\d{6}$/).withMessage("Enter the 6-digit MFA code"),
  audienceField,
];

export const registerValidators = [
  body("fullName").trim().isLength({ min: 2 }).withMessage("Full name is required"),
  body("email").trim().isEmail().withMessage("Valid email is required").normalizeEmail(),
  body("phone").optional().trim(),
  body("password").isLength({ min: 8 }).withMessage("Password must be at least 8 characters"),
];

export const setPasswordValidators = [
  body("token").trim().isLength({ min: 20, max: 120 }).withMessage("A valid link token is required"),
  body("password").isLength({ min: 8 }).withMessage("Password must be at least 8 characters"),
];

export const forgotPasswordValidators = [
  body("email").trim().isEmail().withMessage("Valid email is required").normalizeEmail(),
];

export const refreshValidators = [
  body("refreshToken").trim().notEmpty().withMessage("refreshToken is required"),
];
