import { body, param } from "express-validator";
import { PARCEL_STATUS_VALUES } from "../utils/constants.js";

export const ingestEventValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("eventType").isIn(PARCEL_STATUS_VALUES).withMessage("Invalid eventType"),
  body("eventTime").optional().isISO8601().withMessage("eventTime must be ISO-8601").toDate(),
  body("location").optional().trim(),
  body("notes").optional().trim(),
  body("idempotencyKey").optional().trim(),
];

export const batchEventsValidators = [
  body("events").isArray({ min: 1, max: 500 }).withMessage("events must be a non-empty array (max 500)"),
  body("events.*.trackingId").trim().notEmpty().withMessage("Each event requires trackingId"),
  body("events.*.eventType").isIn(PARCEL_STATUS_VALUES).withMessage("Invalid eventType in batch"),
];
