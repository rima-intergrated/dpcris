import { ServiceStandardRule } from "../models/ServiceStandardRule.js";
import { PARCEL_STATUS, SLA_STATUS } from "../utils/constants.js";

const TERMINAL_PARCEL_STATUSES = new Set([
  PARCEL_STATUS.COLLECTED,
  PARCEL_STATUS.RETURNED,
  PARCEL_STATUS.CANCELLED,
]);

export function isTerminalStatus(status) {
  return TERMINAL_PARCEL_STATUSES.has(status);
}

function zoneScore(ruleZone, ...candidates) {
  const zone = String(ruleZone ?? "*").trim().toLowerCase();
  if (zone === "*") return 0;
  const wanted = candidates.map((candidate) => String(candidate ?? "").trim().toLowerCase()).filter(Boolean);
  return wanted.includes(zone) ? 40 : -Infinity;
}

/** Score an SLA rule against parcel criteria (higher wins). */
export function scoreRuleMatch(rule, criteria) {
  if (rule.serviceType !== criteria.serviceType) return -Infinity;
  const originScore = zoneScore(rule.originZone, criteria.originDistrict, criteria.origin);
  const destScore = zoneScore(rule.destinationZone, criteria.destinationDistrict, criteria.destination);
  if (originScore === -Infinity || destScore === -Infinity) return -Infinity;
  return (rule.operatorId ? 100 : 0) + originScore + destScore;
}

/** Resolve the best Service Standard rule (operator-specific > national, exact zone > wildcard). */
export async function findSlaRule(criteria) {
  const rules = await ServiceStandardRule.find({
    isActive: true,
    serviceType: criteria.serviceType,
  }).lean();
  const scoped = rules.filter(
    (r) => !r.operatorId || String(r.operatorId) === String(criteria.operatorId)
  );
  const scored = scoped
    .map((rule) => ({ rule, score: scoreRuleMatch(rule, criteria) }))
    .filter((s) => s.score !== -Infinity)
    .sort((a, b) => b.score - a.score);
  return scored[0] ? { rule: scored[0].rule, score: scored[0].score } : null;
}

/**
 * Pure SLA computation.
 * - Terminal parcels: ON_TIME if delivered by deadline, else DELAYED.
 * - In-flight: DELAYED past deadline, AT_RISK at/after threshold % of budget, else ON_TIME.
 */
export function computeSla({
  createdAt,
  maxTransitHours,
  atRiskThresholdPct = 80,
  currentStatus,
  actualDeliveredAt,
  now = new Date(),
}) {
  const created = new Date(createdAt);
  const totalMs = Number(maxTransitHours) * 60 * 60 * 1000;
  const expectedDeliveryAt = new Date(created.getTime() + totalMs);
  const elapsedMs = now.getTime() - created.getTime();
  const elapsedHours = elapsedMs / (60 * 60 * 1000);
  const elapsedPct = totalMs > 0 ? (elapsedMs / totalMs) * 100 : 0;

  let slaStatus;
  if (TERMINAL_PARCEL_STATUSES.has(currentStatus)) {
    const deliveredAt = actualDeliveredAt ? new Date(actualDeliveredAt) : now;
    slaStatus = deliveredAt.getTime() > expectedDeliveryAt.getTime() ? SLA_STATUS.DELAYED : SLA_STATUS.ON_TIME;
  } else if (now.getTime() > expectedDeliveryAt.getTime()) {
    slaStatus = SLA_STATUS.DELAYED;
  } else if (elapsedPct >= Number(atRiskThresholdPct)) {
    slaStatus = SLA_STATUS.AT_RISK;
  } else {
    slaStatus = SLA_STATUS.ON_TIME;
  }

  const hoursOverdue =
    slaStatus === SLA_STATUS.DELAYED
      ? Math.max(0, (now.getTime() - expectedDeliveryAt.getTime()) / (60 * 60 * 1000))
      : 0;

  return {
    expectedDeliveryAt,
    slaStatus,
    elapsedHours: Math.round(elapsedHours * 100) / 100,
    elapsedPct: Math.round(elapsedPct * 100) / 100,
    hoursOverdue: Math.round(hoursOverdue * 100) / 100,
  };
}

/**
 * Evaluate (and persist) SLA for a parcel document/plain object.
 * Returns { rule, slaStatus, expectedDeliveryAt, ... } or UNKNOWN meta when no rule matches.
 */
export async function evaluateParcelSla(parcel, { now = new Date(), save = true } = {}) {
  const found = await findSlaRule({
    operatorId: parcel.operatorId,
    serviceType: parcel.serviceType,
    origin: parcel.origin,
    originDistrict: parcel.originDistrict,
    destination: parcel.destination,
    destinationDistrict: parcel.destinationDistrict,
  });

  if (!found) {
    return {
      rule: null,
      slaStatus: SLA_STATUS.UNKNOWN,
      expectedDeliveryAt: parcel.expectedDeliveryAt ?? null,
      elapsedHours: 0,
      elapsedPct: 0,
      hoursOverdue: 0,
    };
  }

  const meta = computeSla({
    createdAt: parcel.createdAt || now,
    maxTransitHours: found.rule.maxTransitHours,
    atRiskThresholdPct: found.rule.atRiskThresholdPct,
    currentStatus: parcel.currentStatus,
    actualDeliveredAt: parcel.actualDeliveredAt,
    now,
  });

  if (save && typeof parcel.save === "function") {
    parcel.slaStatus = meta.slaStatus;
    parcel.expectedDeliveryAt = meta.expectedDeliveryAt;
    await parcel.save();
  }

  return { rule: found.rule, ...meta };
}


