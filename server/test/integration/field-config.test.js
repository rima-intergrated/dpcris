import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * Configurable field options (branches / service types / weight bands):
 * - defaults apply until an operator saves its own configuration;
 * - field agents and operator admins can edit their own tenant's options;
 * - tenants are isolated, consumers are denied, MACRA can inspect via ?operatorId=;
 * - invalid configurations are rejected.
 */
let h;

before(async () => {
  h = await startHarness("fieldconfig");
});

after(async () => {
  await h.stop();
});

describe("operator field config", () => {
  it("returns defaults for an operator with no saved config", async () => {
    const res = await h.call("GET", "/operators/field-config", { token: h.tokens.mpsAgent });
    assert.equal(res.status, 200);
    assert.equal(res.json.customized, false);
    assert.ok(res.json.branches.length >= 1);
    assert.ok(res.json.serviceTypes.includes("STANDARD"));
    assert.ok(res.json.weightBands.includes("0-1kg"));
  });

  it("lets a field agent save their own options and reads them back normalised", async () => {
    const put = await h.call("PUT", "/operators/field-config", {
      token: h.tokens.mpsAgent,
      body: {
        branches: [
          { name: "  Lilongwe  GPO ", district: "Lilongwe" },
          { name: "Blantyre GPO", district: "Blantyre" },
          { name: "lilongwe gpo", district: "dup" }, // case-insensitive duplicate -> dropped
        ],
        serviceTypes: ["STANDARD", "EXPRESS", "standard"], // duplicate dropped
        weightBands: ["0-2kg", "2-10kg"],
      },
    });
    assert.equal(put.status, 200);
    assert.equal(put.json.branches.length, 2);
    assert.deepEqual(put.json.branches[0], { name: "Lilongwe GPO", district: "Lilongwe" });
    assert.deepEqual(put.json.serviceTypes, ["STANDARD", "EXPRESS"]);

    const get = await h.call("GET", "/operators/field-config", { token: h.tokens.mpsAdmin });
    assert.equal(get.json.customized, true);
    assert.deepEqual(get.json.weightBands, ["0-2kg", "2-10kg"]);
  });

  it("isolates tenants and lets MACRA inspect with ?operatorId=", async () => {
    const skynet = await h.call("GET", "/operators/field-config", { token: h.tokens.skynetAdmin });
    assert.equal(skynet.json.customized, false, "Skynet does not see MPS options");

    const macraView = await h.call("GET", `/operators/field-config?operatorId=${h.mps._id}`, { token: h.tokens.macra });
    assert.equal(macraView.status, 200);
    assert.equal(macraView.json.customized, true);
  });

  it("denies consumers and rejects invalid configurations", async () => {
    const consumer = await h.call("GET", "/operators/field-config", { token: h.tokens.consumer });
    assert.equal(consumer.status, 403);

    const emptyBranches = await h.call("PUT", "/operators/field-config", {
      token: h.tokens.mpsAdmin,
      body: { branches: [], serviceTypes: ["STANDARD"], weightBands: ["0-1kg"] },
    });
    assert.equal(emptyBranches.status, 400);

    const emptyServices = await h.call("PUT", "/operators/field-config", {
      token: h.tokens.mpsAdmin,
      body: { branches: [{ name: "X" }], serviceTypes: [], weightBands: ["0-1kg"] },
    });
    assert.equal(emptyServices.status, 400);
  });
});
