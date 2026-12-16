import { Parcel } from "../models/Parcel.js";
import { ParcelEvent } from "../models/ParcelEvent.js";
import { Operator } from "../models/Operator.js";
import { SequenceAllocation } from "../models/SequenceAllocation.js";
import { nextSequence, nextSequenceBlock } from "../models/Counter.js";
import {
  generateQrPayload,
  generateTrackingId,
  hasValidTrackingCheckChar,
  parseTrackingIdParts,
} from "../utils/helpers.js";
import { ApiError } from "../utils/ApiError.js";
import { AUDIT_ACTIONS, PARCEL_STATUS } from "../utils/constants.js";
import { appendParcelEvent } from "./parcelEvent.service.js";
import {
  assertLicensedOperator,
  resolveLicense,
  resolveTariff,
  validateAppliedTariff,
} from "./compliance.service.js";
import { evaluateParcelSla, isTerminalStatus } from "./sla.service.js";
import { evaluateParcelGuardrails } from "./guardrail.service.js";
import { dispatchParcelStatusNotification } from "./notification.service.js";
import { recordAudit } from "./audit.service.js";
import {
  findIdempotentResponse,
  hashRequest,
  storeIdempotentResponse,
} from "./idempotency.service.js";
import { tenantFilterFrom } from "../middleware/authorize.js";

const STATUS_ORDER = {
  [PARCEL_STATUS.REGISTERED]: 0,
  [PARCEL_STATUS.DISPATCHED]: 1,
  [PARCEL_STATUS.IN_TRANSIT]: 2,
  [PARCEL_STATUS.ARRIVED]: 3,
  [PARCEL_STATUS.COLLECTED]: 4,
};

/**
 * Pure transition check.
 * Forward transitions along the lifecycle and RETURNED/CANCELLED from any
 * non-terminal state are allowed; backward jumps and moves out of a terminal
 * state are rejected. Same-status events are allowed (location updates).
 */
export function assertTransition(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  if (isTerminalStatus(currentStatus)) {
    const err = new ApiError(409, `Parcel is ${currentStatus} and cannot transition to ${nextStatus}`);
    err.code = "PARCEL_TERMINAL";
    throw err;
  }
  if (nextStatus === PARCEL_STATUS.RETURNED || nextStatus === PARCEL_STATUS.CANCELLED) return true;
  const from = STATUS_ORDER[currentStatus];
  const to = STATUS_ORDER[nextStatus];
  if (from == null || to == null || to < from) {
    const err = new ApiError(409, `Invalid parcel status transition ${currentStatus} -> ${nextStatus}`);
    err.code = "INVALID_TRANSITION";
    throw err;
  }
  return true;
}

async function resolveOperator(operatorId) {
  const operator = await Operator.findById(operatorId);
  if (!operator) throw new ApiError(404, "Operator not found");
  return operator;
}

/**
 * Reserve a contiguous block of tracking-ID sequence numbers for one
 * user/device so the field app can issue final IDs offline. Blocks come
 * from the same counter as server-issued IDs, so ranges never overlap.
 */
export async function reserveTrackingIdBlock({ operatorId, userId = null, deviceId, size = 100, actor = {}, req = null }) {
  const operator = await resolveOperator(operatorId);
  const year = new Date().getFullYear();
  const { startSequence, endSequence } = await nextSequenceBlock(`parcel:${operator.code}`, size);
  const allocation = await SequenceAllocation.create({
    operatorId: operator._id,
    operatorCode: operator.code,
    year,
    userId: userId || null,
    deviceId,
    startSequence,
    endSequence,
  });
  await recordAudit({
    req,
    actorType: actor.actorType || "USER",
    actorUserId: userId,
    operatorId: operator._id,
    action: AUDIT_ACTIONS.ID_BLOCK_RESERVED,
    entityType: "SequenceAllocation",
    entityId: String(allocation._id),
    summary: `Reserved tracking ID block ${startSequence}-${endSequence} (${operator.code}, ${year}) for device ${deviceId}`,
    after: { startSequence, endSequence, year, deviceId },
  });
  return allocation;
}

/**
 * Validate a client-issued (offline block) tracking ID. Returns the
 * canonical ID + allocation, or null when the client supplied none
 * (server then allocates from the central sequence).
 */
async function resolveAllocatedTrackingId({ requestedTrackingId, operator, actor }) {
  if (!requestedTrackingId) return null;
  const parts = parseTrackingIdParts(requestedTrackingId);
  if (!parts || parts.operatorCode !== operator.code) {
    const err = new ApiError(400, "trackingId operator segment does not match the parcel operator");
    err.code = "INVALID_TRACKING_ID";
    throw err;
  }
  if (!hasValidTrackingCheckChar(parts.trackingId)) {
    const err = new ApiError(400, "trackingId check character is invalid");
    err.code = "INVALID_TRACKING_ID";
    throw err;
  }
  const allocation = await SequenceAllocation.findOne({
    operatorId: operator._id,
    isRevoked: { $ne: true },
    year: parts.year,
    startSequence: { $lte: parts.sequenceNumber },
    endSequence: { $gte: parts.sequenceNumber },
    ...(actor.userId ? { userId: actor.userId } : {}),
  }).sort({ startSequence: -1 });
  if (!allocation) {
    const err = new ApiError(400, "trackingId is not inside a sequence block reserved for this user/device");
    err.code = "TRACKING_ID_NOT_ALLOCATED";
    throw err;
  }
  return { trackingId: parts.trackingId, idAllocationId: allocation._id };
}

/**
 * Create a parcel end-to-end:
 * idempotency dedupe -> license check -> tariff resolution/fee -> SLA budget ->
 * parcel + REGISTERED event -> guardrails. Notifications fire on ARRIVED/COLLECTED only.
 *
 * @param {object} args
 * @param {object} args.data Validated parcel payload (see parcel.validators).
 * @param {string} args.operatorId Tenant operator (forced by caller from JWT/API key).
 * @param {string} [args.source] FIELD_APP | API | CSV_IMPORT
 * @param {string|null} [args.idempotencyKey]
 * @param {object} [args.actor] { userId, actorType }
 * @param {object} [args.req] Express req for audit correlation (optional).
 */
export async function createParcelRecord({
  data,
  operatorId,
  source = "FIELD_APP",
  idempotencyKey = null,
  actor = {},
  req = null,
}) {
  const operator = await resolveOperator(operatorId);
  const requestHash = hashRequest({ operatorId: String(operatorId), source, data });

  if (idempotencyKey) {
    // Conflict detection first: reusing a key with a different payload is a
    // client bug (409), not a retry Ã¢â‚¬â€ checked even when the parcel exists.
    const prior = await findIdempotentResponse({
      operatorId,
      scope: "parcel.create",
      key: idempotencyKey,
    });
    if (prior?.requestHash && prior.requestHash !== requestHash) {
      const err = new ApiError(409, "Idempotency-Key was reused with a different payload");
      err.code = "IDEMPOTENCY_CONFLICT";
      throw err;
    }
    const existingParcel = await Parcel.findOne({ operatorId, idempotencyKey });
    if (existingParcel) {
      return { parcel: existingParcel, deduped: true, warnings: ["duplicate-idempotency-key"], tariffMeta: null, slaMeta: null };
    }
    if (prior) {
      if (prior.requestHash && prior.requestHash !== requestHash) {
        const err = new ApiError(409, "Idempotency-Key was reused with a different payload");
        err.code = "IDEMPOTENCY_CONFLICT";
        throw err;
      }
      const parcel = prior.responseBody?.trackingId
        ? await Parcel.findOne({ trackingId: prior.responseBody.trackingId, operatorId })
        : null;
      if (parcel) return { parcel, deduped: true, warnings: ["duplicate-idempotency-key"], tariffMeta: null, slaMeta: null };
    }
  }

  // Compliance: license must be valid at capture time.
  try {
    assertLicensedOperator(operator);
  } catch (err) {
    await evaluateParcelGuardrails(
      {
        _id: null,
        trackingId: "(rejected capture)",
        operatorId: operator._id,
        operatorLicenseStatusSnapshot: resolveLicense(operator).effectiveStatus,
        operatorLicenseNumberSnapshot: operator.licenseNumber,
      },
      {},
      { req }
    ).catch(() => {});
    await recordAudit({
      req,
      actorType: actor.actorType || "USER",
      actorUserId: actor.userId || null,
      operatorId: operator._id,
      action: AUDIT_ACTIONS.PARCEL_CREATED,
      entityType: "Parcel",
      severity: "WARN",
      summary: `Rejected parcel capture for unlicensed operator ${operator.code}: ${err.message}`,
      metadata: { license: err.details },
    });
    throw err;
  }

  // Offline-issued IDs (field app only) must fall inside a block reserved for
  // this user. Other sources (API/CSV ingest) keep server-assigned IDs and any
  // client-supplied trackingId reference is ignored, preserving their contracts.
  const allocatedTrackingId = await resolveAllocatedTrackingId({
    requestedTrackingId: source === "FIELD_APP" ? data.trackingId : undefined,
    operator,
    actor,
  });

  // Tariff engine: authoritative MWK pricing.
  const tariffResolution = await resolveTariff({
    operatorId: operator._id,
    serviceType: data.serviceType,
    origin: data.origin,
    originDistrict: data.originDistrict,
    destination: data.destination,
    destinationDistrict: data.destinationDistrict,
    weightBand: data.weightBand,
  });

  const warnings = [];
  let appliedTariffMwk;
  let regulatoryFeeMwk;
  let tariffId = null;
  let tariffMeta = null;

  if (tariffResolution) {
    appliedTariffMwk = tariffResolution.basePriceMwk;
    regulatoryFeeMwk = tariffResolution.regulatoryFeeMwk;
    tariffId = tariffResolution.tariff._id;
    tariffMeta = {
      tariffId: String(tariffResolution.tariff._id),
      matchedTier: tariffResolution.matchedTier,
      validation: validateAppliedTariff(data.appliedTariffMwk, appliedTariffMwk),
    };
    if (tariffMeta.validation && tariffMeta.validation.matches === false) {
      warnings.push("applied-tariff-mismatch-corrected");
    }
  } else if (data.appliedTariffMwk != null && Number(data.appliedTariffMwk) > 0) {
    // No effective tariff row: accept operator-declared price, levy at the
    // prevailing default rate (5%) flagged for MACRA review.
    appliedTariffMwk = Number(data.appliedTariffMwk);
    regulatoryFeeMwk = Math.round(appliedTariffMwk * 0.05 * 100) / 100;
    tariffMeta = { tariffId: null, matchedTier: "operator-declared", validation: null };
    warnings.push("no-effective-tariff-operator-declared");
  } else {
    const err = new ApiError(
      422,
      "No effective tariff found for this route/service/weight band and no appliedTariffMwk was declared"
    );
    err.code = "TARIFF_NOT_FOUND";
    throw err;
  }

  const revenueBalanceMwk = Math.round((appliedTariffMwk - regulatoryFeeMwk) * 100) / 100;
  let trackingId;
  let idAllocationId = null;
  if (allocatedTrackingId) {
    trackingId = allocatedTrackingId.trackingId;
    idAllocationId = allocatedTrackingId.idAllocationId;
  } else {
    const sequenceNumber = await nextSequence(`parcel:${operator.code}`);
    trackingId = generateTrackingId({ operatorCode: operator.code, sequenceNumber });
  }
  const now = new Date();

  // SLA budget (resolved before insert so expectedDeliveryAt is stored correctly).
  const slaPreview = {
    operatorId: operator._id,
    serviceType: data.serviceType,
    origin: data.origin,
    originDistrict: data.originDistrict,
    destination: data.destination,
    destinationDistrict: data.destinationDistrict,
    createdAt: now,
    currentStatus: PARCEL_STATUS.REGISTERED,
  };
  // evaluateParcelSla without save gives expectedDeliveryAt/slaStatus.
  const { findSlaRule, computeSla } = await import("./sla.service.js");
  const ruleFound = await findSlaRule(slaPreview);
  let expectedDeliveryAt = null;
  let slaStatus = "UNKNOWN";
  if (ruleFound) {
    const meta = computeSla({
      createdAt: now,
      maxTransitHours: ruleFound.rule.maxTransitHours,
      atRiskThresholdPct: ruleFound.rule.atRiskThresholdPct,
      currentStatus: PARCEL_STATUS.REGISTERED,
      now,
    });
    expectedDeliveryAt = meta.expectedDeliveryAt;
    slaStatus = meta.slaStatus;
  }

  const parcel = await Parcel.create({
    trackingId,
    // QR payload is always server-signed; client-supplied payloads are ignored.
    qrPayload: generateQrPayload(trackingId),
    operatorId: operator._id,
    operatorLicenseStatusSnapshot: resolveLicense(operator).effectiveStatus,
    operatorLicenseNumberSnapshot: operator.licenseNumber,
    origin: data.origin,
    originDistrict: data.originDistrict,
    destination: data.destination,
    destinationDistrict: data.destinationDistrict,
    serviceType: data.serviceType,
    weightBand: data.weightBand,
    weightKg: data.weightKg ?? undefined,
    tariffId,
    declaredValueMwk: data.declaredValueMwk ?? undefined,
    appliedTariffMwk,
    regulatoryFeeMwk,
    revenueBalanceMwk,
    currency: "MWK",
    senderName: data.senderName,
    senderPhone: data.senderPhone,
    senderEmail: data.senderEmail || undefined,
    senderAddress: data.senderAddress || undefined,
    receiverName: data.receiverName,
    receiverPhone: data.receiverPhone,
    receiverEmail: data.receiverEmail || undefined,
    receiverAddress: data.receiverAddress || undefined,
    notificationConsent: Boolean(data.notificationConsent),
    consentCapturedAt: data.notificationConsent ? now : undefined,
    consentSource: data.consentSource || source,
    consentEvidence: data.consentEvidence || (data.notificationConsent ? "checkbox-confirmed" : undefined),
    currentStatus: PARCEL_STATUS.REGISTERED,
    slaStatus,
    expectedDeliveryAt: expectedDeliveryAt || undefined,
    source,
    createdById: actor.userId || null,
    idAllocationId,
    captureDeviceId: data.deviceId || undefined,
    idempotencyKey: idempotencyKey || undefined,
  });

  await appendParcelEvent({
    parcelId: parcel._id,
    operatorId: parcel.operatorId,
    eventType: PARCEL_STATUS.REGISTERED,
    eventTime: now,
    location: data.origin,
    notes: "Parcel registered",
    source,
    actorUserId: actor.userId || null,
    actorType: actor.actorType || "USER",
  });

  const slaMeta = await evaluateParcelSla(parcel, { now, save: true });
  await evaluateParcelGuardrails(parcel, slaMeta, { req });

  if (idempotencyKey) {
    await storeIdempotentResponse({
      operatorId,
      scope: "parcel.create",
      key: idempotencyKey,
      requestHash,
      responseStatus: 201,
      responseBody: { trackingId: parcel.trackingId },
    }).catch(() => {});
  }

  await recordAudit({
    req,
    actorType: actor.actorType || "USER",
    actorUserId: actor.userId || null,
    operatorId: parcel.operatorId,
    action: source === "CSV_IMPORT" ? AUDIT_ACTIONS.PARCEL_IMPORTED : AUDIT_ACTIONS.PARCEL_CREATED,
    entityType: "Parcel",
    entityId: parcel.trackingId,
    summary: `Parcel ${parcel.trackingId} registered (${data.originDistrict} -> ${data.destinationDistrict}, ${data.serviceType})`,
    after: {
      trackingId: parcel.trackingId,
      appliedTariffMwk,
      regulatoryFeeMwk,
      slaStatus: parcel.slaStatus,
    },
    metadata: { source, tariffMeta },
  });

  return { parcel, deduped: false, warnings, tariffMeta, slaMeta };
}

/**
 * Append a lifecycle status event and advance the parcel.
 * Idempotent when idempotencyKey is supplied (returns existing event).
 */
export async function appendParcelStatusEvent({
  parcel,
  eventType,
  eventTime = new Date(),
  location = null,
  notes = null,
  source = "FIELD_APP",
  actor = {},
  idempotencyKey = null,
  req = null,
}) {
  if (idempotencyKey) {
    const existing = await ParcelEvent.findOne({ parcelId: parcel._id, idempotencyKey });
    if (existing) return { parcel, event: existing, deduped: true, slaMeta: null };
  }

  assertTransition(parcel.currentStatus, eventType);

  const { event, deduped } = await appendParcelEvent({
    parcelId: parcel._id,
    operatorId: parcel.operatorId,
    eventType,
    eventTime,
    location,
    notes,
    source,
    actorUserId: actor.userId || null,
    actorType: actor.actorType || "USER",
    idempotencyKey,
  });

  if (!deduped) {
    parcel.currentStatus = eventType;
    if (eventType === PARCEL_STATUS.COLLECTED) {
      parcel.actualDeliveredAt = eventTime;
    }
    if (notes && (eventType === PARCEL_STATUS.RETURNED || eventType === PARCEL_STATUS.CANCELLED)) {
      parcel.delayedReason = notes;
    }
    await parcel.save();
  }

  const slaMeta = await evaluateParcelSla(parcel, { now: new Date(), save: true });
  await evaluateParcelGuardrails(parcel, slaMeta, { req });

  if (!deduped && (eventType === PARCEL_STATUS.ARRIVED || eventType === PARCEL_STATUS.COLLECTED)) {
    await dispatchParcelStatusNotification(parcel, eventType);
  }

  if (!deduped) {
    await recordAudit({
      req,
      actorType: actor.actorType || "USER",
      actorUserId: actor.userId || null,
      operatorId: parcel.operatorId,
      action: AUDIT_ACTIONS.PARCEL_STATUS_UPDATED,
      entityType: "Parcel",
      entityId: parcel.trackingId,
      summary: `Parcel ${parcel.trackingId} status -> ${eventType}${location ? ` at ${location}` : ""}`,
      after: { status: eventType, slaStatus: parcel.slaStatus },
      metadata: { source },
    });
  }

  return { parcel, event, deduped, slaMeta };
}

/**
 * Tenant-scoped parcel lookup by tracking ID.
 * Cross-tenant parcels are indistinguishable from missing ones (404),
 * preventing tracking-ID enumeration across operators.
 */
export async function getParcelByTrackingIdForTenant(trackingId, tenant) {
  const normalized = String(trackingId).trim().toUpperCase();
  const candidates = [normalized];
  const parts = parseTrackingIdParts(normalized);
  if (parts?.checkChar) candidates.push(parts.core); // legacy IDs stored without check segment
  const filter = { trackingId: { $in: candidates }, ...tenantFilterFrom(tenant) };
  const parcel = await Parcel.findOne(filter);
  if (!parcel) throw new ApiError(404, "Parcel not found");
  return parcel;
}

export async function listParcelEventsForTenant(parcel, tenant) {
  await tenantFilterFrom(tenant); // throws for unscoped non-MACRA callers
  return ParcelEvent.find({ parcelId: parcel._id }).sort({ eventTime: 1, createdAt: 1 }).lean();
}


