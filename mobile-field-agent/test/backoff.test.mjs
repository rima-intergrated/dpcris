import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBackoffMs,
  createIdempotencyKey,
  generateTrackingIdFromSequence,
  hasValidTrackingCheckChar,
  parseScannedTrackingId,
  validateParcelForm,
} from "../src/utils/backoff.js";
import { CODE128_BARS, encodeCode128B } from "../src/utils/code128.js";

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
  it("extracts IDs from signed QR payloads and tracking URLs", () => {
    assert.equal(parseScannedTrackingId("DPCRIS1|MW-MPS-2026-000042-K|DEADBEEF"), "MW-MPS-2026-000042-K");
    assert.equal(parseScannedTrackingId("https://track.example/t/MW-MPS-2026-000042-K?src=qr"), "MW-MPS-2026-000042-K");
  });
});

describe("offline tracking IDs (shared check-char spec with server)", () => {
  it("builds final IDs from block sequence numbers (known vectors)", () => {
    assert.equal(generateTrackingIdFromSequence("MPS", 2026, 1), "MW-MPS-2026-000001-L");
    assert.equal(generateTrackingIdFromSequence("mps", 2026, 42), "MW-MPS-2026-000042-K");
  });
  it("validates check characters and still accepts legacy IDs", () => {
    assert.equal(hasValidTrackingCheckChar("MW-MPS-2026-000042-K"), true);
    assert.equal(hasValidTrackingCheckChar("MW-MPS-2026-000042-0"), false);
    assert.equal(hasValidTrackingCheckChar("MW-MPS-2026-000042"), true);
  });
});

describe("encodeCode128B", () => {
  it("has the standard 107-symbol width table", () => {
    assert.equal(CODE128_BARS.length, 107);
    assert.equal(CODE128_BARS[106].length, 13);
    assert.ok(CODE128_BARS.slice(0, 106).every((pattern) => pattern.length === 11 && /^[01]+$/.test(pattern)));
  });
  it("encodes a tracking ID as Start-B … checksum … Stop with matching widths", () => {
    const { codes, bits, width } = encodeCode128B("MW-MPS-2026-000001-A");
    assert.equal(codes[0], 104);
    assert.equal(codes[codes.length - 1], 106);
    const checksum = (104 + codes.slice(1, -2).reduce((sum, code, index) => sum + code * (index + 1), 0)) % 103;
    assert.equal(codes[codes.length - 2], checksum);
    assert.equal(bits, codes.map((code) => CODE128_BARS[code]).join(""));
    assert.equal(width, bits.length);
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
