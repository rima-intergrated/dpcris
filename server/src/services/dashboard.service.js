import { Parcel } from "../models/Parcel.js";
import { Operator } from "../models/Operator.js";
import { Complaint } from "../models/Complaint.js";
import { GuardrailAction } from "../models/GuardrailAction.js";
import { SLA_STATUS, COMPLAINT_STATUS } from "../utils/constants.js";
import { tenantFilterFrom } from "../middleware/authorize.js";
import { round1, round2 } from "../utils/helpers.js";

/** SLA compliance = ON_TIME share of all evaluated parcels (null when none evaluated). */
export function computeComplianceRate({ onTime = 0, atRisk = 0, delayed = 0 } = {}) {
  const evaluatedTotal = Number(onTime) + Number(atRisk) + Number(delayed);
  if (!evaluatedTotal) return null;
  return round1((Number(onTime) / evaluatedTotal) * 100);
}

const toDayKey = (date) => new Date(date).toISOString().slice(0, 10);

/** Zero-fill a `days`-long volume series ending today (inclusive), ascending. */
export function zeroFillVolumeByDay(rows = [], days = 30, now = new Date()) {
  const byDate = new Map(
    rows.map((volumeRow) => [
      volumeRow.date,
      { count: Number(volumeRow.count) || 0, tariffMwk: round2(volumeRow.tariffMwk), regulatoryFeeMwk: round2(volumeRow.regulatoryFeeMwk) },
    ])
  );
  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const currentDate = new Date(now);
    currentDate.setUTCDate(currentDate.getUTCDate() - i);
    const dateKey = toDayKey(currentDate);
    const dayTotals = byDate.get(dateKey) || { count: 0, tariffMwk: 0, regulatoryFeeMwk: 0 };
    series.push({ date: dateKey, ...dayTotals });
  }
  return series;
}

function operatorScopeFilter(tenant) {
  if (tenant?.isGlobal) return tenant.operatorId ? { _id: tenant.operatorId } : {};
  return { _id: tenant.operatorId };
}

const OPEN_COMPLAINT_STATUSES = [
  COMPLAINT_STATUS.OPEN,
  COMPLAINT_STATUS.UNDER_REVIEW,
  COMPLAINT_STATUS.ESCALATED,
];

/**
 * Aggregate the Layer 5 command-centre summary for a tenant scope.
 * MACRA (global) sees national totals; an operator principal only ever
 * sees aggregates over its own parcels/complaints/guardrails (tenantFilterFrom).
 */
export async function getDashboardSummary(tenant, { days = 30 } = {}) {
  const scope = tenantFilterFrom(tenant);
  const now = new Date();
  const periodDays = Math.min(90, Math.max(1, Number(days) || 30));
  const periodStart = new Date(now);
  periodStart.setUTCDate(periodStart.getUTCDate() - (periodDays - 1));
  periodStart.setUTCHours(0, 0, 0, 0);

  const [
    totalParcels,
    periodParcels,
    byStatusRows,
    bySlaRows,
    byServiceRows,
    byDestinationRows,
    byOriginRows,
    revenueAllRows,
    revenuePeriodRows,
    volumeRows,
    operatorAggregateRows,
    operatorsInScope,
    complaintStatusRows,
    guardrailStatusRows,
    recentParcels,
    recentComplaints,
    recentGuardrails,
  ] = await Promise.all([
    Parcel.countDocuments(scope),
    Parcel.countDocuments({ ...scope, createdAt: { $gte: periodStart } }),
    Parcel.aggregate([
      { $match: scope },
      { $group: { _id: "$currentStatus", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Parcel.aggregate([
      { $match: scope },
      { $group: { _id: "$slaStatus", count: { $sum: 1 } } },
    ]),
    Parcel.aggregate([
      { $match: scope },
      { $group: { _id: "$serviceType", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Parcel.aggregate([
      { $match: scope },
      { $group: { _id: "$destinationDistrict", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    Parcel.aggregate([
      { $match: scope },
      { $group: { _id: "$originDistrict", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    Parcel.aggregate([
      { $match: scope },
      {
        $group: {
          _id: null,
          tariffMwk: { $sum: "$appliedTariffMwk" },
          regulatoryFeeMwk: { $sum: "$regulatoryFeeMwk" },
          revenueBalanceMwk: { $sum: "$revenueBalanceMwk" },
        },
      },
    ]),
    Parcel.aggregate([
      { $match: { ...scope, createdAt: { $gte: periodStart } } },
      {
        $group: {
          _id: null,
          tariffMwk: { $sum: "$appliedTariffMwk" },
          regulatoryFeeMwk: { $sum: "$regulatoryFeeMwk" },
          revenueBalanceMwk: { $sum: "$revenueBalanceMwk" },
        },
      },
    ]),
    Parcel.aggregate([
      { $match: { ...scope, createdAt: { $gte: periodStart } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
          tariffMwk: { $sum: "$appliedTariffMwk" },
          regulatoryFeeMwk: { $sum: "$regulatoryFeeMwk" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Parcel.aggregate([
      { $match: scope },
      {
        $group: {
          _id: "$operatorId",
          totalParcels: { $sum: 1 },
          tariffMwk: { $sum: "$appliedTariffMwk" },
          regulatoryFeeMwk: { $sum: "$regulatoryFeeMwk" },
          onTime: { $sum: { $cond: [{ $eq: ["$slaStatus", SLA_STATUS.ON_TIME] }, 1, 0] } },
          atRisk: { $sum: { $cond: [{ $eq: ["$slaStatus", SLA_STATUS.AT_RISK] }, 1, 0] } },
          delayed: { $sum: { $cond: [{ $eq: ["$slaStatus", SLA_STATUS.DELAYED] }, 1, 0] } },
          delivered: {
            $sum: {
              $cond: [
                { $in: ["$currentStatus", ["ARRIVED", "COLLECTED"]] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Operator.find(operatorScopeFilter(tenant)).lean(),
    Complaint.aggregate([
      { $match: scope },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    GuardrailAction.aggregate([
      { $match: scope },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Parcel.find(scope).sort({ createdAt: -1 }).limit(10).lean(),
    Complaint.find(scope)
      .sort({ createdAt: -1 })
      .limit(5)
      .populate("operatorId", "code name")
      .populate("parcelId", "trackingId currentStatus")
      .lean(),
    GuardrailAction.find({ ...scope, status: "TRIGGERED" })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate("parcelId", "trackingId currentStatus slaStatus")
      .populate("operatorId", "code name")
      .lean(),
  ]);

  const slaCountsByStatus = Object.fromEntries(bySlaRows.map((statusRow) => [statusRow._id || SLA_STATUS.UNKNOWN, statusRow.count]));
  const onTime = slaCountsByStatus[SLA_STATUS.ON_TIME] || 0;
  const atRisk = slaCountsByStatus[SLA_STATUS.AT_RISK] || 0;
  const delayedCount = slaCountsByStatus[SLA_STATUS.DELAYED] || 0;
  const revenueAll = revenueAllRows[0] || { tariffMwk: 0, regulatoryFeeMwk: 0, revenueBalanceMwk: 0 };
  const revenuePeriod = revenuePeriodRows[0] || { tariffMwk: 0, regulatoryFeeMwk: 0, revenueBalanceMwk: 0 };

  const complaintsByStatus = Object.fromEntries(complaintStatusRows.map((statusRow) => [statusRow._id, statusRow.count]));
  const openComplaints = OPEN_COMPLAINT_STATUSES.reduce((sum, status) => sum + (complaintsByStatus[status] || 0), 0);
  const guardrailsByStatus = Object.fromEntries(guardrailStatusRows.map((statusRow) => [statusRow._id, statusRow.count]));
  const operatorsByLicense = operatorsInScope.reduce((countsByLicenseStatus, operator) => {
    countsByLicenseStatus[operator.licenseStatus] = (countsByLicenseStatus[operator.licenseStatus] || 0) + 1;
    return countsByLicenseStatus;
  }, {});

  // Per-operator complaint/guardrail open counts (scoped).
  const [complaintsPerOperator, guardrailsPerOperator] = await Promise.all([
    Complaint.aggregate([
      { $match: { ...scope, status: { $in: OPEN_COMPLAINT_STATUSES } } },
      { $group: { _id: "$operatorId", count: { $sum: 1 } } },
    ]),
    GuardrailAction.aggregate([
      { $match: { ...scope, status: "TRIGGERED" } },
      { $group: { _id: "$operatorId", count: { $sum: 1 } } },
    ]),
  ]);
  const openComplaintsByOperatorId = Object.fromEntries(
    complaintsPerOperator.filter((row) => row._id).map((row) => [String(row._id), row.count])
  );
  const openGuardrailsByOperatorId = Object.fromEntries(
    guardrailsPerOperator.filter((row) => row._id).map((row) => [String(row._id), row.count])
  );
  const aggregatesByOperatorId = Object.fromEntries(operatorAggregateRows.map((aggregateRow) => [String(aggregateRow._id), aggregateRow]));

  const operatorPerformance = operatorsInScope.map((operator) => {
    const operatorAggregate = aggregatesByOperatorId[String(operator._id)] || {
      totalParcels: 0, tariffMwk: 0, regulatoryFeeMwk: 0, onTime: 0, atRisk: 0, delayed: 0, delivered: 0,
    };
    return {
      operatorId: String(operator._id),
      code: operator.code,
      name: operator.name,
      tradingName: operator.tradingName || null,
      licenseNumber: operator.licenseNumber,
      licenseStatus: operator.licenseStatus,
      licenseExpiresAt: operator.licenseExpiresAt || null,
      isActive: operator.isActive,
      totalParcels: operatorAggregate.totalParcels,
      delivered: operatorAggregate.delivered,
      onTime: operatorAggregate.onTime,
      atRisk: operatorAggregate.atRisk,
      delayed: operatorAggregate.delayed,
      slaComplianceRate: computeComplianceRate(operatorAggregate),
      tariffMwk: round2(operatorAggregate.tariffMwk),
      regulatoryFeeMwk: round2(operatorAggregate.regulatoryFeeMwk),
      openComplaints: openComplaintsByOperatorId[String(operator._id)] || 0,
      openGuardrails: openGuardrailsByOperatorId[String(operator._id)] || 0,
    };
  }).sort((firstOperator, secondOperator) => secondOperator.totalParcels - firstOperator.totalParcels);

  return {
    generatedAt: now.toISOString(),
    scope: { operatorId: tenant.operatorId || null, isGlobal: Boolean(tenant.isGlobal) },
    periodDays,
    kpis: {
      totalParcels,
      parcelsInPeriod: periodParcels,
      activeOperators: operatorsInScope.filter((operator) => operator.isActive).length,
      operatorsInScope: operatorsInScope.length,
      operatorsByLicenseStatus: operatorsByLicense,
      slaComplianceRate: computeComplianceRate({ onTime, atRisk, delayed: delayedCount }),
      slaCounts: { onTime, atRisk, delayed: delayedCount, unknown: slaCountsByStatus[SLA_STATUS.UNKNOWN] || 0 },
      revenueAllTimeMwk: {
        tariffMwk: round2(revenueAll.tariffMwk),
        regulatoryFeeMwk: round2(revenueAll.regulatoryFeeMwk),
        revenueBalanceMwk: round2(revenueAll.revenueBalanceMwk),
      },
      revenuePeriodMwk: {
        tariffMwk: round2(revenuePeriod.tariffMwk),
        regulatoryFeeMwk: round2(revenuePeriod.regulatoryFeeMwk),
        revenueBalanceMwk: round2(revenuePeriod.revenueBalanceMwk),
      },
      openComplaints,
      complaintsByStatus,
      openGuardrails: guardrailsByStatus.TRIGGERED || 0,
      guardrailsByStatus,
    },
    charts: {
      volumeByDay: zeroFillVolumeByDay(
        volumeRows.map((volumeRow) => ({ date: volumeRow._id, count: volumeRow.count, tariffMwk: volumeRow.tariffMwk, regulatoryFeeMwk: volumeRow.regulatoryFeeMwk })),
        periodDays,
        now
      ),
      parcelsByStatus: byStatusRows.map((statusRow) => ({ status: statusRow._id, count: statusRow.count })),
      parcelsBySlaStatus: bySlaRows.map((statusRow) => ({ status: statusRow._id, count: statusRow.count })),
      parcelsByServiceType: byServiceRows.map((serviceRow) => ({ serviceType: serviceRow._id, count: serviceRow.count })),
      parcelsByDestinationDistrict: byDestinationRows.map((districtRow) => ({ district: districtRow._id, count: districtRow.count })),
      parcelsByOriginDistrict: byOriginRows.map((districtRow) => ({ district: districtRow._id, count: districtRow.count })),
    },
    operatorPerformance,
    recent: {
      parcels: recentParcels,
      complaints: recentComplaints,
      guardrails: recentGuardrails,
    },
  };
}



