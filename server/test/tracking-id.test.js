import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeTrackingCheckChar,
  generateQrPayload,
  generateTrackingId,
  hasValidTrackingCheckChar,
  parseSignedQrPayload,
  parseTrackingId,
  parseTrackingIdParts,
} from "../src/utils/helpers.js";

describe("tracking IDs (check character)", () => {
  it("generates MW-<OPERATOR>-<YEAR>-<SEQ>-<CHECK> with a valid check char", () => {
    const trackingId = generateTrackingId({ operatorCode: "MPS", sequenceNumber: 42, year: 2026 });
    assert.match(trackingId, /^MW-MPS-2026-000042-[0-9A-Z]$/);
    assert.equal(hasValidTrackingCheckChar(trackingId), true);
  });

  it("rejects a tampered check character", () => {
    const trackingId = generateTrackingId({ operatorCode: "MPS", sequenceNumber: 42, year: 2026 });
    const core = trackingId.slice(0, -1);
    const wrong = trackingId.endsWith("0") ? `${core}1` : `${core}0`;
    assert.equal(hasValidTrackingCheckChar(wrong), false);
  });

  it("accepts legacy IDs without a check segment", () => {
    assert.equal(hasValidTrackingCheckChar("MW-MPS-2026-000042"), true);
    const parts = parseTrackingIdParts("MW-MPS-2026-000042");
    assert.equal(parts.checkChar, null);
    assert.equal(parts.trackingId, generateTrackingId({ operatorCode: "MPS", sequenceNumber: 42, year: 2026 }));
    assert.equal(parts.trackingId.endsWith(computeTrackingCheckChar(parts.core)), true);
  });

  it("parses parts and extracts IDs from URLs/payloads", () => {
    const trackingId = generateTrackingId({ operatorCode: "SKYNET", sequenceNumber: 7, year: 2026 });
    const parts = parseTrackingIdParts(trackingId);
    assert.deepEqual(
      { operatorCode: parts.operatorCode, year: parts.year, sequenceNumber: parts.sequenceNumber },
      { operatorCode: "SKYNET", year: 2026, sequenceNumber: 7 }
    );
    assert.equal(parseTrackingId(`https://track.example/t/${trackingId}?src=qr`), trackingId);
    assert.equal(parseTrackingId(`DPCRIS1|${trackingId}|DEADBEEF`), trackingId);
  });
});

describe("signed QR payloads", () => {
  it("round-trips through parseSignedQrPayload", () => {
    const trackingId = generateTrackingId({ operatorCode: "MPS", sequenceNumber: 1, year: 2026 });
    const payload = generateQrPayload(trackingId);
    assert.ok(payload.startsWith(`DPCRIS1|${trackingId}|`));
    assert.equal(parseSignedQrPayload(payload), trackingId);
  });

  it("rejects tampered signatures and foreign IDs", () => {
    const trackingId = generateTrackingId({ operatorCode: "MPS", sequenceNumber: 1, year: 2026 });
    const payload = generateQrPayload(trackingId);
    const tampered = `${payload.slice(0, -1)}${payload.endsWith("0") ? "1" : "0"}`;
    assert.equal(parseSignedQrPayload(tampered), null);
    assert.equal(parseSignedQrPayload(`DPCRIS1|MW-SKYNET-2026-000001-A|${payload.split("|")[2]}`), null);
    assert.equal(parseSignedQrPayload(`${trackingId}|AB12CD`), null); // legacy unsigned payload
  });
});
