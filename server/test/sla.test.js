import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeSla } from "../src/services/sla.service.js";
import { PARCEL_STATUS, SLA_STATUS } from "../src/utils/constants.js";

const createdAt = new Date("2026-01-01T08:00:00Z");
// 72h budget, AT_RISK from 80% (=57.6h), deadline 2026-01-04T08:00:00Z
const base = { createdAt, maxTransitHours: 72, atRiskThresholdPct: 80 };

describe("computeSla", () => {
  it("is ON_TIME early in transit", () => {
    const meta = computeSla({ ...base, currentStatus: PARCEL_STATUS.IN_TRANSIT, now: new Date("2026-01-02T08:00:00Z") });
    assert.equal(meta.slaStatus, SLA_STATUS.ON_TIME);
    assert.equal(meta.expectedDeliveryAt.toISOString(), "2026-01-04T08:00:00.000Z");
  });

  it("is AT_RISK at/after the threshold", () => {
    const meta = computeSla({ ...base, currentStatus: PARCEL_STATUS.IN_TRANSIT, now: new Date("2026-01-03T20:00:00Z") });
    assert.equal(meta.slaStatus, SLA_STATUS.AT_RISK);
    assert.ok(meta.elapsedPct >= 80);
  });

  it("is DELAYED past the deadline while in flight", () => {
    const meta = computeSla({ ...base, currentStatus: PARCEL_STATUS.IN_TRANSIT, now: new Date("2026-01-05T08:00:00Z") });
    assert.equal(meta.slaStatus, SLA_STATUS.DELAYED);
    assert.equal(meta.hoursOverdue, 24);
  });

  it("terminal COLLECTED on time stays ON_TIME, late is DELAYED", () => {
    const onTime = computeSla({
      ...base,
      currentStatus: PARCEL_STATUS.COLLECTED,
      actualDeliveredAt: new Date("2026-01-03T08:00:00Z"),
      now: new Date("2026-01-10T08:00:00Z"),
    });
    assert.equal(onTime.slaStatus, SLA_STATUS.ON_TIME);

    const late = computeSla({
      ...base,
      currentStatus: PARCEL_STATUS.COLLECTED,
      actualDeliveredAt: new Date("2026-01-06T08:00:00Z"),
      now: new Date("2026-01-10T08:00:00Z"),
    });
    assert.equal(late.slaStatus, SLA_STATUS.DELAYED);
  });
});
