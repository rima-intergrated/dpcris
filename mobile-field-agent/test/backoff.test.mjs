import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBackoffMs,
  createIdempotencyKey,
  parseScannedTrackingId,
  validateParcelForm,
} from "../src/utils/backoff.js";

describe("computeBackoffMs", () => {
  const noJitter = { random: () => 0 };
  it("starts at base and doubles each attempt", () => {
    assert.equal(computeBackoffMs(1, noJitter), 5000);
    assert.equal(computeBackoffMs(2, noJitter), 10000);
    assert.equal(computeBackoffMs(3, noJitter), 20000);
  });
  it("caps at the maximum", () => {
    assert.equal(computeBackoffMs(20, noJitter), 300000);
  });
});

describe("createIdempotencyKey", () => {
  it("produces unique uuid-shaped keys", () => {
    const a = createIdempotencyKey();
    const b = createIdempotencyKey();
    assert.notEqual(a, b);
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe("parseScannedTrackingId", () => {
  it("extracts the tracking ID from a QR payload", () => {
    assert.equal(parseScannedTrackingId("MW-MPS-2026-000001|AB12CD"), "MW-MPS-2026-000001");
    assert.equal(parseScannedTrackingId("mw-skynet-2026-000007"), "MW-SKYNET-2026-000007");
  });
});

describe("validateParcelForm", () => {
  const good = {
    origin: "Lilongwe Post Office", originDistrict: "Lilongwe",
    destination: "Blantyre Post Office", destinationDistrict: "Blantyre",
    serviceType: "STANDARD", weightBand: "0-1kg",
    senderName: "A", senderPhone: "0881", receiverName: "B", receiverPhone: "0991",
  };
  it("accepts a complete form", () => {
    assert.deepEqual(validateParcelForm(good), {});
  });
  it("reports missing required fields", () => {
    const errors = validateParcelForm({ ...good, senderPhone: "", receiverName: "" });
    assert.ok(errors.senderPhone);
    assert.ok(errors.receiverName);
  });
});
