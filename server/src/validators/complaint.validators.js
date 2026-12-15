import { body, param, query } from "express-validator";
import { COMPLAINT_CATEGORY_VALUES, COMPLAINT_STATUS_VALUES } from "../utils/constants.js";

export const complaintIdParam = [param("id").isMongoId().withMessage("Invalid complaint id")];

export const evidenceIdParam = [param("evidenceId").isMongoId().withMessage("Invalid evidence id")];

export const listComplaintsValidators = [
  query("page").optional().isInt({ min: 1 }).toInt(),
  query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
  query("status").optional().isIn(COMPLAINT_STATUS_VALUES).withMessage("Invalid status"),
  query("category").optional().isIn(COMPLAINT_CATEGORY_VALUES).withMessage("Invalid category"),
  query("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
  query("search").optional().trim(),
];

export const createComplaintValidators = [
  body("trackingId").optional().trim(),
  body("parcelId").optional({ nullable: true }).isMongoId().withMessage("Invalid parcelId"),
  body("operatorId").optional({ nullable: true }).isMongoId().withMessage("Invalid operatorId"),
  body("complainantName").trim().notEmpty().withMessage("Complainant name is required"),
  body("complainantPhone").trim().isLength({ min: 5 }).withMessage("Complainant phone is required"),
  body("complainantEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid complainantEmail").normalizeEmail(),
  body("category").isIn(COMPLAINT_CATEGORY_VALUES).withMessage("Invalid category"),
  body("description").trim().notEmpty().withMessage("Description is required"),
];

export const updateComplaintValidators = [
  param("id").isMongoId().withMessage("Invalid complaint id"),
  body("status").optional().isIn(COMPLAINT_STATUS_VALUES).withMessage("Invalid status"),
  body("resolutionNotes").optional().trim(),
];

export const complaintRatingValidators = [
  param("id").isMongoId().withMessage("Invalid complaint id"),
  body("rating").isInt({ min: 1, max: 5 }).withMessage("Rating must be between 1 and 5").toInt(),
  body("comment").optional().trim(),
];

export const complaintMessageValidators = [
  param("id").isMongoId().withMessage("Invalid complaint id"),
  body("message").trim().notEmpty().withMessage("Message is required"),
  body("isInternal").optional().isBoolean().withMessage("isInternal must be boolean"),
];
