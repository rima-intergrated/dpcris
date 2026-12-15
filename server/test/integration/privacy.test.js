import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startHarness } from "./harness.js";

let h;

before(async () => {
  h = await startHarness("privacy");
  const { Parcel } = h.models;
  const created = await h.call("POST", "/parcels", {
    token: h.tokens.mpsAgent,
    body: h.parcelBody({ idempotencyKey: "privacy-old-1" }),
  });
  // Backdate beyond a 365-day window. Raw update required: Mongoose timestamps
  // would overwrite createdAt on model updates.
  await Parcel.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(created.json.parcel._id) },
    { $set: { createdAt: new Date(Date.now() - 400 * 24 * 3600 * 1000) } }
  );
});

after(async () => {
  await h.stop();
});

describe("PII retention anonymization (MACRA_ADMIN only)", () => {
  it("rejects operator and MACRA_OFFICER callers", async () => {
    const asOperator = await h.call("POST", "/admin/anonymize-expired-pii", {
      token: h.tokens.mpsAdmin,
      body: { days: 365 },
    });
    assert.equal(asOperator.status, 403);

    const asOfficer = await h.call("POST", "/admin/anonymize-expired-pii", {
      token: h.tokens.macra,
      body: { days: 365 },
    });
    assert.equal(asOfficer.status, 403);
  });

  it("dry run reports without mutating; real run anonymizes once and is idempotent", async () => {
    const { Parcel } = h.models;
    const before = await Parcel.findOne({ trackingId: /MW-MPS/ }).lean();
    assert.equal(before.senderName, "Sender A");

    const dry = await h.call("POST", "/admin/anonymize-expired-pii", {
      token: h.tokens.macraAdmin,
      body: { days: 365, dryRun: true },
    });
    assert.equal(dry.status, 200);
    assert.equal(dry.json.scanned, 1);
    assert.equal(dry.json.anonymized, 0);

    const stillThere = await Parcel.findById(before._id).lean();
    assert.equal(stillThere.senderName, "Sender A");

    const real = await h.call("POST", "/admin/anonymize-expired-pii", {
      token: h.tokens.macraAdmin,
      body: { days: 365 },
    });
    assert.equal(real.json.anonymized, 1);

    const afterRun = await Parcel.findById(before._id).lean();
    assert.equal(afterRun.senderName, "ANONYMIZED");
    assert.equal(afterRun.receiverPhone, "ANONYMIZED");
    assert.ok(afterRun.anonymizedAt);

    const again = await h.call("POST", "/admin/anonymize-expired-pii", {
      token: h.tokens.macraAdmin,
      body: { days: 365 },
    });
    assert.equal(again.json.anonymized, 0);
  });
});
