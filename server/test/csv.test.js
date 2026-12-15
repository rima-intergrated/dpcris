import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCsvWithHeaders } from "../src/utils/csv.js";
import { validateCsvRow } from "../src/services/csv.service.js";

describe("parseCsvWithHeaders", () => {
  it("handles quoted fields containing commas", () => {
    const text = 'origin,notes\n"Lilongwe, Area 47",hello\n';
    const { rows } = parseCsvWithHeaders(text);
    assert.equal(rows[0].values.origin, "Lilongwe, Area 47");
    assert.equal(rows[0].rowNumber, 2);
  });
});

describe("validateCsvRow", () => {
  const good = {
    origin: "Lilongwe Post Office",
    origin_district: "Lilongwe",
    destination: "Blantyre Post Office",
    destination_district: "Blantyre",
    service_type: "standard",
    weight_band: "0-1kg",
    sender_name: "Chikondi Banda",
    sender_phone: "+265881234567",
    receiver_name: "Tiyamike Phiri",
    receiver_phone: "+265991234567",
    notification_consent: "yes",
  };

  it("accepts a complete valid row", () => {
    const { data, errors } = validateCsvRow(good);
    assert.deepEqual(errors, []);
    assert.equal(data.serviceType, "STANDARD");
    assert.equal(data.notificationConsent, true);
  });

  it("rejects missing required fields", () => {
    const { data, errors } = validateCsvRow({ ...good, sender_name: "" });
    assert.equal(data, null);
    assert.ok(errors.some((e) => e.field.includes("senderName")));
  });

  it("rejects an invalid consent value", () => {
    const { data, errors } = validateCsvRow({ ...good, notification_consent: "maybe" });
    assert.equal(data, null);
    assert.ok(errors.some((e) => e.field === "notificationConsent"));
  });
});
