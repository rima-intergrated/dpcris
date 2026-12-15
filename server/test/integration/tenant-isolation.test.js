import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, DEMO_API_KEY } from "./harness.js";

let h;
let mpsParcel;
let skyParcel;

before(async () => {
  h = await startHarness("tenant");
  const a = await h.call("POST", "/parcels", {
    token: h.tokens.mpsAgent,
    body: h.parcelBody({ idempotencyKey: "iso-mps-1" }),
  });
  mpsParcel = a.json.parcel;
  const b = await h.call("POST", "/parcels", {
    token: h.tokens.skynetAdmin,
    body: h.parcelBody({ idempotencyKey: "iso-sky-1" }),
  });
  skyParcel = b.json.parcel;
});

after(async () => {
  await h.stop();
});

describe("tenant isolation — parcels", () => {
  it("operators list only their own parcels; MACRA sees all and can narrow", async () => {
    const mpsList = await h.call("GET", "/parcels", { token: h.tokens.mpsAgent });
    assert.equal(mpsList.json.pagination.total, 1);
    assert.equal(mpsList.json.data[0]._id, mpsParcel._id);

    const skyList = await h.call("GET", "/parcels", { token: h.tokens.skynetAdmin });
    assert.equal(skyList.json.pagination.total, 1);
    assert.equal(skyList.json.data[0]._id, skyParcel._id);

    const macraAll = await h.call("GET", "/parcels", { token: h.tokens.macra });
    assert.equal(macraAll.json.pagination.total, 2);

    const macraNarrow = await h.call("GET", `/parcels?operatorId=${h.mps._id}`, { token: h.tokens.macra });
    assert.equal(macraNarrow.json.pagination.total, 1);
    assert.equal(String(macraNarrow.json.data[0].operatorId), String(h.mps._id));
  });

  it("cross-tenant parcel reads and event appends hide as 404", async () => {
    const crossRead = await h.call("GET", `/parcels/${skyParcel.trackingId}`, { token: h.tokens.mpsAgent });
    assert.equal(crossRead.status, 404);

    const crossEvent = await h.call("POST", `/parcels/${skyParcel.trackingId}/events`, {
      token: h.tokens.mpsAgent,
      body: { eventType: "DISPATCHED" },
    });
    assert.equal(crossEvent.status, 404);
  });

  it("rejects operatorId spoofing in create bodies (403)", async () => {
    const spoof = await h.call("POST", "/parcels", {
      token: h.tokens.mpsAgent,
      body: h.parcelBody({ operatorId: String(h.skynet._id) }),
    });
    assert.equal(spoof.status, 403);
  });

  it("dashboard aggregates are tenant-scoped; spoofed narrowing is rejected", async () => {
    const macra = await h.call("GET", "/dashboard/summary?days=30", { token: h.tokens.macra });
    assert.equal(macra.json.kpis.totalParcels, 2);
    assert.equal(macra.json.operatorPerformance.length, 2);

    const mps = await h.call("GET", "/dashboard/summary?days=30", { token: h.tokens.mpsAdmin });
    assert.equal(mps.json.kpis.totalParcels, 1);
    assert.equal(mps.json.operatorPerformance.length, 1);
    assert.equal(mps.json.operatorPerformance[0].code, "MPS");

    const spoof = await h.call("GET", `/dashboard/summary?operatorId=${h.skynet._id}`, { token: h.tokens.mpsAdmin });
    assert.equal(spoof.status, 403);
  });

  it("API keys are bound to their operator tenant regardless of body claims", async () => {
    const created = await h.call("POST", "/ingest/parcels", {
      apiKey: DEMO_API_KEY,
      body: h.parcelBody({ operatorId: String(h.mps._id), idempotencyKey: "iso-apikey-1" }),
    });
    assert.equal(created.status, 201);
    assert.equal(String(created.json.parcel.operatorId), String(h.skynet._id));

    const crossEvent = await h.call("POST", `/ingest/parcels/${mpsParcel.trackingId}/events`, {
      apiKey: DEMO_API_KEY,
      body: { eventType: "DISPATCHED" },
    });
    assert.equal(crossEvent.status, 404);
  });
});

describe("tenant isolation — guardrails, complaints, audit", () => {
  it("scopes guardrail lists, hides cross-tenant detail, and reserves override to MACRA", async () => {
    const { GuardrailAction } = h.models;
    const g = await GuardrailAction.create({
      parcelId: skyParcel._id,
      operatorId: h.skynet._id,
      ruleKey: "SLA_MINOR_DELAY_TRACE",
      severity: "MEDIUM",
      triggerReason: "Sky parcel is overdue in test fixture.",
      actionTaken: "AUTO_TRACE_CREATED",
    });

    const mpsList = await h.call("GET", "/guardrails/actions", { token: h.tokens.mpsAdmin });
    assert.equal(mpsList.json.pagination.total, 0);

    const skyList = await h.call("GET", "/guardrails/actions", { token: h.tokens.skynetAdmin });
    assert.equal(skyList.json.pagination.total, 1);

    const crossGet = await h.call("GET", `/guardrails/actions/${g._id}`, { token: h.tokens.mpsAdmin });
    assert.equal(crossGet.status, 404);

    const opOverride = await h.call("POST", `/guardrails/actions/${g._id}/override`, {
      token: h.tokens.skynetAdmin,
      body: { reason: "operator attempting override" },
    });
    assert.equal(opOverride.status, 403);

    const macraOverride = await h.call("POST", `/guardrails/actions/${g._id}/override`, {
      token: h.tokens.macra,
      body: { reason: "Reviewed: carrier evidence accepted, trace closed." },
    });
    assert.equal(macraOverride.status, 200);
    assert.equal(macraOverride.json.guardrailAction.status, "OVERRIDDEN");
  });

  it("scopes complaints to the owning operator", async () => {
    const { Complaint } = h.models;
    const c = await Complaint.create({
      referenceNo: "CMP-TEST-SKY-1",
      parcelId: skyParcel._id,
      operatorId: h.skynet._id,
      complainantName: "Sky Customer",
      complainantPhone: "+265990000000",
      category: "DELAY",
      description: "Skynet parcel delayed in fixture.",
    });

    const mpsList = await h.call("GET", "/complaints", { token: h.tokens.mpsAdmin });
    assert.ok(!(mpsList.json.data || []).some((x) => x._id === String(c._id)));

    const skyList = await h.call("GET", "/complaints", { token: h.tokens.skynetAdmin });
    assert.ok((skyList.json.data || []).some((x) => x._id === String(c._id)));

    const crossGet = await h.call("GET", `/complaints/${c._id}`, { token: h.tokens.mpsAdmin });
    assert.equal(crossGet.status, 404);
  });

  it("operator audit reads contain only their tenant's entries", async () => {
    const logs = await h.call("GET", "/audit-logs?limit=100", { token: h.tokens.mpsAdmin });
    assert.ok(logs.json.pagination.total > 0);
    for (const log of logs.json.data) {
      assert.equal(String(log.operatorId), String(h.mps._id));
    }
  });
});
