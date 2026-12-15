import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertTransition } from "../src/services/parcel.service.js";
import { tenantFilterFrom } from "../src/middleware/authorize.js";
import { PARCEL_STATUS } from "../src/utils/constants.js";

describe("parcel status transitions", () => {
  it("allows forward lifecycle moves", () => {
    assert.equal(assertTransition(PARCEL_STATUS.REGISTERED, PARCEL_STATUS.DISPATCHED), true);
    assert.equal(assertTransition(PARCEL_STATUS.IN_TRANSIT, PARCEL_STATUS.ARRIVED), true);
    assert.equal(assertTransition(PARCEL_STATUS.ARRIVED, PARCEL_STATUS.COLLECTED), true);
  });

  it("allows same-status location updates", () => {
    assert.equal(assertTransition(PARCEL_STATUS.IN_TRANSIT, PARCEL_STATUS.IN_TRANSIT), true);
  });

  it("rejects backward jumps", () => {
    assert.throws(() => assertTransition(PARCEL_STATUS.ARRIVED, PARCEL_STATUS.DISPATCHED), /Invalid parcel status transition/);
  });

  it("rejects moves out of terminal states", () => {
    assert.throws(() => assertTransition(PARCEL_STATUS.COLLECTED, PARCEL_STATUS.IN_TRANSIT), /cannot transition/);
  });

  it("allows RETURNED/CANCELLED from non-terminal states", () => {
    assert.equal(assertTransition(PARCEL_STATUS.DISPATCHED, PARCEL_STATUS.RETURNED), true);
    assert.equal(assertTransition(PARCEL_STATUS.IN_TRANSIT, PARCEL_STATUS.CANCELLED), true);
  });
});

describe("tenantFilterFrom (isolation)", () => {
  it("scopes operators to their own tenant", () => {
    assert.deepEqual(tenantFilterFrom({ operatorId: "op-A", isGlobal: false }), { operatorId: "op-A" });
  });
  it("gives MACRA an unscoped filter unless narrowed", () => {
    assert.deepEqual(tenantFilterFrom({ operatorId: null, isGlobal: true }), {});
    assert.deepEqual(tenantFilterFrom({ operatorId: "op-B", isGlobal: true }), { operatorId: "op-B" });
  });
  it("throws for unscoped non-MACRA callers", () => {
    assert.throws(() => tenantFilterFrom({ operatorId: null, isGlobal: false }), /Tenant scope missing/);
  });
});
