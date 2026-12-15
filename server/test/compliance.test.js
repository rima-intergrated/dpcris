import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateRegulatoryFee,
  resolveLicense,
  scoreTariffMatch,
  validateAppliedTariff,
} from "../src/services/compliance.service.js";
import { LICENSE_STATUS } from "../src/utils/constants.js";

describe("resolveLicense", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("allows a VALID unexpired license", () => {
    const r = resolveLicense({ licenseStatus: LICENSE_STATUS.VALID, licenseExpiresAt: new Date("2027-01-01"), isActive: true }, now);
    assert.equal(r.allowed, true);
  });
  it("treats a VALID license past expiry as EXPIRED", () => {
    const r = resolveLicense({ licenseStatus: LICENSE_STATUS.VALID, licenseExpiresAt: new Date("2025-01-01"), isActive: true }, now);
    assert.equal(r.allowed, false);
    assert.equal(r.effectiveStatus, LICENSE_STATUS.EXPIRED);
  });
  it("blocks SUSPENDED and inactive operators", () => {
    assert.equal(resolveLicense({ licenseStatus: LICENSE_STATUS.SUSPENDED, isActive: true }, now).allowed, false);
    assert.equal(resolveLicense({ licenseStatus: LICENSE_STATUS.VALID, isActive: false }, now).allowed, false);
  });
});

describe("calculateRegulatoryFee", () => {
  it("prefers the percentage levy", () => {
    assert.equal(calculateRegulatoryFee({ tariff: { regulatoryFeePct: 5, regulatoryFeeMwk: 999 }, basePriceMwk: 10000 }), 500);
  });
  it("falls back to the fixed fee", () => {
    assert.equal(calculateRegulatoryFee({ tariff: { regulatoryFeeMwk: 250 }, basePriceMwk: 10000 }), 250);
  });
});

describe("validateAppliedTariff", () => {
  it("flags mismatches with a delta", () => {
    const v = validateAppliedTariff(4000, 5000);
    assert.equal(v.matches, false);
    assert.equal(v.deltaMwk, -1000);
  });
  it("accepts exact matches", () => {
    assert.equal(validateAppliedTariff(5000, 5000).matches, true);
  });
});

describe("scoreTariffMatch", () => {
  const criteria = {
    operatorId: "op1",
    serviceType: "STANDARD",
    originDistrict: "Lilongwe",
    destinationDistrict: "Blantyre",
    origin: "Lilongwe Post Office",
    destination: "Blantyre Post Office",
    weightBand: "0-1kg",
  };
  it("ranks operator-specific exact-zone tariffs above national wildcards", () => {
    const specific = { operatorId: "op1", serviceType: "STANDARD", originZone: "Lilongwe", destinationZone: "Blantyre", weightBand: "0-1kg" };
    const national = { operatorId: null, serviceType: "STANDARD", originZone: "*", destinationZone: "*", weightBand: "0-1kg" };
    assert.ok(scoreTariffMatch(specific, criteria) > scoreTariffMatch(national, criteria));
  });
  it("rejects a non-matching specific zone", () => {
    const wrong = { operatorId: "op1", serviceType: "STANDARD", originZone: "Mzuzu", destinationZone: "Blantyre", weightBand: "0-1kg" };
    assert.equal(scoreTariffMatch(wrong, criteria), -Infinity);
  });
});
