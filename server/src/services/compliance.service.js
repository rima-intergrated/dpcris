import { Tariff } from "../models/Tariff.js";
import { LICENSE_STATUS } from "../utils/constants.js";
import { ApiError } from "../utils/ApiError.js";
import { round2 } from "../utils/helpers.js";

/**
 * Pure license evaluation (Layer 2 compliance).
 * Effective status accounts for expiry date and operator activation.
 */
export function resolveLicense(operator, now = new Date()) {
  if (!operator) {
    return { allowed: false, effectiveStatus: LICENSE_STATUS.PENDING, reason: "Operator not found" };
  }
  const stored = operator.licenseStatus || LICENSE_STATUS.PENDING;
  const expiredByDate =
    operator.licenseExpiresAt && new Date(operator.licenseExpiresAt).getTime() < now.getTime();
  const effectiveStatus =
    stored === LICENSE_STATUS.VALID && expiredByDate ? LICENSE_STATUS.EXPIRED : stored;

  if (operator.isActive === false) {
    return { allowed: false, effectiveStatus, reason: "Operator account is inactive" };
  }
  if (effectiveStatus === LICENSE_STATUS.VALID) {
    return { allowed: true, effectiveStatus, reason: "License valid" };
  }
  const reasons = {
    EXPIRED: "Operator license is expired",
    SUSPENDED: "Operator license is suspended",
    PENDING: "Operator license is pending approval",
  };
  return { allowed: false, effectiveStatus, reason: reasons[effectiveStatus] || "License not valid" };
}

/** Assert a parcel may be captured for this operator; throws a coded ApiError otherwise. */
export function assertLicensedOperator(operator, now = new Date()) {
  const result = resolveLicense(operator, now);
  if (!result.allowed) {
    const err = new ApiError(403, result.reason);
    err.code = "LICENSE_INVALID";
    err.details = {
      licenseStatus: result.effectiveStatus,
      licenseNumber: operator?.licenseNumber,
      licenseExpiresAt: operator?.licenseExpiresAt ?? null,
    };
    throw err;
  }
  return result;
}

/**
 * Regulatory fee in MWK. Percentage levies (regulatoryFeePct) take precedence
 * over the fixed regulatoryFeeMwk snapshot on the tariff row so that a
 * percentage change flows through without tariff-table rewrites.
 */
export function calculateRegulatoryFee({ tariff, basePriceMwk }) {
  const base = Number(basePriceMwk) || 0;
  if (tariff?.regulatoryFeePct != null && Number(tariff.regulatoryFeePct) > 0) {
    return round2((base * Number(tariff.regulatoryFeePct)) / 100);
  }
  return round2(tariff?.regulatoryFeeMwk ?? 0);
}

function zoneScore(tariffZone, ...candidates) {
  const zone = String(tariffZone ?? "*").trim().toLowerCase();
  if (zone === "*") return 0;
  const wanted = candidates.map((candidate) => String(candidate ?? "").trim().toLowerCase()).filter(Boolean);
  return wanted.includes(zone) ? 40 : -Infinity; // non-matching specific zone never wins
}

/**
 * Score a tariff against parcel criteria (higher wins).
 * Operator-specific rows outrank national (operatorId: null) reference rows.
 */
export function scoreTariffMatch(tariff, criteria) {
  const { operatorId, origin, originDistrict, destination, destinationDistrict, weightBand, serviceType } =
    criteria;
  if (tariff.serviceType !== serviceType) return -Infinity;
  const originScore = zoneScore(tariff.originZone, originDistrict, origin);
  const destScore = zoneScore(tariff.destinationZone, destinationDistrict, destination);
  if (originScore === -Infinity || destScore === -Infinity) return -Infinity;
  const operatorScore = tariff.operatorId ? 100 : 0;
  const bandScore = String(tariff.weightBand).trim() === String(weightBand).trim() ? 20 : 0;
  return operatorScore + originScore + destScore + bandScore;
}

/**
 * Resolve the effective-dated tariff for a parcel.
 * Preference: operator-specific exact-zone > operator wildcard > national exact > national wildcard.
 * Falls back to any weight band for the service type when no band-specific tariff exists
 * (flagged via matchedTier so callers can surface it), otherwise null.
 */
export async function resolveTariff(criteria) {
  const at = criteria.atDate ? new Date(criteria.atDate) : new Date();
  const all = await Tariff.find({
    isActive: true,
    serviceType: criteria.serviceType,
    effectiveFrom: { $lte: at },
    $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }, { effectiveTo: { $gte: at } }],
  }).lean();

  const scoped = all.filter(
    (t) => !t.operatorId || String(t.operatorId) === String(criteria.operatorId)
  );
  const scored = scoped
    .map((tariff) => ({ tariff, score: scoreTariffMatch(tariff, criteria) }))
    .filter((s) => s.score !== -Infinity)
    .sort((a, b) => b.score - a.score);

  const bandMatch = scored.find(
    (s) => String(s.tariff.weightBand).trim() === String(criteria.weightBand).trim()
  );
  const chosen = bandMatch || scored[0] || null;
  if (!chosen) return null;

  const feeMwk = calculateRegulatoryFee({
    tariff: chosen.tariff,
    basePriceMwk: chosen.tariff.basePriceMwk,
  });
  return {
    tariff: chosen.tariff,
    basePriceMwk: round2(chosen.tariff.basePriceMwk),
    regulatoryFeeMwk: feeMwk,
    matchedTier: bandMatch ? "band-match" : "service-fallback",
    score: chosen.score,
  };
}

/** Compare a client-declared tariff against the authoritative effective tariff. */
export function validateAppliedTariff(declaredMwk, authoritativeMwk) {
  if (declaredMwk == null || declaredMwk === "") {
    return { declared: null, matches: null, deltaMwk: null };
  }
  const declared = round2(declaredMwk);
  const authoritative = round2(authoritativeMwk);
  return {
    declared,
    matches: declared === authoritative,
    deltaMwk: round2(declared - authoritative),
  };
}

