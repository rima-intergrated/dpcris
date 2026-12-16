import { body, param, query } from "express-validator";
import {
  PARCEL_STATUS_VALUES,
  SERVICE_TYPE_VALUES,
  SLA_STATUS_VALUES,
} from "../utils/constants.js";

const phone = (field) =>
  body(field).trim().isLength({ min: 5 }).withMessage(`${field} is required`);

export const createParcelValidators = [
  body("origin").trim().notEmpty().withMessage("Origin is required"),
  body("originDistrict").trim().notEmpty().withMessage("Origin district is required"),
  body("destination").trim().notEmpty().withMessage("Destination is required"),
  body("destinationDistrict").trim().notEmpty().withMessage("Destination district is required"),
  body("serviceType").isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  body("weightBand").trim().notEmpty().withMessage("Weight band is required"),
  body("weightKg").optional().isFloat({ min: 0 }).withMessage("weightKg must be >= 0").toFloat(),
  body("declaredValueMwk").optional().isFloat({ min: 0 }).withMessage("declaredValueMwk must be >= 0").toFloat(),
  body("appliedTariffMwk").optional().isFloat({ min: 0 }).withMessage("appliedTariffMwk must be >= 0").toFloat(),
  body("senderName").trim().notEmpty().withMessage("Sender name is required"),
  phone("senderPhone"),
  body("senderEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid senderEmail").normalizeEmail(),
  body("senderAddress").optional().trim(),
  body("receiverName").trim().notEmpty().withMessage("Receiver name is required"),
  phone("receiverPhone"),
  body("receiverEmail").optional({ checkFalsy: true }).isEmail().withMessage("Invalid receiverEmail").normalizeEmail(),
  body("receiverAddress").optional().trim(),
  body("notificationConsent").trim().notEmpty().withMessage("Notification consent is required"),
  body("consentSource").optional().trim(),
  body("consentEvidence").optional().trim(),
  body("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
  body("idempotencyKey").optional().trim(),
  // Offline-issued IDs from a reserved block. Format/allocation are validated
  // in the service for FIELD_APP captures; ingest clients may send their own
  // reference here, which is ignored (server assigns the tracking ID).
  body("trackingId").optional({ checkFalsy: true }).trim().isLength({ max: 40 }).withMessage("trackingId is too long"),
  body("deviceId").optional({ checkFalsy: true }).trim().isLength({ max: 80 }).withMessage("deviceId is too long"),
];

export const reserveIdBlockValidators = [
  body("deviceId").trim().isLength({ min: 3, max: 80 }).withMessage("deviceId is required (3-80 chars)"),
  body("size").optional().isInt({ min: 1, max: 500 }).withMessage("size must be between 1 and 500").toInt(),
  body("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
];

export const parcelTrackingValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
];

export const parcelEventValidators = [
  param("trackingId").trim().notEmpty().withMessage("Tracking ID is required"),
  body("eventType").isIn(PARCEL_STATUS_VALUES).withMessage("Invalid eventType"),
  body("eventTime").optional().isISO8601().withMessage("eventTime must be ISO-8601").toDate(),
  body("location").optional().trim(),
  body("notes").optional().trim(),
  body("idempotencyKey").optional().trim(),
];

export const listParcelValidators = [
  query("page").optional().isInt({ min: 1 }).toInt(),
  query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
  query("status").optional().isIn(PARCEL_STATUS_VALUES).withMessage("Invalid status"),
  query("slaStatus").optional().isIn(SLA_STATUS_VALUES).withMessage("Invalid slaStatus"),
  query("serviceType").optional().isIn(SERVICE_TYPE_VALUES).withMessage("Invalid serviceType"),
  query("operatorId").optional().isMongoId().withMessage("Invalid operatorId"),
  query("destinationDistrict").optional().trim(),
  query("originDistrict").optional().trim(),
  query("search").optional().trim(),
];
