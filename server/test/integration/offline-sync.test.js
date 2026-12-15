import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * Offline-first sync contract (simulates the field-agent outbox):
 * items captured "offline" carry idempotency keys; syncing twice (lost
 * response / retry) must never duplicate parcels or events, and a mixed
 * batch reports per-item results so only failures are retried.
 */
let h;
let parcelP;

before(async () => {
  h = await startHarness("sync");
  const created = await h.call("POST", "/parcels", {
    token: h.tokens.mpsAgent,
    body: h.parcelBody({ idempotencyKey: "sync-existing-p" }),
  });
  parcelP = created.json.parcel;
});

after(async () => {
  await h.stop();
});

describe("offline sync batch", () => {
  it("syncs queued parcels + events exactly once across retries", async () => {
    const batch = {
      parcels: [
        {
          idempotencyKey: "off-q1",
          data: h.parcelBody({ receiverPhone: "+265993333333" }),
        },
      ],
      events: [
        { trackingId: parcelP.trackingId, eventType: "DISPATCHED", idempotencyKey: "off-e1", location: "Lilongwe" },
        { trackingId: parcelP.trackingId, eventType: "ARRIVED", idempotencyKey: "off-e2", location: "Blantyre" },
      ],
    };

    const first = await h.call("POST", "/parcels/sync", { token: h.tokens.mpsAgent, body: batch });
    assert.equal(first.status, 200);
    assert.equal(first.json.summary.ok, 3);
    assert.equal(first.json.summary.failed, 0);
    const q1 = first.json.results.find((r) => r.ref === "off-q1");
    assert.ok(q1.trackingId, "queued parcel receives its official tracking ID on sync");

    // Retry the identical batch (e.g. the first response was lost in the field).
    const replay = await h.call("POST", "/parcels/sync", { token: h.tokens.mpsAgent, body: batch });
    assert.equal(replay.json.summary.ok, 3);
    assert.ok(replay.json.results.every((r) => r.deduped === true), "replay must be fully deduped");

    // Server state: exactly 2 parcels, P has REGISTERED+DISPATCHED+ARRIVED only.
    const list = await h.call("GET", "/parcels", { token: h.tokens.mpsAgent });
    assert.equal(list.json.pagination.total, 2);

    const detail = await h.call("GET", `/parcels/${parcelP.trackingId}`, { token: h.tokens.mpsAgent });
    assert.equal(detail.json.parcel.currentStatus, "ARRIVED");

    const events = await h.call("GET", `/parcels/${parcelP.trackingId}/events`, { token: h.tokens.mpsAgent });
    assert.equal(events.json.data.length, 3);
    assert.deepEqual(events.json.data.map((e) => e.eventType), ["REGISTERED", "DISPATCHED", "ARRIVED"]);
  });

  it("reports per-item failures without blocking valid items, then accepts the corrected retry", async () => {
    const mixed = {
      parcels: [{ idempotencyKey: "off-q2", data: h.parcelBody({ receiverPhone: "+265994444444" }) }],
      events: [
        { trackingId: parcelP.trackingId, eventType: "IN_TRANSIT", idempotencyKey: "off-bad-1" }, // backward from ARRIVED
      ],
    };
    const res = await h.call("POST", "/parcels/sync", { token: h.tokens.mpsAgent, body: mixed });
    assert.equal(res.json.summary.ok, 1);
    assert.equal(res.json.summary.failed, 1);

    const corrected = await h.call("POST", "/parcels/sync", {
      token: h.tokens.mpsAgent,
      body: {
        events: [{ trackingId: parcelP.trackingId, eventType: "COLLECTED", idempotencyKey: "off-e3" }],
      },
    });
    assert.equal(corrected.json.summary.ok, 1);
  });

  it("detects idempotency-key reuse with a different payload (409)", async () => {
    const first = await h.call("POST", "/parcels", {
      token: h.tokens.mpsAgent,
      body: h.parcelBody(),
      headers: { "Idempotency-Key": "off-conflict-1" },
    });
    assert.equal(first.status, 201);

    const conflict = await h.call("POST", "/parcels", {
      token: h.tokens.mpsAgent,
      body: h.parcelBody({ receiverPhone: "+265995555555" }),
      headers: { "Idempotency-Key": "off-conflict-1" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, "IDEMPOTENCY_CONFLICT");
  });
});
