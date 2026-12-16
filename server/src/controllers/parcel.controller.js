import { Parcel } from "../models/Parcel.js";
import { ParcelEvent } from "../models/ParcelEvent.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isMacraRole, tenantFilter } from "../middleware/authorize.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import {
  appendParcelStatusEvent,
  createParcelRecord,
  getParcelByTrackingIdForTenant,
  reserveTrackingIdBlock,
} from "../services/parcel.service.js";
import { evaluateParcelSla } from "../services/sla.service.js";
import { evaluateParcelGuardrails } from "../services/guardrail.service.js";
import { escapeRegExp } from "../utils/helpers.js";

function resolveCreateOperatorId(req) {
  if (req.apiClient) return String(req.apiClient.operatorId);
  if (isMacraRole(req.user.role)) {
    const requested = req.body.operatorId || req.tenant?.operatorId;
    if (!requested) throw new ApiError(400, "operatorId is required when MACRA creates a parcel on behalf of an operator");
    return String(requested);
  }
  if (req.user.operatorId) return String(req.user.operatorId);
  throw new ApiError(403, "Only operator field agents/admins (or MACRA on their behalf) may register parcels");
}

export const createParcel = asyncHandler(async (req, res) => {
  const operatorId = resolveCreateOperatorId(req);
  const idempotencyKey =
    req.headers["idempotency-key"] || req.body.idempotencyKey || null;

  const { parcel, deduped, warnings, tariffMeta } = await createParcelRecord({
    data: req.body,
    operatorId,
    source: req.apiClient ? "API" : "FIELD_APP",
    idempotencyKey,
    actor: {
      userId: req.user?._id || null,
      actorType: req.apiClient ? "API_CLIENT" : "USER",
    },
    req,
  });

  res.status(deduped ? 200 : 201).json({
    parcel,
    deduped,
    ...(warnings?.length ? { warnings } : {}),
    ...(tariffMeta ? { tariff: tariffMeta } : {}),
  });
});

/** Reserve an offline tracking-ID block for this user/device. */
export const reserveIdBlock = asyncHandler(async (req, res) => {
  const operatorId = resolveCreateOperatorId(req);
  const allocation = await reserveTrackingIdBlock({
    operatorId,
    userId: req.user?._id || null,
    deviceId: req.body.deviceId,
    size: req.body.size ? Number(req.body.size) : 100,
    actor: { actorType: "USER" },
    req,
  });
  res.status(201).json({
    allocationId: String(allocation._id),
    operatorCode: allocation.operatorCode,
    year: allocation.year,
    deviceId: allocation.deviceId,
    startSequence: allocation.startSequence,
    endSequence: allocation.endSequence,
  });
});

export const listParcels = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...tenantFilter(req) };
  if (req.query.status) filter.currentStatus = req.query.status;
  if (req.query.slaStatus) filter.slaStatus = req.query.slaStatus;
  if (req.query.serviceType) filter.serviceType = req.query.serviceType;
  if (req.query.originDistrict) filter.originDistrict = req.query.originDistrict;
  if (req.query.destinationDistrict) filter.destinationDistrict = req.query.destinationDistrict;
  if (req.query.search) {
    filter.$or = [
      { trackingId: { $regex: escapeRegExp(req.query.search), $options: "i" } },
      { senderPhone: req.query.search },
      { receiverPhone: req.query.search },
    ];
  }

  const [items, total] = await Promise.all([
    Parcel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Parcel.countDocuments(filter),
  ]);
  paginatedResponse(res, { items, total, page, limit });
});

export const getParcel = asyncHandler(async (req, res) => {
  const parcel = await getParcelByTrackingIdForTenant(req.params.trackingId, req.tenant);
  // Refresh SLA lazily so dashboards never show stale AT_RISK/DELAYED.
  const slaMeta = await evaluateParcelSla(parcel, { save: true });
  await evaluateParcelGuardrails(parcel, slaMeta, { req });
  res.json({ parcel });
});

export const listParcelEvents = asyncHandler(async (req, res) => {
  const parcel = await getParcelByTrackingIdForTenant(req.params.trackingId, req.tenant);
  const events = await ParcelEvent.find({ parcelId: parcel._id })
    .sort({ eventTime: 1, createdAt: 1 })
    .lean();
  res.json({ data: events });
});

export const appendEvent = asyncHandler(async (req, res) => {
  const parcel = await getParcelByTrackingIdForTenant(req.params.trackingId, req.tenant);
  const idempotencyKey = req.headers["idempotency-key"] || req.body.idempotencyKey || null;
  const { event, deduped } = await appendParcelStatusEvent({
    parcel,
    eventType: req.body.eventType,
    eventTime: req.body.eventTime ? new Date(req.body.eventTime) : new Date(),
    location: req.body.location || null,
    notes: req.body.notes || null,
    source: req.apiClient ? "API" : "FIELD_APP",
    actor: {
      userId: req.user?._id || null,
      actorType: req.apiClient ? "API_CLIENT" : "USER",
    },
    idempotencyKey,
    req,
  });
  res.status(deduped ? 200 : 201).json({ event, parcel, deduped });
});

/**
 * Offline-first sync batch for the field-agent app (Phase 4 client).
 * Accepts parcels[] (creates) and events[] (status appends) in one call;
 * each item carries its own idempotencyKey and is reported individually
 * so the client can retry only failures with exponential backoff.
 */
export const syncParcels = asyncHandler(async (req, res) => {
  const operatorId = resolveCreateOperatorId(req);
  const results = [];

  for (const item of req.body.parcels || []) {
    try {
      const { parcel, deduped } = await createParcelRecord({
        data: item.data || item,
        operatorId,
        source: "FIELD_APP",
        idempotencyKey: item.idempotencyKey || item.data?.idempotencyKey || null,
        actor: { userId: req.user?._id || null, actorType: "USER" },
        req,
      });
      results.push({ type: "parcel.create", ref: item.idempotencyKey || null, ok: true, deduped, trackingId: parcel.trackingId });
    } catch (err) {
      results.push({ type: "parcel.create", ref: item.idempotencyKey || null, ok: false, error: err.message, code: err.code || null });
    }
  }

  for (const item of req.body.events || []) {
    try {
      const parcel = await getParcelByTrackingIdForTenant(item.trackingId, req.tenant);
      const { event, deduped } = await appendParcelStatusEvent({
        parcel,
        eventType: item.eventType,
        eventTime: item.eventTime ? new Date(item.eventTime) : new Date(),
        location: item.location || null,
        notes: item.notes || null,
        source: "FIELD_APP",
        actor: { userId: req.user?._id || null, actorType: "USER" },
        idempotencyKey: item.idempotencyKey || null,
        req,
      });
      results.push({ type: "parcel.event", ref: item.idempotencyKey || null, ok: true, deduped, eventId: String(event._id) });
    } catch (err) {
      results.push({ type: "parcel.event", ref: item.idempotencyKey || null, ok: false, error: err.message, code: err.code || null });
    }
  }

  res.json({ results, summary: { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length } });
});

export const reevaluateSla = asyncHandler(async (req, res) => {
  const parcel = await getParcelByTrackingIdForTenant(req.params.trackingId, req.tenant);
  const slaMeta = await evaluateParcelSla(parcel, { save: true });
  const guardrails = await evaluateParcelGuardrails(parcel, slaMeta, { req });
  res.json({ parcel, sla: { ruleId: slaMeta.rule?._id || null, ...slaMeta, rule: undefined }, guardrailsCreated: guardrails.length });
});


