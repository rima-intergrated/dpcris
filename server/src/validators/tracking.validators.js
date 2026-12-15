import { body, param } from "express-validator";

export const trackingIdParam = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
];

export const requestOtpValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("phone").trim().isLength({ min: 9 }).withMessage("A valid phone number is required"),
];

export const verifyOtpValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("phone").trim().isLength({ min: 9 }).withMessage("A valid phone number is required"),
  body("code").trim().matches(/^\d{6}$/).withMessage("Enter the 6-digit code"),
];

export const consentValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("notificationConsent").trim().notEmpty().withMessage("notificationConsent is required"),
];

export const parcelRatingValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("rating").isInt({ min: 1, max: 5 }).withMessage("Rating must be 1-5").toInt(),
  body("comment").optional().trim(),
];

export const chatbotMessageValidators = [
  body("message").trim().notEmpty().withMessage("Message is required"),
  body("trackingId").optional().trim(),
  body("phone").optional().trim(),
  body("otpCode").optional().trim(),
  body("trackingToken").optional().trim(),
  body("language").optional().isIn(["en", "ny"]).withMessage("language must be en or ny"),
];
