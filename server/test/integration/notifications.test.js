import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.js";

/**
 * In-app notification centre:
 * - a consumer complaint on an MPS parcel notifies MACRA + MPS admins only
 *   (other tenants see nothing), excluding the actor;
 * - a public operator application notifies MACRA users;
 * - mark-read / mark-all-read move the unread count.
 */
let h;
let refNo;
let complaintId;

before(async () => {
  h = await startHarness("notifications");
});

after(async () => {
  await h.stop();
});

describe("in-app notifications", () => {
  it("complaint creation notifies MACRA and the parcel operator only, and supports mark-read", async () => {
    const parcelRes = await h.call("POST", "/parcels", { token: h.tokens.mpsAdmin, body: h.parcelBody() });
    assert.equal(parcelRes.status, 201);
    const trackingId = parcelRes.json.parcel.trackingId;

    const complaintRes = await h.call("POST", "/complaints", {
      token: h.tokens.consumer,
      body: {
        trackingId,
        complainantName: "Test Consumer",
        complainantPhone: "+265888000111",
        category: "DELAY",
        description: "Parcel is late",
      },
    });
    assert.equal(complaintRes.status, 201);
    refNo = complaintRes.json.complaint.referenceNo;
    complaintId = String(complaintRes.json.complaint._id);

    const macraList = await h.call("GET", "/notifications?limit=50", { token: h.tokens.macraAdmin });
    assert.equal(macraList.status, 200);
    const mine = macraList.json.data.find((n) => n.entityId === complaintId);
    assert.ok(mine, "MACRA admin received the complaint notification");
    assert.equal(mine.type, "COMPLAINT");
    assert.ok(macraList.json.unreadCount >= 1);

    const mpsList = await h.call("GET", "/notifications?limit=50", { token: h.tokens.mpsAdmin });
    assert.ok(mpsList.json.data.some((n) => n.entityId === complaintId), "MPS admin received it too");

    const skynetList = await h.call("GET", "/notifications?limit=50", { token: h.tokens.skynetAdmin });
    assert.ok(!skynetList.json.data.some((n) => n.entityId === complaintId), "other tenant sees nothing");

    const read = await h.call("PATCH", `/notifications/${mine._id}/read`, { token: h.tokens.macraAdmin });
    assert.equal(read.status, 200);
    assert.ok(read.json.notification.readAt);

    const unread = await h.call("GET", "/notifications/unread-count", { token: h.tokens.macraAdmin });
    assert.equal(unread.json.count, macraList.json.unreadCount - 1);
  });

  it("operator application submission notifies MACRA users", async () => {
    const res = await h.call("POST", "/operator-applications", {
      body: {
        name: "Zambezi Logistics Ltd",
        tradingName: "Zambezi Couriers",
        proposedCode: "ZBL",
        licenseNumber: "MACRA-COUR-099",
        contactName: "Mphatso Banda",
        contactEmail: "ops@zambezi.mw",
        contactPhone: "+265999100200",
        district: "Lilongwe",
        declarationAccepted: true,
      },
    });
    assert.equal(res.status, 201);
    const reference = res.json.application.reference;

    const list = await h.call("GET", "/notifications?limit=50", { token: h.tokens.macraAdmin });
    assert.ok(list.json.data.some((n) => n.type === "APPLICATION" && n.title.includes(reference)));
  });

  it("mark-all-read clears the unread count", async () => {
    const cleared = await h.call("POST", "/notifications/read-all", { token: h.tokens.macraAdmin });
    assert.equal(cleared.status, 200);
    assert.ok(cleared.json.updated >= 1);

    const count = await h.call("GET", "/notifications/unread-count", { token: h.tokens.macraAdmin });
    assert.equal(count.json.count, 0);
  });
});
