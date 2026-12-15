import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isMacraRole } from "../middleware/authorize.js";
import {
  appendParcelStatusEvent,
  createParcelRecord,
  getParcelByTrackingIdForTenant,
} from "../services/parcel.service.js";
import { importParcelsFromCsv } from "../services/csv.service.js";

function resolveIngestOperatorId(req) {
  if (req.apiClient) return String(req.apiClient.operatorId);
  if (isMacraRole(req.user?.role)) {
    const requested = req.body?.operatorId || req.tenant?.operatorId || req.query?.operatorId;
    if (!requested) throw new ApiError(400, "operatorId is required for MACRA ingest on behalf of an operator");
    return String(requested);
  }
  if (req.user?.operatorId) return String(req.user.operatorId);
  throw new ApiError(403, "Ingest requires an operator-bound principal (API key or operator JWT)");
}

function actorFor(req) {
  return {
    userId: req.user?._id || null,
    actorType: req.apiClient ? "API_CLIENT" : "USER",
  };
}

/** POST /api/v1/ingest/parcels Ã¢â‚¬â€ external system parcel push. */
export const ingestParcel = asyncHandler(async (req, res) => {
  const operatorId = resolveIngestOperatorId(req);
  const idempotencyKey = req.headers["idempotency-key"] || req.body.idempotencyKey || null;
  const { parcel, deduped, warnings, tariffMeta } = await createParcelRecord({
    data: req.body,
    operatorId,
    source: "API",
    idempotencyKey,
    actor: actorFor(req),
    req,
  });
  res.status(deduped ? 200 : 201).json({
    parcel,
    deduped,
    ...(warnings?.length ? { warnings } : {}),
    ...(tariffMeta ? { tariff: tariffMeta } : {}),
  });
});

/** POST /api/v1/ingest/parcels/:trackingId/events Ã¢â‚¬â€ external status push. */
export const ingestParcelEvent = asyncHandler(async (req, res) => {
  const tenant = req.tenant || { operatorId: resolveIngestOperatorId(req), isGlobal: false };
  const parcel = await getParcelByTrackingIdForTenant(req.params.trackingId, tenant);
  const idempotencyKey = req.headers["idempotency-key"] || req.body.idempotencyKey || null;
  const { event, deduped } = await appendParcelStatusEvent({
    parcel,
    eventType: req.body.eventType,
    eventTime: req.body.eventTime ? new Date(req.body.eventTime) : new Date(),
    location: req.body.location || null,
    notes: req.body.notes || null,
    source: "API",
    actor: actorFor(req),
    idempotencyKey,
    req,
  });
  res.status(deduped ? 200 : 201).json({ event, parcel, deduped });
});

/** POST /api/v1/ingest/events/batch Ã¢â‚¬â€ bulk status pushes with per-item results. */
export const ingestEventsBatch = asyncHandler(async (req, res) => {
  const tenant = req.tenant || { operatorId: resolveIngestOperatorId(req), isGlobal: false };
  const results = [];
  for (const item of req.body.events || []) {
    try {
      const parcel = await getParcelByTrackingIdForTenant(item.trackingId, tenant);
      const { event, deduped } = await appendParcelStatusEvent({
        parcel,
        eventType: item.eventType,
        eventTime: item.eventTime ? new Date(item.eventTime) : new Date(),
        location: item.location || null,
        notes: item.notes || null,
        source: "API",
        actor: actorFor(req),
        idempotencyKey: item.idempotencyKey || null,
        req,
      });
      results.push({ trackingId: item.trackingId, ok: true, deduped, eventId: String(event._id) });
    } catch (err) {
      results.push({ trackingId: item.trackingId, ok: false, error: err.message, code: err.code || null });
    }
  }
  res.json({ results, summary: { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length } });
});

/**
 * POST /api/v1/ingest/parcels/bulk-csv
 * Accepts multipart `file` upload or a raw text/csv body.
 * Query: ?atomic=true for all-or-nothing validation.
 */
export const ingestBulkCsv = asyncHandler(async (req, res) => {
  const operatorId = resolveIngestOperatorId(req);
  let csvText = null;
  if (req.file?.buffer) {
    csvText = req.file.buffer.toString("utf8");
  } else if (typeof req.body === "string" && req.body.trim()) {
    csvText = req.body;
  } else if (typeof req.body?.csv === "string") {
    csvText = req.body.csv;
  } else if (req.rawCsvText) {
    csvText = req.rawCsvText;
  }
  if (!csvText) {
    throw new ApiError(400, "Provide a CSV file upload (field: file) or JSON { csv: \"...\" }");
  }

  const atomic = req.query.atomic === "true" || req.body?.atomic === true;
  const report = await importParcelsFromCsv({
    csvText,
    operatorId,
    actor: actorFor(req),
    req,
    atomic,
  });
  res.json(report);
});


