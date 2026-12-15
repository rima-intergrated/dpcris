import { body, param, query } from "express-validator";

export const guardrailIdParam = [param("id").isMongoId().withMessage("Invalid guardrail action id")];

export const listGuardrailsValidators = [
  query("page").optional().isInt({ min: 1 }).toInt(),
  query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
  query("status").optional().isIn(["TRIGGERED", "OVERRIDDEN", "RESOLVED"]).withMessage("Invalid status"),
  query("severity").optional().isIn(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).withMessage("Invalid severity"),
  query("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
  query("parcelId").optional().isMongoId().withMessage("Invalid parcelId"),
  query("ruleKey").optional().trim(),
];

export const overrideGuardrailValidators = [
  param("id").isMongoId().withMessage("Invalid guardrail action id"),
  body("reason").trim().isLength({ min: 5 }).withMessage("An override reason (min 5 characters) is required"),
];

export const resolveGuardrailValidators = [
  param("id").isMongoId().withMessage("Invalid guardrail action id"),
  body("notes").optional().trim(),
];
