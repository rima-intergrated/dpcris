import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeComplianceRate, zeroFillVolumeByDay } from "../src/services/dashboard.service.js";
import { buildEvidencePack } from "../src/services/complaint.service.js";

describe("computeComplianceRate", () => {
  it("computes ON_TIME share of evaluated parcels", () => {
    assert.equal(computeComplianceRate({ onTime: 8, atRisk: 1, delayed: 1 }), 80);
    assert.equal(computeComplianceRate({ onTime: 1, atRisk: 1, delayed: 1 }), 33.3);
  });
  it("returns null when nothing has been evaluated", () => {
    assert.equal(computeComplianceRate({ onTime: 0, atRisk: 0, delayed: 0 }), null);
  });
});

describe("zeroFillVolumeByDay", () => {
  it("fills missing days with zeros, ascending", () => {
    const now = new Date("2026-01-03T12:00:00Z");
    const rows = [{ date: "2026-01-02", count: 4, tariffMwk: 20000, regulatoryFeeMwk: 1000 }];
    const series = zeroFillVolumeByDay(rows, 3, now);
    assert.deepEqual(series.map((s) => s.date), ["2026-01-01", "2026-01-02", "2026-01-03"]);
    assert.equal(series[0].count, 0);
    assert.equal(series[1].count, 4);
    assert.equal(series[1].tariffMwk, 20000);
    assert.equal(series[2].count, 0);
  });
});

describe("buildEvidencePack", () => {
  it("bundles complaint, parcel, events, evidence metadata and messages", () => {
    const pack = buildEvidencePack({
      complaint: { referenceNo: "CMP-2026-000001", status: "OPEN" },
      parcel: { trackingId: "MW-MPS-2026-000002", currentStatus: "ARRIVED" },
      events: [{ eventType: "REGISTERED" }, { eventType: "ARRIVED" }],
      evidence: [{ fileName: "photo.jpg", sha256: "abc", storagePath: "internal/path.jpg" }],
      messages: [{ message: "hello" }],
      exportedBy: { _id: "u1", email: "officer@macra.mw", role: "MACRA_OFFICER" },
      exportedAt: new Date("2026-01-03T00:00:00Z"),
    });
    assert.equal(pack.pack, "DPCRIS_COMPLAINT_EVIDENCE_PACK");
    assert.equal(pack.complaint.referenceNo, "CMP-2026-000001");
    assert.equal(pack.parcel.trackingId, "MW-MPS-2026-000002");
    assert.equal(pack.lifecycleEvents.length, 2);
    assert.equal(pack.evidence[0].fileName, "photo.jpg");
    assert.equal(pack.evidence[0].storagePath, undefined, "internal storage path must be stripped");
    assert.equal(pack.messages[0].message, "hello");
  });
});
