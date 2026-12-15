import { z } from "zod";
import { parseCsvWithHeaders, parseBoolean } from "../utils/csv.js";
import { SERVICE_TYPE_VALUES } from "../utils/constants.js";
import { ApiError } from "../utils/ApiError.js";
import { createParcelRecord } from "./parcel.service.js";
import { recordAudit } from "./audit.service.js";
import { AUDIT_ACTIONS } from "../utils/constants.js";

export const MAX_CSV_ROWS = 1000;

export const REQUIRED_CSV_COLUMNS = [
  "origin",
  "origin_district",
  "destination",
  "destination_district",
  "service_type",
  "weight_band",
  "sender_name",
  "sender_phone",
  "receiver_name",
  "receiver_phone",
];

const csvRowSchema = z.object({
  origin: z.string().min(1, "origin is required"),
  originDistrict: z.string().min(1, "originDistrict is required"),
  destination: z.string().min(1, "destination is required"),
  destinationDistrict: z.string().min(1, "destinationDistrict is required"),
  serviceType: z.enum(SERVICE_TYPE_VALUES, { message: "serviceType must be a supported service type" }),
  weightBand: z.string().min(1, "weightBand is required"),
  weightKg: z.number().min(0).optional(),
  declaredValueMwk: z.number().min(0).optional(),
  appliedTariffMwk: z.number().min(0).optional(),
  senderName: z.string().min(1, "senderName is required"),
  senderPhone: z.string().min(5, "senderPhone is required"),
  senderEmail: z.string().email().optional().or(z.literal("")).transform((v) => v || undefined),
  senderAddress: z.string().optional(),
  receiverName: z.string().min(1, "receiverName is required"),
  receiverPhone: z.string().min(5, "receiverPhone is required"),
  receiverEmail: z.string().email().optional().or(z.literal("")).transform((v) => v || undefined),
  receiverAddress: z.string().optional(),
  notificationConsent: z.boolean(),
  consentSource: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

const ALIASES = {
  origin_district: ["origin_district", "origin_district_name", "from_district"],
  destination_district: ["destination_district", "destination_district_name", "to_district"],
  service_type: ["service_type", "servicetype"],
  weight_band: ["weight_band", "weightband"],
  weight_kg: ["weight_kg", "weightkg"],
  declared_value_mwk: ["declared_value_mwk", "declared_value"],
  applied_tariff_mwk: ["applied_tariff_mwk", "applied_tariff", "tariff_mwk"],
  sender_name: ["sender_name", "sender"],
  sender_phone: ["sender_phone", "senderphone"],
  sender_email: ["sender_email", "senderemail"],
  sender_address: ["sender_address", "senderaddress"],
  receiver_name: ["receiver_name", "recipient_name", "receiver"],
  receiver_phone: ["receiver_phone", "recipient_phone", "receiverphone"],
  receiver_email: ["receiver_email", "recipient_email", "receiveremail"],
  receiver_address: ["receiver_address", "recipient_address", "receiveraddress"],
  notification_consent: ["notification_consent", "consent", "notify_consent"],
  consent_source: ["consent_source"],
  idempotency_key: ["idempotency_key", "client_ref", "external_ref"],
};

function pickValue(values, canonical) {
  const candidates = ALIASES[canonical] || [canonical];
  for (const key of candidates) {
    if (values[key] !== undefined && values[key] !== "") return values[key];
  }
  return undefined;
}

/** Normalize + validate one CSV row. Returns { data } or { errors: [{field,message}] }. */
export function validateCsvRow(values) {
  const errors = [];
  const consentRaw = pickValue(values, "notification_consent");
  const consent = parseBoolean(consentRaw ?? "false");
  if (consent === undefined) {
    errors.push({ field: "notificationConsent", message: "notificationConsent must be true/false, yes/no, or 1/0" });
  }

  const payload = {
    origin: pickValue(values, "origin"),
    originDistrict: pickValue(values, "origin_district"),
    destination: pickValue(values, "destination"),
    destinationDistrict: pickValue(values, "destination_district"),
    serviceType: pickValue(values, "service_type")?.toUpperCase(),
    weightBand: pickValue(values, "weight_band"),
    weightKg: pickValue(values, "weight_kg") ? Number(pickValue(values, "weight_kg")) : undefined,
    declaredValueMwk: pickValue(values, "declared_value_mwk")
      ? Number(pickValue(values, "declared_value_mwk"))
      : undefined,
    appliedTariffMwk: pickValue(values, "applied_tariff_mwk")
      ? Number(pickValue(values, "applied_tariff_mwk"))
      : undefined,
    senderName: pickValue(values, "sender_name"),
    senderPhone: pickValue(values, "sender_phone"),
    senderEmail: pickValue(values, "sender_email") || "",
    senderAddress: pickValue(values, "sender_address"),
    receiverName: pickValue(values, "receiver_name"),
    receiverPhone: pickValue(values, "receiver_phone"),
    receiverEmail: pickValue(values, "receiver_email") || "",
    receiverAddress: pickValue(values, "receiver_address"),
    notificationConsent: consent === undefined ? false : consent,
    consentSource: pickValue(values, "consent_source") || "CSV_IMPORT",
    idempotencyKey: pickValue(values, "idempotency_key"),
  };

  const result = csvRowSchema.safeParse(payload);
  if (!result.success) {
    for (const issue of result.error.issues) {
      errors.push({ field: issue.path.join(".") || "row", message: issue.message });
    }
    return { data: null, errors };
  }
  if (errors.length) return { data: null, errors };
  return { data: result.data, errors: [] };
}

/**
 * Bulk-import parcels from CSV text for one tenant operator.
 * - Partial mode (default): valid rows import, invalid rows are reported.
 * - Atomic mode: any validation error aborts the whole import (nothing written).
 * Each row flows through the same compliance/tariff/SLA pipeline as single capture.
 */
export async function importParcelsFromCsv({
  csvText,
  operatorId,
  actor = {},
  req = null,
  atomic = false,
}) {
  const { headers, rows } = parseCsvWithHeaders(csvText);
  const missing = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));
  // Alias-tolerant header check: allow recipient_* spellings.
  const headerSet = new Set(headers);
  const aliasSatisfied = (canonical) =>
    headerSet.has(canonical) || (ALIASES[canonical] || []).some((a) => headerSet.has(a));
  const trulyMissing = REQUIRED_CSV_COLUMNS.filter((col) => !aliasSatisfied(col));
  if (headers.length === 0 || trulyMissing.length) {
    throw new ApiError(400, `CSV is missing required columns: ${(missing.length ? missing : trulyMissing).join(", ")}`, {
      requiredColumns: REQUIRED_CSV_COLUMNS,
      receivedHeaders: headers,
    });
  }
  if (rows.length > MAX_CSV_ROWS) {
    throw new ApiError(400, `CSV exceeds maximum of ${MAX_CSV_ROWS} rows`);
  }

  const validated = rows.map((row) => ({ rowNumber: row.rowNumber, ...validateCsvRow(row.values) }));

  const validationErrors = validated.flatMap((validatedRow) =>
    validatedRow.errors.map((rowError) => ({
      rowNumber: validatedRow.rowNumber,
      field: rowError.field,
      message: rowError.message,
    }))
  );

  if (atomic && validationErrors.length > 0) {
    return {
      totalRows: rows.length,
      imported: 0,
      failed: validationErrors.length,
      errors: validationErrors,
      parcels: [],
      atomic: true,
      aborted: true,
    };
  }

  const parcels = [];
  const importErrors = [...validationErrors];

  for (const entry of validated) {
    if (!entry.data) continue;
    const { idempotencyKey, ...data } = entry.data;
    try {
      const result = await createParcelRecord({
        data,
        operatorId,
        source: "CSV_IMPORT",
        idempotencyKey: idempotencyKey || null,
        actor,
        req,
      });
      parcels.push({
        rowNumber: entry.rowNumber,
        trackingId: result.parcel.trackingId,
        deduped: result.deduped,
      });
    } catch (err) {
      importErrors.push({
        rowNumber: entry.rowNumber,
        field: "row",
        message: err.message,
        ...(err.code ? { code: err.code } : {}),
      });
      if (atomic) {
        // Atomic contract is validation-level; mid-import failures (e.g. license)
        // are reported without rolling back already-imported rows in this prototype.
        importErrors.push({ rowNumber: entry.rowNumber, field: "row", message: "Atomic import halted after failure; previously imported rows were not rolled back" });
        break;
      }
    }
  }

  await recordAudit({
    req,
    actorType: actor.actorType || "USER",
    actorUserId: actor.userId || null,
    operatorId,
    action: AUDIT_ACTIONS.PARCEL_IMPORTED,
    entityType: "ParcelImport",
    summary: `CSV import: ${parcels.length}/${rows.length} rows imported for operator ${operatorId}`,
    after: { imported: parcels.length, failed: importErrors.length, totalRows: rows.length },
    metadata: { errors: importErrors.slice(0, 20) },
  });

  return {
    totalRows: rows.length,
    imported: parcels.length,
    failed: importErrors.length,
    errors: importErrors,
    parcels,
    atomic,
    aborted: false,
  };
}
